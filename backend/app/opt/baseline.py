"""Defensible naive baseline: no consolidation, sequential pincode split, nearest-neighbour."""

from __future__ import annotations

from typing import Any

import numpy as np

from backend.app.opt.consolidate import UNCONSOLIDATED_SERVICE_MIN
from backend.app.opt.matrix import build_matrices


def _nearest_neighbour_order(indices: list[int], dist_km: np.ndarray) -> list[int]:
    """Simple greedy nearest-neighbour starting from hub index 0."""
    unvisited = set(indices)
    route: list[int] = []
    curr = 0
    while unvisited:
        nxt = min(unvisited, key=lambda j: dist_km[curr, j])
        unvisited.remove(nxt)
        route.append(nxt)
        curr = nxt
    return route


def solve_baseline(
    hub: dict[str, Any],
    items: list[dict[str, Any]],
    riders: list[dict[str, Any]],
    weather: str = "clear",
    service_min_key: str | None = None,
    parcel_count_key: str | None = None,
    blocked_pincode: str | None = None,
) -> dict[str, Any]:
    """Route items (raw orders OR consolidated stops) naively across riders.

    Used twice for exact waterfall accounting:
    1. Baseline (raw unconsolidated orders)
    2. + Consolidation only (consolidated stops, naive nearest-neighbour)
    """
    if not items or not riders:
        return {"routes": [], "total_km": 0.0, "total_rider_hours": 0.0, "on_time_pct": 100.0}

    nodes = [hub] + items
    dist_km, dur_min = build_matrices(nodes, weather=weather, blocked_pincode=blocked_pincode)

    # Naive sequential assignment (sorted by arrival index / pincode only — typical manual dispatch)
    n_riders = len(riders)
    sorted_indices = sorted(range(1, len(nodes)), key=lambda i: (str(nodes[i].get("pincode", "")), i))
    buckets: list[list[int]] = [[] for _ in range(n_riders)]
    rider_loads = [0] * n_riders

    for idx in sorted_indices:
        demand = int(nodes[idx].get(parcel_count_key, 1)) if parcel_count_key else 1
        # Assign sequentially into first rider with remaining capacity, else least-loaded
        placed = False
        for r in range(n_riders):
            if rider_loads[r] + demand <= int(riders[r]["capacity_parcels"]):
                buckets[r].append(idx)
                rider_loads[r] += demand
                placed = True
                break
        if not placed:
            r = int(np.argmin(rider_loads))
            buckets[r].append(idx)
            rider_loads[r] += demand

    routes: list[dict[str, Any]] = []
    total_km = 0.0
    total_min = 0.0
    on_time_parcels = 0
    total_parcels = 0

    for r, idxs in enumerate(buckets):
        if not idxs:
            continue
        seq = _nearest_neighbour_order(idxs, dist_km)
        r_km = 0.0
        r_min = 0.0
        curr = 0
        stops_out: list[dict[str, Any]] = []
        parcels_r = 0

        for nxt in seq:
            node = nodes[nxt]
            r_km += float(dist_km[curr, nxt])
            r_min += float(dur_min[curr, nxt])
            arrival = r_min
            svc = float(node.get(service_min_key, UNCONSOLIDATED_SERVICE_MIN)) if service_min_key else UNCONSOLIDATED_SERVICE_MIN
            demand = int(node.get(parcel_count_key, 1)) if parcel_count_key else 1
            tw_s = int(node.get("tw_start_min", 0))
            tw_e = int(node.get("tw_end_min", 540))
            is_on_time = tw_s - 15 <= arrival <= tw_e + 15
            if is_on_time:
                on_time_parcels += demand
            total_parcels += demand
            parcels_r += demand

            stops_out.append({
                "id": node.get("stop_id") or node.get("order_id"),
                "lat": node["lat"],
                "lng": node["lng"],
                "arrival_min": round(arrival, 1),
                "parcel_count": demand,
                "on_time": is_on_time,
                "pincode": node.get("pincode"),
            })
            r_min += svc
            curr = nxt

        # Return to hub
        r_km += float(dist_km[curr, 0])
        r_min += float(dur_min[curr, 0])

        total_km += r_km
        total_min += r_min
        routes.append({
            "rider_id": riders[r]["rider_id"],
            "rider_name": riders[r]["name"],
            "vehicle_type": riders[r]["vehicle_type"],
            "distance_km": round(r_km, 2),
            "duration_min": round(r_min, 1),
            "duration_hours": round(r_min / 60.0, 2),
            "stops_count": len(stops_out),
            "parcels_count": parcels_r,
            "capacity_parcels": riders[r]["capacity_parcels"],
            "stops": stops_out,
        })

    return {
        "routes": routes,
        "total_km": round(total_km, 2),
        "total_rider_hours": round(total_min / 60.0, 2),
        "on_time_pct": round((on_time_parcels / max(total_parcels, 1)) * 100.0, 1),
        "active_riders": len(routes),
    }
