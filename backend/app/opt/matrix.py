"""Vectorised travel distance & duration matrix (Haversine x circuity x traffic/weather).

Optionally calls an OSRM table endpoint when OSRM_URL is configured and reachable.
"""

from __future__ import annotations

import logging
import os
from typing import Any

import httpx
import numpy as np

from sim.generator import WEATHER_SPEED_MULT

logger = logging.getLogger(__name__)

EARTH_RADIUS_KM = 6371.0
ROAD_CIRCUITY = 1.32          # Calibrated urban road distance / straight-line factor
BASE_SPEED_KMH = 18.0         # Typical Bengaluru 2W average incl. signals


def haversine_km_matrix(lats: np.ndarray, lngs: np.ndarray) -> np.ndarray:
    """Pairwise Haversine distances in km."""
    lat_rad = np.radians(lats)[:, None]
    lng_rad = np.radians(lngs)[:, None]
    dlat = lat_rad - lat_rad.T
    dlng = lng_rad - lng_rad.T
    a = np.sin(dlat / 2.0) ** 2 + np.cos(lat_rad) * np.cos(lat_rad.T) * np.sin(dlng / 2.0) ** 2
    c = 2.0 * np.arcsin(np.sqrt(np.clip(a, 0.0, 1.0)))
    return EARTH_RADIUS_KM * c


def _try_osrm_table(coords: list[tuple[float, float]]) -> tuple[np.ndarray, np.ndarray] | None:
    osrm_url = os.getenv("OSRM_URL", "").strip()
    if not osrm_url or len(coords) > 100:
        return None
    coord_str = ";".join(f"{lng:.6f},{lat:.6f}" for lat, lng in coords)
    try:
        r = httpx.get(
            f"{osrm_url.rstrip('/')}/table/v1/driving/{coord_str}",
            params={"annotations": "distance,duration"},
            timeout=3.0,
        )
        r.raise_for_status()
        data = r.json()
        if data.get("code") != "Ok":
            return None
        dist_km = np.array(data["distances"], dtype=float) / 1000.0
        dur_min = np.array(data["durations"], dtype=float) / 60.0
        return dist_km, dur_min
    except Exception as exc:
        logger.warning("OSRM unavailable (%s); falling back to Haversine matrix", exc)
        return None


def build_matrices(
    nodes: list[dict[str, Any]],
    weather: str = "clear",
    zone_penalties: dict[str, dict[str, Any]] | None = None,
    use_rider_preferences: bool = False,
    blocked_pincode: str | None = None,
    use_osrm: bool = False,
) -> tuple[np.ndarray, np.ndarray]:
    """Return (dist_km, dur_min) matrices for node 0 = hub, nodes 1..N = stops.

    `dur_min` optionally incorporates learned rider-preference zone friction and
    simulated road blockages so VRPTW plans executable detours.
    """
    n = len(nodes)
    if use_osrm and n <= 100:
        osrm_res = _try_osrm_table([(float(x["lat"]), float(x["lng"])) for x in nodes])
        if osrm_res is not None:
            return osrm_res

    lats = np.array([float(x["lat"]) for x in nodes], dtype=float)
    lngs = np.array([float(x["lng"]) for x in nodes], dtype=float)
    dist_km = haversine_km_matrix(lats, lngs) * ROAD_CIRCUITY
    np.fill_diagonal(dist_km, 0.0)

    weather_mult = WEATHER_SPEED_MULT.get(weather, 1.0)
    dur_min = (dist_km / BASE_SPEED_KMH) * 60.0 * weather_mult

    # Apply learned rider-preference friction symmetrically to destination zone edges
    if use_rider_preferences and zone_penalties:
        mults = np.array(
            [zone_penalties.get(str(x.get("pincode", "")), {}).get("multiplier", 1.0) for x in nodes],
            dtype=float,
        )
        edge_mult = np.maximum(mults[:, None], mults[None, :])
        dur_min = dur_min * edge_mult
        np.fill_diagonal(dur_min, 0.0)

    # Simulated road blockage / diversion corridor on one pincode
    if blocked_pincode:
        blocked = np.array([str(x.get("pincode", "")) == blocked_pincode for x in nodes], dtype=bool)
        if blocked.any():
            factor = np.where(blocked[:, None] | blocked[None, :], 1.65, 1.0)
            dist_km = dist_km * np.where(blocked[:, None] | blocked[None, :], 1.38, 1.0)
            dur_min = dur_min * factor
            np.fill_diagonal(dist_km, 0.0)
            np.fill_diagonal(dur_min, 0.0)

    return dist_km, dur_min
