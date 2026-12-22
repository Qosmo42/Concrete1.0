"""7-day paired-seed Monte Carlo simulator comparing Baseline vs Optimised.

Uses identical order draws, weather, and failure uniforms for both systems on each day
so variance cancels and confidence intervals are honest and tight.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from backend.app.opt.baseline import solve_baseline
from backend.app.opt.consolidate import consolidate_orders
from backend.app.opt.interventions import simulate_interventions
from backend.app.opt.vrp import solve_vrptw
from ml.predict import predict_orders
from sim.cost_model import CostParams, expected_failure_cost_per_order
from sim.generator import generate_day

# Off-window arrival penalty (added probability when rider misses preferred slot)
OFF_WINDOW_FAIL_BUMP = 0.08


def _ci95(values: list[float]) -> dict[str, float]:
    arr = np.array(values, dtype=float)
    mean = float(arr.mean())
    if len(arr) <= 1:
        return {"mean": round(mean, 2), "ci95": 0.0, "low": round(mean, 2), "high": round(mean, 2)}
    se = float(arr.std(ddof=1) / math.sqrt(len(arr)))
    half = 1.96 * se
    return {
        "mean": round(mean, 2),
        "ci95": round(half, 2),
        "low": round(mean - half, 2),
        "high": round(mean + half, 2),
    }


def _realise_day_outcomes(
    orders: list[dict[str, Any]],
    on_time_map: dict[str, bool],
    p_fail_override: dict[str, float] | None,
    params: CostParams,
    rng: np.random.Generator,
) -> tuple[float, float]:
    """Simulate attempt 1 + attempt 2 -> RTO outcomes returning (fail_cost_total, first_attempt_success_pct)."""
    fail_cost = 0.0
    first_success = 0
    for o in orders:
        oid = o["order_id"]
        p = float(p_fail_override.get(oid, o["p_fail_true"])) if p_fail_override else float(o["p_fail_true"])
        if not on_time_map.get(oid, True):
            p = min(0.95, p + OFF_WINDOW_FAIL_BUMP)
        u1 = float(rng.random())
        if u1 < p:
            fail_cost += params.reattempt_cost_inr
            p2 = min(max(p * 1.15, 0.20), 0.92) * params.second_attempt_fail_factor
            u2 = float(rng.random())
            if u2 < p2:
                fail_cost += params.rto_cost_inr
        else:
            first_success += 1
    pct = (first_success / max(len(orders), 1)) * 100.0
    return fail_cost, pct


def run_single_day_comparison(
    seed: int,
    n_orders: int = 1000,
    n_riders: int = 28,
    params: CostParams | None = None,
    risk_threshold: float = 0.30,
    weather: str | None = None,
    cod_share_override: float | None = None,
    fail_rate_multiplier: float = 1.0,
    vrp_time_limit_ms: int = 900,
    realise_mc: bool = True,
) -> dict[str, Any]:
    """Run all 4 waterfall stages on one day seed with identical inputs."""
    cost_params = params or CostParams()
    day = generate_day(
        seed=seed,
        n_orders=n_orders,
        n_riders=n_riders,
        weather=weather,
        cod_share_override=cod_share_override,
        fail_rate_multiplier=fail_rate_multiplier,
    )
    orders = day["orders"]
    riders = day["riders"]
    hub = day["hub"]
    wx = day["weather"]

    preds = predict_orders(orders)
    preds_by_id = {p["order_id"]: p for p in preds}
    cons = consolidate_orders(orders, preds_by_id)
    stops = cons["stops"]

    # Stage 1: Baseline (unconsolidated, naive sequential nearest-neighbour)
    base_res = solve_baseline(hub, orders, riders, weather=wx)
    # Stage 2: Consolidation only (consolidated stops, naive sequential nearest-neighbour)
    consol_res = solve_baseline(
        hub,
        stops,
        riders,
        weather=wx,
        service_min_key="service_min",
        parcel_count_key="parcel_count",
    )
    # Stage 3: Smart Routing (OR-Tools VRPTW on consolidated stops, no interventions)
    vrp_res = solve_vrptw(
        hub,
        stops,
        riders,
        cost_params,
        weather=wx,
        total_time_limit_ms=vrp_time_limit_ms,
    )
    # Stage 4: Failure Prevention (pre-dispatch interventions on top of Smart Routing)
    interv = simulate_interventions(orders, preds_by_id, cost_params, risk_threshold=risk_threshold)

    # Map order_id -> on_time flag for baseline and optimised
    base_ot = {st["id"]: bool(st["on_time"]) for r in base_res["routes"] for st in r["stops"]}
    cons_ot = {}
    for r in consol_res["routes"]:
        for st in r["stops"]:
            for oid in next((s["order_ids"] for s in stops if s["stop_id"] == st["id"]), []):
                cons_ot[oid] = bool(st["on_time"])
    vrp_ot = {
        oid: bool(st["on_time"])
        for r in vrp_res["routes"]
        for st in r["stops"]
        for oid in st["order_ids"]
    }

    # Compute intervention-adjusted true failure probability (apply relative uplift honestly to true p!)
    opt_p_true: dict[str, float] = {}
    for o in orders:
        oid = o["order_id"]
        dec = interv["decisions"][oid]
        pred_p = max(float(dec["p_fail_before"]), 1e-4)
        ratio = float(dec["p_fail_after"]) / pred_p
        opt_p_true[oid] = float(np.clip(float(o["p_fail_true"]) * ratio, 0.02, 0.96))

    n = max(len(orders), 1)
    if realise_mc:
        # Paired RNG seed per stage so baseline/optimised share outcome shocks
        base_fc, base_fa = _realise_day_outcomes(orders, base_ot, None, cost_params, np.random.default_rng(seed * 10 + 1))
        cons_fc, cons_fa = _realise_day_outcomes(orders, cons_ot, None, cost_params, np.random.default_rng(seed * 10 + 1))
        vrp_fc, vrp_fa = _realise_day_outcomes(orders, vrp_ot, None, cost_params, np.random.default_rng(seed * 10 + 1))
        opt_fc, opt_fa = _realise_day_outcomes(orders, vrp_ot, opt_p_true, cost_params, np.random.default_rng(seed * 10 + 1))
    else:
        def _exp(ot_map: dict[str, bool], p_map: dict[str, float] | None) -> tuple[float, float]:
            tot = 0.0
            succ = 0.0
            for o in orders:
                oid = o["order_id"]
                p = float(p_map.get(oid, o["p_fail_true"])) if p_map else float(o["p_fail_true"])
                if not ot_map.get(oid, True):
                    p = min(0.95, p + OFF_WINDOW_FAIL_BUMP)
                tot += expected_failure_cost_per_order(p, cost_params)
                succ += (1.0 - p)
            return tot, (succ / n) * 100.0

        base_fc, base_fa = _exp(base_ot, None)
        cons_fc, cons_fa = _exp(cons_ot, None)
        vrp_fc, vrp_fa = _exp(vrp_ot, None)
        opt_fc, opt_fa = _exp(vrp_ot, opt_p_true)

    def _cpd(res: dict[str, Any], fc: float, int_cost: float = 0.0) -> float:
        return (
            res["total_km"] * cost_params.fuel_per_km_inr
            + res["total_rider_hours"] * cost_params.rider_hourly_inr
            + fc
            + int_cost
        ) / n

    int_cost = float(interv["summary"]["total_action_cost_inr"])
    base_cpd = _cpd(base_res, base_fc)
    cons_cpd = _cpd(consol_res, cons_fc)
    vrp_cpd = _cpd(vrp_res, vrp_fc)
    opt_cpd = _cpd(vrp_res, opt_fc, int_cost)

    return {
        "seed": seed,
        "day_name": day["day_name"],
        "weather": wx,
        "orders": len(orders),
        "stops_before": cons["summary"]["stops_before"],
        "stops_after": cons["summary"]["stops_after"],
        "baseline": {
            "cost_per_delivery_inr": round(base_cpd, 2),
            "first_attempt_success_pct": round(base_fa, 1),
            "km_per_delivery": round(base_res["total_km"] / n, 3),
            "stops_per_delivery": 1.0,
            "on_time_pct": base_res["on_time_pct"],
            "total_km": base_res["total_km"],
            "rider_hours": base_res["total_rider_hours"],
        },
        "consol_only": {
            "cost_per_delivery_inr": round(cons_cpd, 2),
            "total_km": consol_res["total_km"],
        },
        "vrp_only": {
            "cost_per_delivery_inr": round(vrp_cpd, 2),
            "total_km": vrp_res["total_km"],
        },
        "optimised": {
            "cost_per_delivery_inr": round(opt_cpd, 2),
            "first_attempt_success_pct": round(opt_fa, 1),
            "km_per_delivery": round(vrp_res["total_km"] / n, 3),
            "stops_per_delivery": round(len(stops) / n, 3),
            "on_time_pct": vrp_res["on_time_pct"],
            "total_km": vrp_res["total_km"],
            "rider_hours": vrp_res["total_rider_hours"],
            "intervention_cost_inr": round(int_cost, 2),
        },
        "saving_inr": round(base_cpd - opt_cpd, 2),
        "saving_pct": round(((base_cpd - opt_cpd) / max(base_cpd, 1e-4)) * 100.0, 1),
    }


def run_montecarlo(
    n_days: int = 7,
    start_seed: int = 500,
    n_orders: int = 1000,
    n_riders: int = 28,
    params: CostParams | None = None,
    risk_threshold: float = 0.30,
) -> dict[str, Any]:
    """Run paired-seed 7-day Monte Carlo returning daily traces + mean ± 95% CI."""
    cost_params = params or CostParams()
    daily = [
        run_single_day_comparison(
            seed=start_seed + i,
            n_orders=n_orders,
            n_riders=n_riders,
            params=cost_params,
            risk_threshold=risk_threshold,
            vrp_time_limit_ms=750,
            realise_mc=True,
        )
        for i in range(n_days)
    ]

    def _agg(side: str, key: str) -> dict[str, float]:
        return _ci95([float(d[side][key]) for d in daily])

    metrics = {
        "cost_per_delivery_inr": {
            "baseline": _agg("baseline", "cost_per_delivery_inr"),
            "optimised": _agg("optimised", "cost_per_delivery_inr"),
        },
        "first_attempt_success_pct": {
            "baseline": _agg("baseline", "first_attempt_success_pct"),
            "optimised": _agg("optimised", "first_attempt_success_pct"),
        },
        "km_per_delivery": {
            "baseline": _agg("baseline", "km_per_delivery"),
            "optimised": _agg("optimised", "km_per_delivery"),
        },
        "stops_per_delivery": {
            "baseline": _agg("baseline", "stops_per_delivery"),
            "optimised": _agg("optimised", "stops_per_delivery"),
        },
        "on_time_pct": {
            "baseline": _agg("baseline", "on_time_pct"),
            "optimised": _agg("optimised", "on_time_pct"),
        },
        "saving_per_delivery_inr": _ci95([float(d["saving_inr"]) for d in daily]),
        "saving_pct": _ci95([float(d["saving_pct"]) for d in daily]),
    }

    return {
        "n_days": n_days,
        "start_seed": start_seed,
        "n_orders_per_day": n_orders,
        "n_riders": n_riders,
        "daily": daily,
        "summary": metrics,
    }
