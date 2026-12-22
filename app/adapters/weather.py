"""Open-Meteo fog observation adapter (airport proxy; best-effort, never raises).

``fetch_fog_observation(station_code_or_airport, now)`` resolves a rail station
to its airport METAR proxy via ``app.engine.fog.AIRPORT_BY_STATION`` (NDLS ->
VIDP, LKO -> VILK, PNBE -> VEPT, ASR -> VIAR — the four airports with a fog
prior) and pulls hourly ``visibility``, ``dew_point_2m``, ``temperature_2m``,
``relative_humidity_2m`` and ``weather_code`` from Open-Meteo (no key; CC BY
4.0 data, free tier non-commercial). The hour nearest ``now`` in IST is mapped
to a ``FogObservation``; any failure or missing value returns ``None`` so the
engine simply records ``NO_FOG_DATA``.

The airport METAR/Open-Meteo value is a proxy for line-side fog, not a train
delay forecast. No network calls happen at import time.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from typing import Any

import httpx

from app.engine import FogObservation, ist_to_epoch
from app.engine.fog import AIRPORT_BY_STATION

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
DEFAULT_TIMEOUT_SEC = 3.0
HOURLY_FIELDS = "visibility,dew_point_2m,temperature_2m,relative_humidity_2m,weather_code"

#: Airport coordinates (lat, lon) for the four METAR proxies in fixtures/fog-prior.json.
AIRPORT_COORDS: dict[str, tuple[float, float]] = {
    "VIDP": (28.5562, 77.1000),  # Delhi (Indira Gandhi Intl)
    "VILK": (26.7606, 80.8893),  # Lucknow (Chaudhary Charan Singh Intl)
    "VEPT": (25.5919, 85.0880),  # Patna (Jay Prakash Narayan Intl)
    "VIAR": (31.7096, 74.7973),  # Amritsar (Sri Guru Ram Dass Jee Intl)
}

_HOURLY_TIME_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?")


def resolve_airport(station_code_or_airport: str | None) -> str | None:
    """Airport proxy for a rail station code or airport code, or None."""
    if not isinstance(station_code_or_airport, str):
        return None
    upper = station_code_or_airport.strip().upper()
    if not upper:
        return None
    if upper in AIRPORT_COORDS:
        return upper
    mapped = AIRPORT_BY_STATION.get(upper)
    if mapped and mapped in AIRPORT_COORDS:
        return mapped
    return None


def _finite(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)) and math.isfinite(value):
        return float(value)
    return None


def _parse_hour_epoch(value: Any) -> float | None:
    """Parse Open-Meteo local (Asia/Kolkata) hourly label ``YYYY-MM-DDTHH:MM`` as IST epoch."""
    if not isinstance(value, str):
        return None
    match = _HOURLY_TIME_RE.match(value.strip())
    if not match:
        return None
    year, month, day, hour, minute = (int(part) for part in match.groups()[:5])
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        return None
    try:
        return ist_to_epoch(year, month, day, hour, minute)
    except ValueError:
        return None


def parse_open_meteo(payload: Any, *, airport: str, now: float) -> FogObservation | None:
    """Pick the hour nearest ``now`` (IST) and map it to a ``FogObservation``."""
    if not isinstance(payload, Mapping):
        return None
    hourly = payload.get("hourly")
    if not isinstance(hourly, Mapping):
        return None
    times = hourly.get("time")
    visibility = hourly.get("visibility")
    temperature = hourly.get("temperature_2m")
    dew_point = hourly.get("dew_point_2m")
    if not all(isinstance(series, list) for series in (times, visibility, temperature, dew_point)):
        return None
    if not times:
        return None

    best_index: int | None = None
    best_epoch: float | None = None
    best_distance: float | None = None
    for index, label in enumerate(times):
        epoch = _parse_hour_epoch(label)
        if epoch is None:
            continue
        distance = abs(epoch - float(now))
        if best_distance is None or distance < best_distance:
            best_index, best_epoch, best_distance = index, epoch, distance
    if best_index is None or best_epoch is None:
        return None

    def _at(series: list[Any]) -> float | None:
        if best_index >= len(series):
            return None
        return _finite(series[best_index])

    vis = _at(visibility)
    temp = _at(temperature)
    dew = _at(dew_point)
    if vis is None or temp is None or dew is None:
        return None
    return FogObservation(
        airport=airport,
        visibility_m=vis,
        temp_c=temp,
        dew_point_c=dew,
        observed_at=best_epoch,
        source=f"Open-Meteo hourly visibility · {airport} (airport proxy, estimate)",
    )


def fetch_fog_observation(
    station_code_or_airport: str | None,
    now: float,
    *,
    transport: httpx.BaseTransport | None = None,
    timeout_sec: float = DEFAULT_TIMEOUT_SEC,
) -> FogObservation | None:
    """Live fog observation for a rail station (airport proxy), or None on any failure."""
    airport = resolve_airport(station_code_or_airport)
    if airport is None:
        return None
    lat, lon = AIRPORT_COORDS[airport]
    params = {
        "latitude": lat,
        "longitude": lon,
        "hourly": HOURLY_FIELDS,
        "forecast_days": 1,
        "timezone": "Asia/Kolkata",
    }
    try:
        with httpx.Client(
            timeout=httpx.Timeout(float(timeout_sec)), transport=transport
        ) as client:
            response = client.get(OPEN_METEO_URL, params=params)
            response.raise_for_status()
            payload = response.json()
        return parse_open_meteo(payload, airport=airport, now=now)
    except Exception:  # noqa: BLE001 - fog data is optional; failures degrade to NO_FOG_DATA
        return None


__all__ = [
    "AIRPORT_COORDS",
    "HOURLY_FIELDS",
    "OPEN_METEO_URL",
    "fetch_fog_observation",
    "parse_open_meteo",
    "resolve_airport",
]
