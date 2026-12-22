"""Google OR-Tools multi-rider VRPTW with risk, rider-preference, and fairness modes.

For fast <3s live re-optimisation on 1,000+ orders, large instances are partitioned
into balanced angular sectors around the hub and solved concurrently with OR-Tools.
"""

from __future__ import annotations

import math
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import numpy as np
from ortools.constraint_solver import pywrapcp, routing_enums_pb2

from backend.app.opt.matrix import build_matrices
from sim.cost_model import CostParams

COST_SCALE = 100  # integer paise/scaled-rupee precision for OR-Tools


def _solve_sector(
    hub: dict[str, Any],
    stops: list[dict[str, Any]],
    riders: list[dict[str, Any]],
    cost_params: CostParams,
    weather: str,
    zone_penalties: dict[str, dict[str, Any]] | None,
    use_rider_preferences: bool,
    fairness_mode: bool,
    blocked_pincode: str | None,
    time_limit_ms: int,
) -> tuple[list[dict[str, Any]], list[str]]:
    if not stops or not riders:
        return [], [s["stop_id"] for s in stops]

    nodes = [hub] + stops
    dist_km, dur_min = build_matrices(
        nodes,
        weather=weather,
        zone_penalties=zone_penalties,
        use_rider_preferences=use_rider_preferences,
        blocked_pincode=blocked_pincode,
    )

    n_nodes = len(nodes)
    n_veh = len(riders)

    # Ensure total capacity strictly fits demand (safety bump during severe rider loss)
    total_demand = sum(int(s["parcel_count"]) for s in stops)
    caps = [int(r["capacity_parcels"]) for r in riders]
    if sum(caps) < total_demand:
        extra = math.ceil((total_demand - sum(caps)) / n_veh) + 2
        caps = [c + extra for c in caps]

    manager = pywrapcp.RoutingIndexManager(n_nodes, n_veh, 0)
    routing = pywrapcp.RoutingModel(manager)

    # Travel + time + mild risk-distance cost matrix (integer paise)
    fuel_km = cost_params.fuel_per_km_inr
    rider_min = cost_params.rider_hourly_inr / 60.0
    cost_mat = (dist_km * fuel_km + dur_min * rider_min) * COST_SCALE
    cost_int = np.rint(cost_mat).astype(int)

    def transit_cost(from_idx: int, to_idx: int) -> int:
        return int(cost_int[manager.IndexToNode(from_idx), manager.IndexToNode(to_idx)])

    cost_cb_idx = routing.RegisterTransitCallback(transit_cost)
    routing.SetArcCostEvaluatorOfAllVehicles(cost_cb_idx)

    # Capacity dimension
    demands = [0] + [int(s["parcel_count"]) for s in stops]

    def demand_cb(from_idx: int) -> int:
        return demands[manager.IndexToNode(from_idx)]

    demand_cb_idx = routing.RegisterUnaryTransitCallback(demand_cb)
    routing.AddDimensionWithVehicleCapacity(
        demand_cb_idx,
        0,
        caps,
        True,
        "Capacity",
    )

    # Time dimension (minutes from 09:00 shift start, with service time)
    svc_times = [0.0] + [float(s["service_min"]) for s in stops]
    dur_int = np.rint(dur_min).astype(int)
    svc_int = [int(round(x)) for x in svc_times]

    def time_cb(from_idx: int, to_idx: int) -> int:
        i = manager.IndexToNode(from_idx)
        j = manager.IndexToNode(to_idx)
        return int(dur_int[i, j]) + svc_int[i]

    time_cb_idx = routing.RegisterTransitCallback(time_cb)
    # Allow slight overtime buffer so severe disruptions remain feasible
    shift_cap = 495 if fairness_mode else 600
    routing.AddDimension(
        time_cb_idx,
        90,  # wait slack for early arrival into customer window
        shift_cap,
        False,
        "Time",
    )
    time_dim = routing.GetDimensionOrDie("Time")

    # Apply soft customer time windows — tighter penalty for higher-risk stops!
    for i, stop in enumerate(stops, start=1):
        idx = manager.NodeToIndex(i)
        tw_s = max(0, int(stop["tw_start_min"]))
        tw_e = min(shift_cap, max(tw_s + 30, int(stop["tw_end_min"])))
        time_dim.CumulVar(idx).SetRange(0, shift_cap)
        p_fail = float(stop.get("p_fail_avg", 0.15))
        # Penalty per minute outside preferred window scales with expected failure cost
        penalty = int((12 + p_fail * 120) * (cost_params.reattempt_cost_inr / 65.0))
        time_dim.SetCumulVarSoftLowerBound(idx, tw_s, penalty)
        time_dim.SetCumulVarSoftUpperBound(idx, tw_e, penalty)

    # Shift start/end flexibility
    for v in range(n_veh):
        time_dim.CumulVar(routing.Start(v)).SetRange(0, 30)
        routing.AddVariableMinimizedByFinalizer(time_dim.CumulVar(routing.End(v)))

    if fairness_mode:
        # Balance route durations across riders (visible trade-off in ₹ cost of fairness)
        time_dim.SetGlobalSpanCostCoefficient(int(rider_min * 1.45 * COST_SCALE))
        cap_dim = routing.GetDimensionOrDie("Capacity")
        cap_dim.SetGlobalSpanCostCoefficient(180)
    else:
        time_dim.SetGlobalSpanCostCoefficient(int(rider_min * 0.15 * COST_SCALE))

    # Disjunction safety (huge penalty so all stops are served unless impossible)
    drop_penalty = 5_000_000
    for i in range(1, n_nodes):
        routing.AddDisjunction([manager.NodeToIndex(i)], drop_penalty)

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.FromMilliseconds(max(300, int(time_limit_ms)))

    solution = routing.SolveWithParameters(search_params)
    if solution is None:
        return [], [s["stop_id"] for s in stops]

    routes_out: list[dict[str, Any]] = []
    served_ids: set[str] = set()

    for v in range(n_veh):
        index = routing.Start(v)
        stops_seq: list[dict[str, Any]] = []
        r_km = 0.0
        r_min = 0.0
        curr_node = 0
        parcels_r = 0

        while not routing.IsEnd(index):
            next_idx = solution.Value(routing.NextVar(index))
            next_node = manager.IndexToNode(next_idx)
            r_km += float(dist_km[curr_node, next_node])
            r_min += float(dur_min[curr_node, next_node])

            if next_node != 0:
                s = stops[next_node - 1]
                arr = float(solution.Value(time_dim.CumulVar(next_idx)))
                tw_s, tw_e = int(s["tw_start_min"]), int(s["tw_end_min"])
                on_time = (tw_s - 15) <= arr <= (tw_e + 15)
                served_ids.add(s["stop_id"])
                parcels_r += int(s["parcel_count"])
                stops_seq.append({
                    "id": s["stop_id"],
                    "order_ids": s["order_ids"],
                    "society_name": s["society_name"],
                    "lat": s["lat"],
                    "lng": s["lng"],
                    "arrival_min": round(arr, 1),
                    "tw_start_min": tw_s,
                    "tw_end_min": tw_e,
                    "parcel_count": s["parcel_count"],
                    "p_fail_avg": s["p_fail_avg"],
                    "on_time": on_time,
                    "pincode": s["pincode"],
                    "digipin": s["digipin"],
                    "cluster_id": s.get("cluster_id"),
                })
                r_min += float(s["service_min"])

            curr_node = next_node
            index = next_idx

        if stops_seq:
            routes_out.append({
                "rider_id": riders[v]["rider_id"],
                "rider_name": riders[v]["name"],
                "vehicle_type": riders[v]["vehicle_type"],
                "home_area": riders[v].get("home_area", ""),
                "distance_km": round(r_km, 2),
                "duration_min": round(r_min, 1),
                "duration_hours": round(r_min / 60.0, 2),
                "stops_count": len(stops_seq),
                "parcels_count": parcels_r,
                "capacity_parcels": riders[v]["capacity_parcels"],
                "utilization_pct": round((parcels_r / max(riders[v]["capacity_parcels"], 1)) * 100.0, 1),
                "stops": stops_seq,
            })

    dropped = [s["stop_id"] for s in stops if s["stop_id"] not in served_ids]
    return routes_out, dropped


def _partition_sectors(
    hub: dict[str, Any],
    stops: list[dict[str, Any]],
    riders: list[dict[str, Any]],
    n_sectors: int,
) -> list[tuple[list[dict[str, Any]], list[dict[str, Any]]]]:
    """Balanced angular sector partitioning around hub by parcel demand."""
    hlat, hlng = float(hub["lat"]), float(hub["lng"])
    ranked = sorted(
        stops,
        key=lambda s: math.atan2(float(s["lat"]) - hlat, float(s["lng"]) - hlng),
    )
    total_parcels = max(sum(int(s["parcel_count"]) for s in ranked), 1)
    n_riders = len(riders)
    n_sectors = max(1, min(n_sectors, n_riders, len(ranked)))

    # Divide riders as evenly as possible
    rider_splits: list[list[dict[str, Any]]] = []
    q, rem = divmod(n_riders, n_sectors)
    cursor = 0
    for k in range(n_sectors):
        cnt = q + (1 if k < rem else 0)
        rider_splits.append(riders[cursor: cursor + cnt])
        cursor += cnt

    # Assign contiguous angular stops matching rider share of capacity
    total_cap = max(sum(r["capacity_parcels"] for r in riders), 1)
    sectors: list[tuple[list[dict[str, Any]], list[dict[str, Any]]]] = []
    s_idx = 0
    cum_demand = 0.0
    cum_cap_target = 0.0
    for k, r_group in enumerate(rider_splits):
        group_stops: list[dict[str, Any]] = []
        cum_cap_target += (sum(r["capacity_parcels"] for r in r_group) / total_cap) * total_parcels
        while s_idx < len(ranked):
            is_last = k == n_sectors - 1
            nxt_demand = int(ranked[s_idx]["parcel_count"])
            if not is_last and group_stops and (cum_demand + nxt_demand * 0.5) > cum_cap_target:
                break
            group_stops.append(ranked[s_idx])
            cum_demand += nxt_demand
            s_idx += 1
        sectors.append((group_stops, r_group))
    return sectors


def solve_vrptw(
    hub: dict[str, Any],
    stops: list[dict[str, Any]],
    riders: list[dict[str, Any]],
    cost_params: CostParams,
    weather: str = "clear",
    zone_penalties: dict[str, dict[str, Any]] | None = None,
    use_rider_preferences: bool = False,
    fairness_mode: bool = False,
    blocked_pincode: str | None = None,
    total_time_limit_ms: int = 1800,
) -> dict[str, Any]:
    """Solve full multi-rider VRPTW, partitioned across parallel sectors for <3s speed."""
    t0 = time.perf_counter()
    if not stops or not riders:
        return {
            "routes": [],
            "dropped_stop_ids": [s["stop_id"] for s in stops],
            "total_km": 0.0,
            "total_rider_hours": 0.0,
            "on_time_pct": 100.0,
            "active_riders": 0,
            "solve_ms": 0.0,
            "fairness": {"gini_hours": 0.0, "max_hours": 0.0, "min_hours": 0.0, "spread_hours": 0.0},
        }

    # Partition when instance is large enough to benefit from parallel solving
    if len(stops) > 150 and len(riders) >= 8:
        n_sectors = 4 if len(riders) >= 16 else 2
        sectors = _partition_sectors(hub, stops, riders, n_sectors)
        per_sector_ms = max(450, int(total_time_limit_ms * 0.85))
        all_routes: list[dict[str, Any]] = []
        all_dropped: list[str] = []
        with ThreadPoolExecutor(max_workers=len(sectors)) as ex:
            futs = [
                ex.submit(
                    _solve_sector,
                    hub,
                    s_stops,
                    s_riders,
                    cost_params,
                    weather,
                    zone_penalties,
                    use_rider_preferences,
                    fairness_mode,
                    blocked_pincode,
                    per_sector_ms,
                )
                for s_stops, s_riders in sectors
            ]
            for f in futs:
                r_part, d_part = f.result()
                all_routes.extend(r_part)
                all_dropped.extend(d_part)
    else:
        all_routes, all_dropped = _solve_sector(
            hub,
            stops,
            riders,
            cost_params,
            weather,
            zone_penalties,
            use_rider_preferences,
            fairness_mode,
            blocked_pincode,
            total_time_limit_ms,
        )

    total_km = sum(r["distance_km"] for r in all_routes)
    total_hours = sum(r["duration_hours"] for r in all_routes)
    total_parcels = sum(r["parcels_count"] for r in all_routes)
    on_time_parcels = sum(
        s["parcel_count"] for r in all_routes for s in r["stops"] if s["on_time"]
    )
    hours_list = sorted(r["duration_hours"] for r in all_routes)
    gini = 0.0
    if len(hours_list) > 1 and sum(hours_list) > 0:
        n = len(hours_list)
        cum = sum((i + 1) * h for i, h in enumerate(hours_list))
        gini = (2.0 * cum) / (n * sum(hours_list)) - (n + 1.0) / n

    solve_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "routes": sorted(all_routes, key=lambda r: r["rider_id"]),
        "dropped_stop_ids": all_dropped,
        "total_km": round(total_km, 2),
        "total_rider_hours": round(total_hours, 2),
        "on_time_pct": round((on_time_parcels / max(total_parcels, 1)) * 100.0, 1),
        "active_riders": len(all_routes),
        "solve_ms": round(solve_ms, 1),
        "fairness": {
            "gini_hours": round(max(0.0, gini), 3),
            "max_hours": round(max(hours_list), 2) if hours_list else 0.0,
            "min_hours": round(min(hours_list), 2) if hours_list else 0.0,
            "spread_hours": round((max(hours_list) - min(hours_list)), 2) if hours_list else 0.0,
        },
    }
