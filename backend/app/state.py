"""In-process active scenario orchestrator (persisted summaries in DB, sims in Redis)."""

from __future__ import annotations

import uuid
from collections import defaultdict
from typing import Any

from backend.app.db import SessionLocal
from backend.app.models import RunRecord
from backend.app.opt.baseline import solve_baseline
from backend.app.opt.consolidate import consolidate_orders
from backend.app.opt.interventions import simulate_interventions
from backend.app.opt.vrp import solve_vrptw
from ml.address_intel import score_address, suggest_digipin_correction
from ml.predict import predict_orders
from sim.cost_model import (
    CostParams,
    compute_stage_cost,
    compute_waterfall,
    expected_failure_cost_per_order,
)
from sim.generator import generate_day
from sim.rider_history import learn_zone_penalties

OFF_WINDOW_FAIL_BUMP = 0.08


class ScenarioState:
    def __init__(self) -> None:
        self.zone_penalties = learn_zone_penalties()
        self.reset()

    def reset(self) -> None:
        self.run_id: str | None = None
        self.day: dict[str, Any] | None = None
        self.predictions: list[dict[str, Any]] = []
        self.preds_by_id: dict[str, dict[str, Any]] = {}
        self.address_scores: dict[str, dict[str, Any]] = {}
        self.consolidation: dict[str, Any] | None = None
        self.baseline_res: dict[str, Any] | None = None
        self.consol_res: dict[str, Any] | None = None
        self.vrp_res: dict[str, Any] | None = None
        self.interventions: dict[str, Any] | None = None
        self.cost_params: CostParams = CostParams()
        self.risk_threshold: float = 0.30
        self.use_rider_preferences: bool = True
        self.fairness_mode: bool = False
        self.last_summary: dict[str, Any] | None = None
        self.fairness_comparison: dict[str, Any] | None = None
        self.active_disruption: dict[str, Any] | None = None

    def ensure_generated(self) -> None:
        if self.day is None:
            self.generate(seed=42, n_orders=1000, n_riders=28, weather=None)

    def ensure_predicted(self) -> None:
        self.ensure_generated()
        if not self.preds_by_id:
            self.predict()

    def ensure_consolidated(self) -> None:
        self.ensure_predicted()
        if self.consolidation is None:
            self.consolidate()

    def ensure_optimised(self) -> None:
        self.ensure_consolidated()
        if self.vrp_res is None:
            self.optimise(self.cost_params, self.risk_threshold, self.use_rider_preferences, self.fairness_mode)

    def generate(
        self,
        seed: int = 42,
        n_orders: int = 1000,
        n_riders: int = 28,
        weather: str | None = None,
    ) -> dict[str, Any]:
        self.reset()
        self.run_id = f"run-{seed}-{uuid.uuid4().hex[:6]}"
        self.day = generate_day(seed=seed, n_orders=n_orders, n_riders=n_riders, weather=weather)
        orders = self.day["orders"]
        cod_count = sum(1 for o in orders if o["payment_mode"] == "COD")
        landmark_count = sum(1 for o in orders if o["address_type"] == "landmark_only")
        return {
            "run_id": self.run_id,
            "seed": seed,
            "day_name": self.day["day_name"],
            "weather": self.day["weather"],
            "hub": self.day["hub"],
            "counts": {
                "orders": len(orders),
                "riders": len(self.day["riders"]),
                "cod_pct": round((cod_count / max(len(orders), 1)) * 100.0, 1),
                "landmark_only_pct": round((landmark_count / max(len(orders), 1)) * 100.0, 1),
                "societies": len({o["building_id"] for o in orders if o["is_society"]}),
            },
            "orders_preview": orders,
            "riders": self.day["riders"],
            "zone_penalties": self.zone_penalties,
        }

    def predict(self) -> dict[str, Any]:
        self.ensure_generated()
        orders = self.day["orders"]
        self.predictions = predict_orders(orders)
        self.preds_by_id = {p["order_id"]: p for p in self.predictions}
        self.address_scores = {o["order_id"]: score_address(o) for o in orders}

        high = sum(1 for p in self.predictions if p["risk_bucket"] == "high")
        med = sum(1 for p in self.predictions if p["risk_bucket"] == "medium")
        low = sum(1 for p in self.predictions if p["risk_bucket"] == "low")
        avg_p = sum(p["p_fail"] for p in self.predictions) / max(len(self.predictions), 1)

        # Pincode breakdown for ops visibility & Copilot
        pin_stats: dict[str, list[float]] = defaultdict(list)
        for o in orders:
            pin_stats[o["pincode"]].append(self.preds_by_id[o["order_id"]]["p_fail"])
        pincode_risk = sorted(
            [
                {
                    "pincode": pin,
                    "area": next((o["area"] for o in orders if o["pincode"] == pin), ""),
                    "order_count": len(vals),
                    "avg_p_fail": round(sum(vals) / len(vals), 4),
                    "expected_failures": round(sum(vals), 1),
                }
                for pin, vals in pin_stats.items()
            ],
            key=lambda x: x["expected_failures"],
            reverse=True,
        )

        return {
            "summary": {
                "orders_scored": len(self.predictions),
                "avg_p_fail": round(avg_p, 4),
                "high_risk_count": high,
                "medium_risk_count": med,
                "low_risk_count": low,
                "poor_address_count": sum(1 for s in self.address_scores.values() if s["needs_correction"]),
            },
            "pincode_risk": pincode_risk,
            "predictions": self.predictions,
            "address_scores": self.address_scores,
        }

    def consolidate(self) -> dict[str, Any]:
        self.ensure_predicted()
        self.consolidation = consolidate_orders(self.day["orders"], self.preds_by_id)
        return self.consolidation

    def _compute_expected_fail_costs(
        self,
        params: CostParams,
        risk_threshold: float,
    ) -> tuple[dict[str, float], dict[str, Any]]:
        """Recompute expected failure cost across all 4 stages using current cost sliders."""
        orders = self.day["orders"]
        stops = self.consolidation["stops"]
        interv = simulate_interventions(orders, self.preds_by_id, params, risk_threshold=risk_threshold)

        base_ot = {st["id"]: bool(st["on_time"]) for r in self.baseline_res["routes"] for st in r["stops"]}
        cons_ot: dict[str, bool] = {}
        stop_map = {s["stop_id"]: s["order_ids"] for s in stops}
        for r in self.consol_res["routes"]:
            for st in r["stops"]:
                for oid in stop_map.get(st["id"], []):
                    cons_ot[oid] = bool(st["on_time"])
        vrp_ot = {
            oid: bool(st["on_time"])
            for r in self.vrp_res["routes"]
            for st in r["stops"]
            for oid in st["order_ids"]
        }

        def _sum_fail_cost(ot_map: dict[str, bool], use_interv: bool) -> tuple[float, float]:
            tot = 0.0
            succ = 0.0
            for o in orders:
                oid = o["order_id"]
                p = float(interv["decisions"][oid]["p_fail_after"] if use_interv else self.preds_by_id[oid]["p_fail"])
                if not ot_map.get(oid, True):
                    p = min(0.95, p + OFF_WINDOW_FAIL_BUMP)
                tot += expected_failure_cost_per_order(p, params)
                succ += (1.0 - p)
            return tot, (succ / max(len(orders), 1)) * 100.0

        b_fc, b_fa = _sum_fail_cost(base_ot, False)
        c_fc, _ = _sum_fail_cost(cons_ot, False)
        v_fc, v_fa = _sum_fail_cost(vrp_ot, False)
        o_fc, o_fa = _sum_fail_cost(vrp_ot, True)

        return (
            {"base_fc": b_fc, "cons_fc": c_fc, "vrp_fc": v_fc, "opt_fc": o_fc, "base_fa": b_fa, "vrp_fa": v_fa, "opt_fa": o_fa},
            interv,
        )

    def _build_cost_response(self, params: CostParams, risk_threshold: float) -> dict[str, Any]:
        n = len(self.day["orders"])
        fc, interv = self._compute_expected_fail_costs(params, risk_threshold)
        self.interventions = interv

        base_c = compute_stage_cost(n, self.baseline_res["total_km"], self.baseline_res["total_rider_hours"], fc["base_fc"], 0.0, params)
        cons_c = compute_stage_cost(n, self.consol_res["total_km"], self.consol_res["total_rider_hours"], fc["cons_fc"], 0.0, params)
        vrp_c = compute_stage_cost(n, self.vrp_res["total_km"], self.vrp_res["total_rider_hours"], fc["vrp_fc"], 0.0, params)
        opt_c = compute_stage_cost(
            n,
            self.vrp_res["total_km"],
            self.vrp_res["total_rider_hours"],
            fc["opt_fc"],
            float(interv["summary"]["total_action_cost_inr"]),
            params,
        )

        waterfall = compute_waterfall(
            base_c["cost_per_delivery_inr"],
            cons_c["cost_per_delivery_inr"],
            vrp_c["cost_per_delivery_inr"],
            opt_c["cost_per_delivery_inr"],
        )
        saving_inr = round(base_c["cost_per_delivery_inr"] - opt_c["cost_per_delivery_inr"], 2)
        saving_pct = round((saving_inr / max(base_c["cost_per_delivery_inr"], 1e-4)) * 100.0, 1)

        # Real sustainability metrics derived from each route's actual km and EV vs petrol 2W vehicle type
        def _co2_and_fuel(routes: list[dict[str, Any]]) -> tuple[float, float, float, float]:
            co2 = 0.0
            fuel_l = 0.0
            ev_km = 0.0
            tot_km = 0.0
            for r in routes:
                km = float(r["distance_km"])
                tot_km += km
                if r.get("vehicle_type") == "EV":
                    co2 += km * 0.015  # India grid charging blend kg CO2/km
                    ev_km += km
                else:
                    co2 += km * 0.042  # Petrol 2W tailpipe kg CO2/km
                    fuel_l += km / 50.0
            return co2, fuel_l, ev_km, tot_km

        b_co2, b_fuel, _, _ = _co2_and_fuel(self.baseline_res["routes"])
        o_co2, o_fuel, o_ev_km, o_tot_km = _co2_and_fuel(self.vrp_res["routes"])
        # Account for avoided re-attempt km (~1.15 km per avoided first-attempt fail)
        avoided_fails = max(0.0, (fc["opt_fa"] - fc["base_fa"]) / 100.0 * n)
        b_co2_adj = b_co2 + avoided_fails * 0.032
        co2_saved = max(0.0, b_co2_adj - o_co2)
        sustainability = {
            "baseline_co2_kg": round(b_co2_adj, 2),
            "optimised_co2_kg": round(o_co2, 2),
            "co2_saved_kg": round(co2_saved, 2),
            "co2_saved_pct": round((co2_saved / max(b_co2_adj, 1e-4)) * 100.0, 1),
            "fuel_saved_litres": round(max(0.0, b_fuel - o_fuel), 2),
            "ev_km_share_pct": round((o_ev_km / max(o_tot_km, 1e-4)) * 100.0, 1),
            "annual_co2_saved_tonnes": round((co2_saved * 365.0) / 1000.0, 2),
        }

        pin_buckets: dict[str, list[float]] = defaultdict(list)
        pin_areas: dict[str, str] = {}
        pin_cod: dict[str, int] = defaultdict(int)
        for o in self.day["orders"]:
            pin_buckets[o["pincode"]].append(self.preds_by_id[o["order_id"]]["p_fail"])
            pin_areas[o["pincode"]] = o["area"]
            if o["payment_mode"] == "COD":
                pin_cod[o["pincode"]] += 1
        pincode_risk = sorted(
            [
                {
                    "pincode": p,
                    "area": pin_areas[p],
                    "orders": len(vals),
                    "cod_pct": round((pin_cod[p] / len(vals)) * 100.0, 1),
                    "avg_p_fail": round(sum(vals) / len(vals), 4),
                    "expected_failures": round(sum(vals), 1),
                }
                for p, vals in pin_buckets.items()
            ],
            key=lambda x: x["expected_failures"],
            reverse=True,
        )

        summary = {
            "saving_per_delivery_inr": saving_inr,
            "saving_pct": saving_pct,
            "total_daily_saving_inr": round(saving_inr * n, 0),
            "sustainability": sustainability,
            "pincode_risk": pincode_risk,
            "baseline": {
                **base_c,
                "total_km": self.baseline_res["total_km"],
                "km_per_delivery": round(self.baseline_res["total_km"] / max(n, 1), 3),
                "rider_hours": self.baseline_res["total_rider_hours"],
                "stops": n,
                "stops_per_delivery": 1.0,
                "on_time_pct": self.baseline_res["on_time_pct"],
                "first_attempt_success_pct": round(fc["base_fa"], 1),
                "active_riders": self.baseline_res["active_riders"],
            },
            "consol_only": {
                **cons_c,
                "total_km": self.consol_res["total_km"],
                "rider_hours": self.consol_res["total_rider_hours"],
                "stops": self.consolidation["summary"]["stops_after"],
                "on_time_pct": self.consol_res["on_time_pct"],
            },
            "vrp_only": {
                **vrp_c,
                "total_km": self.vrp_res["total_km"],
                "rider_hours": self.vrp_res["total_rider_hours"],
                "stops": self.consolidation["summary"]["stops_after"],
                "on_time_pct": self.vrp_res["on_time_pct"],
                "first_attempt_success_pct": round(fc["vrp_fa"], 1),
            },
            "optimised": {
                **opt_c,
                "total_km": self.vrp_res["total_km"],
                "km_per_delivery": round(self.vrp_res["total_km"] / max(n, 1), 3),
                "rider_hours": self.vrp_res["total_rider_hours"],
                "stops": self.consolidation["summary"]["stops_after"],
                "stops_per_delivery": round(self.consolidation["summary"]["stops_after"] / max(n, 1), 3),
                "on_time_pct": self.vrp_res["on_time_pct"],
                "first_attempt_success_pct": round(fc["opt_fa"], 1),
                "active_riders": self.vrp_res["active_riders"],
                "solve_ms": self.vrp_res["solve_ms"],
                "dropped_stops": len(self.vrp_res["dropped_stop_ids"]),
            },
            "waterfall": waterfall,
            "fairness": self.vrp_res["fairness"],
            "fairness_comparison": self.fairness_comparison,
            "interventions": interv["summary"],
            "interventions_table": interv["actions_summary"],
            "consolidation": self.consolidation["summary"],
        }
        self.last_summary = summary
        return summary

    def _persist_run(self) -> None:
        if not self.run_id or not self.day or not self.last_summary:
            return
        try:
            with SessionLocal() as db:
                rec = db.get(RunRecord, self.run_id)
                if rec is None:
                    rec = RunRecord(
                        id=self.run_id,
                        seed=self.day["seed"],
                        n_orders=len(self.day["orders"]),
                        n_riders=len(self.day["riders"]),
                        weather=self.day["weather"],
                    )
                    db.add(rec)
                rec.baseline_cpd = self.last_summary["baseline"]["cost_per_delivery_inr"]
                rec.optimised_cpd = self.last_summary["optimised"]["cost_per_delivery_inr"]
                rec.saving_inr = self.last_summary["saving_per_delivery_inr"]
                rec.saving_pct = self.last_summary["saving_pct"]
                rec.summary_json = {
                    "waterfall": self.last_summary["waterfall"],
                    "on_time_pct": self.last_summary["optimised"]["on_time_pct"],
                    "first_attempt_success_pct": self.last_summary["optimised"]["first_attempt_success_pct"],
                }
                db.commit()
        except Exception:
            pass  # Don't fail live demo if optional DB isn't ready

    def optimise(
        self,
        cost_params: CostParams,
        risk_threshold: float = 0.30,
        use_rider_preferences: bool = True,
        fairness_mode: bool = False,
        vrp_time_limit_ms: int = 1400,
    ) -> dict[str, Any]:
        self.ensure_consolidated()
        self.cost_params = cost_params
        self.risk_threshold = risk_threshold
        self.use_rider_preferences = use_rider_preferences
        self.fairness_mode = fairness_mode
        self.active_disruption = None

        hub = self.day["hub"]
        orders = self.day["orders"]
        riders = self.day["riders"]
        stops = self.consolidation["stops"]
        wx = self.day["weather"]

        self.baseline_res = solve_baseline(hub, orders, riders, weather=wx)
        self.consol_res = solve_baseline(
            hub, stops, riders, weather=wx, service_min_key="service_min", parcel_count_key="parcel_count"
        )
        self.vrp_res = solve_vrptw(
            hub,
            stops,
            riders,
            cost_params,
            weather=wx,
            zone_penalties=self.zone_penalties,
            use_rider_preferences=use_rider_preferences,
            fairness_mode=fairness_mode,
            total_time_limit_ms=vrp_time_limit_ms,
        )

        # Also compute quick counterpart fairness comparison so UI shows exact ₹ cost of fairness
        alt_res = solve_vrptw(
            hub,
            stops,
            riders,
            cost_params,
            weather=wx,
            zone_penalties=self.zone_penalties,
            use_rider_preferences=use_rider_preferences,
            fairness_mode=not fairness_mode,
            total_time_limit_ms=650,
        )
        cur_route_cost = self.vrp_res["total_km"] * cost_params.fuel_per_km_inr + self.vrp_res["total_rider_hours"] * cost_params.rider_hourly_inr
        alt_route_cost = alt_res["total_km"] * cost_params.fuel_per_km_inr + alt_res["total_rider_hours"] * cost_params.rider_hourly_inr
        fair_res, unfair_res = (self.vrp_res, alt_res) if fairness_mode else (alt_res, self.vrp_res)
        fair_rc, unfair_rc = (cur_route_cost, alt_route_cost) if fairness_mode else (alt_route_cost, cur_route_cost)
        self.fairness_comparison = {
            "unfair": {**unfair_res["fairness"], "routing_cost_per_delivery_inr": round(unfair_rc / len(orders), 2)},
            "fair": {**fair_res["fairness"], "routing_cost_per_delivery_inr": round(fair_rc / len(orders), 2)},
            "cost_of_fairness_per_delivery_inr": round((fair_rc - unfair_rc) / len(orders), 2),
        }

        summary = self._build_cost_response(cost_params, risk_threshold)
        self._persist_run()
        return {
            "run_id": self.run_id,
            "cost_params": cost_params.model_dump(),
            "risk_threshold": risk_threshold,
            "use_rider_preferences": use_rider_preferences,
            "fairness_mode": fairness_mode,
            "summary": summary,
            "hub": hub,
            "routes": self.vrp_res["routes"],
            "baseline_routes": self.baseline_res["routes"],
            "stops": stops,
            "clusters": self.consolidation["clusters"],
            "zone_penalties": self.zone_penalties,
            "intervention_decisions": self.interventions["decisions"],
        }

    def recalculate(self, cost_params: CostParams, risk_threshold: float) -> dict[str, Any]:
        self.ensure_optimised()
        self.cost_params = cost_params
        self.risk_threshold = risk_threshold
        summary = self._build_cost_response(cost_params, risk_threshold)
        return {
            "summary": summary,
            "cost_params": cost_params.model_dump(),
            "risk_threshold": risk_threshold,
            "intervention_decisions": self.interventions["decisions"],
        }

    def apply_disruption(
        self,
        kind: str,
        count: int = 2,
        surge_orders: int = 120,
        blocked_pincode: str | None = "560047",
        rider_id: str | None = None,
    ) -> dict[str, Any]:
        self.ensure_optimised()
        before_routes = self.vrp_res["routes"]
        before_km = self.vrp_res["total_km"]
        before_hours = self.vrp_res["total_rider_hours"]
        before_on_time = self.vrp_res["on_time_pct"]

        riders = [dict(r) for r in self.day["riders"]]
        orders = [dict(o) for o in self.day["orders"]]
        removed_riders: list[str] = []
        eff_blocked: str | None = None
        label = ""

        if kind == "rider_absent":
            to_drop = min(count, max(len(riders) - 5, 1))
            removed_riders = [r["rider_id"] for r in riders[-to_drop:]]
            riders = riders[:-to_drop]
            label = f"{to_drop} rider{'s' if to_drop > 1 else ''} absent ({', '.join(removed_riders)})"
        elif kind == "breakdown":
            target = rider_id or riders[0]["rider_id"]
            removed_riders = [target]
            riders = [r for r in riders if r["rider_id"] != target]
            label = f"Vehicle breakdown: {target} sidelined"
        elif kind == "order_surge":
            extra_day = generate_day(
                seed=self.day["seed"] + 900,
                n_orders=surge_orders,
                n_riders=1,
                weather=self.day["weather"],
                id_prefix="SRG",
            )
            orders.extend(extra_day["orders"])
            extra_preds = predict_orders(extra_day["orders"])
            for p in extra_preds:
                self.preds_by_id[p["order_id"]] = p
            label = f"Order surge: +{surge_orders} express orders injected"
        elif kind == "road_blockage":
            eff_blocked = blocked_pincode or "560047"
            label = f"Road blockage / diversion around pincode {eff_blocked}"

        # Re-consolidate on updated order list & re-optimise under 2.0s budget
        new_cons = consolidate_orders(orders, self.preds_by_id)
        after_res = solve_vrptw(
            self.day["hub"],
            new_cons["stops"],
            riders,
            self.cost_params,
            weather=self.day["weather"],
            zone_penalties=self.zone_penalties,
            use_rider_preferences=self.use_rider_preferences,
            fairness_mode=self.fairness_mode,
            blocked_pincode=eff_blocked,
            total_time_limit_ms=1400,
        )

        # Compute route diff (which riders changed stops/sequences)
        before_seq = {r["rider_id"]: [s["id"] for s in r["stops"]] for r in before_routes}
        after_seq = {r["rider_id"]: [s["id"] for s in r["stops"]] for r in after_res["routes"]}
        changed_riders = sorted(
            rid for rid in (set(before_seq) | set(after_seq))
            if before_seq.get(rid) != after_seq.get(rid)
        )

        self.active_disruption = {
            "kind": kind,
            "label": label,
            "solve_ms": after_res["solve_ms"],
            "removed_riders": removed_riders,
            "blocked_pincode": eff_blocked,
            "changed_riders_count": len(changed_riders),
            "changed_riders": changed_riders,
            "before": {"total_km": before_km, "total_hours": before_hours, "on_time_pct": before_on_time, "active_riders": len(before_routes)},
            "after": {"total_km": after_res["total_km"], "total_hours": after_res["total_rider_hours"], "on_time_pct": after_res["on_time_pct"], "active_riders": after_res["active_riders"]},
            "delta_km": round(after_res["total_km"] - before_km, 2),
            "delta_hours": round(after_res["total_rider_hours"] - before_hours, 2),
            "delta_on_time_pp": round(after_res["on_time_pct"] - before_on_time, 1),
        }

        return {
            "disruption": self.active_disruption,
            "before_routes": before_routes,
            "after_routes": after_res["routes"],
            "stops": new_cons["stops"],
            "orders_count": len(orders),
        }

    def suggest_address(self, order_id: str) -> dict[str, Any]:
        self.ensure_predicted()
        order = next((o for o in self.day["orders"] if o["order_id"] == order_id), None)
        if order is None:
            raise KeyError(f"Order {order_id} not found")
        return suggest_digipin_correction(order)


state = ScenarioState()
