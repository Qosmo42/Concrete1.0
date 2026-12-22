"""Winter-fog prior and fogRisk (docs/DATA.md section 6).

``fogRisk = clamp01(P1k[airport][month][band(hour)] * V(vis) * D(T - Td))``

The prior table is loaded from ``<repo>/fixtures/fog-prior.json`` through
``app.fixtures`` (path resolved from the package location, not the cwd).
Constants are uncalibrated estimates; fogRisk stretches a platform change, it
is not a train-delay forecast.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal

from app.fixtures import load_fog_prior

from .stats import clamp01, is_finite_num, round_half_up
from .time import MonthKey, ist_month_key, ist_parts
from .types import FogAssessmentInput, FogObservation, FogReason

BandKey = Literal["00-03", "03-06", "06-09", "09-12", "12-24"]

_PRIOR: dict[str, Any] = load_fog_prior()

FOG_BANDS: tuple[BandKey, ...] = tuple(_PRIOR["bands"])
FOG_SEASON_MONTHS: tuple[MonthKey, ...] = tuple(_PRIOR["seasonMonths"])
FOG_BUFFER_MAX_MIN: float = _PRIOR["constants"]["maxBufferMin"]
FOG_EARLIER_SERVICE_THRESHOLD: float = _PRIOR["constants"]["earlierServiceThreshold"]
DEPRESSION_RATE: float = _PRIOR["constants"]["depressionRate"]
DEPRESSION_FREE: float = _PRIOR["constants"]["depressionFree"]

#: Rail station code -> airport METAR proxy (only the four stations with a published prior).
AIRPORT_BY_STATION: dict[str, str] = dict(_PRIOR["railToAirport"])


def fog_prior_table() -> dict[str, Any]:
    """Return the raw fog-prior fixture (bands, p1k table, constants)."""
    return _PRIOR


def band_index_for_hour(hour: float) -> int:
    """Hour band index 0..4 for an IST hour-of-day. Midnight wraps to band 0, 24 -> 0."""
    h = math.floor(hour) % 24 if is_finite_num(hour) else 0
    if h < 3:
        return 0
    if h < 6:
        return 1
    if h < 9:
        return 2
    if h < 12:
        return 3
    return 4


def band_for_hour(hour: float) -> BandKey:
    """Human-readable hour band (``00-03`` .. ``12-24``) for an IST hour."""
    idx = band_index_for_hour(hour)
    return FOG_BANDS[idx] if 0 <= idx < len(FOG_BANDS) else "00-03"


def visibility_factor(visibility_m: float) -> float:
    """Visibility factor V(vis) in metres. NaN/unknown visibility is the worst case (1.0)."""
    if visibility_m is None:
        return 1.0
    if isinstance(visibility_m, float) and math.isnan(visibility_m):
        return 1.0
    bands = _PRIOR["constants"]["visibilityBands"]
    for band in bands:
        if visibility_m <= band["maxM"]:
            return float(band["factor"])
    return float(_PRIOR["constants"]["defaultVisibilityFactor"])


def dew_point_factor(dew_point_depression: float) -> float:
    """Dew-point factor D(T - Td) = exp(-0.18 * max(0, depression - 1))."""
    dep = dew_point_depression if is_finite_num(dew_point_depression) else 0.0
    return math.exp(-DEPRESSION_RATE * max(0.0, dep - DEPRESSION_FREE))


def band_prior(airport: str | None, month_key: str, hour: float) -> float:
    """Hour-band prior P(< 1 km) for airport x month x hour. 0 outside Dec-Feb or unknown airport."""
    if not airport:
        return 0.0
    row = _PRIOR["p1k"].get(airport)
    if not row:
        return 0.0
    bands = row.get(month_key)
    if not bands:
        return 0.0
    idx = band_index_for_hour(hour)
    return float(bands[idx]) if 0 <= idx < len(bands) else 0.0


def fog_risk_of(prior: float, visibility_m: float, dew_point_depression: float) -> float:
    """fogRisk = clamp01(prior * V(vis) * D(T - Td))."""
    p = clamp01(prior) if is_finite_num(prior) else 0.0
    return clamp01(p * visibility_factor(visibility_m) * dew_point_factor(dew_point_depression))


def fog_buffer_minutes(risk: float) -> int:
    """Buffer minutes added to the walk: round(25 * fogRisk), half up."""
    r = clamp01(risk) if is_finite_num(risk) else 0.0
    return int(round_half_up(FOG_BUFFER_MAX_MIN * r))


def recommends_earlier_service(risk: float) -> bool:
    """fogRisk >= 0.30 recommends booking one earlier service."""
    r = clamp01(risk) if is_finite_num(risk) else 0.0
    return r >= FOG_EARLIER_SERVICE_THRESHOLD


@dataclass(frozen=True, slots=True)
class FogAssessment:
    """Result of assessing fog risk at a place and IST instant."""

    available: bool
    airport: str | None
    month: str | None
    band: BandKey | None
    prior: float
    visibility_factor: float
    dew_point_factor: float
    dew_point_depression: float | None
    risk: float
    buffer_add_min: int
    recommend_earlier_service: bool
    reason: FogReason


def unavailable_fog(reason: FogReason) -> FogAssessment:
    """Zero-risk assessment when fog data is missing or not applicable."""
    return FogAssessment(
        available=False,
        airport=None,
        month=None,
        band=None,
        prior=0.0,
        visibility_factor=0.0,
        dew_point_factor=0.0,
        dew_point_depression=None,
        risk=0.0,
        buffer_add_min=0,
        recommend_earlier_service=False,
        reason=reason,
    )


def _coerce_fog_input(inp: FogAssessmentInput | Mapping[str, Any]) -> FogAssessmentInput:
    if isinstance(inp, FogAssessmentInput):
        return inp
    return FogAssessmentInput.model_validate(inp)


def assess_fog(inp: FogAssessmentInput | Mapping[str, Any]) -> FogAssessment:
    """Assess fog from an explicit airport, month key and IST hour."""
    data = _coerce_fog_input(inp)
    if (
        not is_finite_num(data.visibility_m)
        or not is_finite_num(data.temp_c)
        or not is_finite_num(data.dew_point_c)
    ):
        return unavailable_fog("NO_FOG_DATA")
    if not data.airport or data.airport not in _PRIOR["p1k"]:
        return unavailable_fog("AIRPORT_NOT_IN_PRIOR")
    if data.month_key not in FOG_SEASON_MONTHS:
        return unavailable_fog("OUTSIDE_FOG_SEASON")

    prior = band_prior(data.airport, data.month_key, data.hour)
    depression = float(data.temp_c) - float(data.dew_point_c)
    v = visibility_factor(float(data.visibility_m))
    d = dew_point_factor(depression)
    risk = clamp01(prior * v * d)
    return FogAssessment(
        available=True,
        airport=data.airport,
        month=data.month_key,
        band=band_for_hour(data.hour),
        prior=prior,
        visibility_factor=v,
        dew_point_factor=d,
        dew_point_depression=depression,
        risk=risk,
        buffer_add_min=fog_buffer_minutes(risk),
        recommend_earlier_service=recommends_earlier_service(risk),
        reason="OK",
    )


def _obs_field(obs: Any, snake: str, camel: str, default: Any = None) -> Any:
    if obs is None:
        return default
    if isinstance(obs, Mapping):
        return obs.get(snake, obs.get(camel, default))
    return getattr(obs, snake, default)


def assess_fog_at(epoch_sec: float, obs: FogObservation | Mapping[str, Any]) -> FogAssessment:
    """Assess fog at an IST instant using the prior table."""
    parts = ist_parts(epoch_sec)
    return assess_fog(
        FogAssessmentInput(
            airport=_obs_field(obs, "airport", "airport"),
            month_key=ist_month_key(epoch_sec),
            hour=parts.hour,
            visibility_m=_obs_field(obs, "visibility_m", "visibilityM"),
            temp_c=_obs_field(obs, "temp_c", "tempC"),
            dew_point_c=_obs_field(obs, "dew_point_c", "dewPointC"),
        )
    )


__all__ = [
    "AIRPORT_BY_STATION",
    "DEPRESSION_FREE",
    "DEPRESSION_RATE",
    "FOG_BANDS",
    "FOG_BUFFER_MAX_MIN",
    "FOG_EARLIER_SERVICE_THRESHOLD",
    "FOG_SEASON_MONTHS",
    "BandKey",
    "FogAssessment",
    "assess_fog",
    "assess_fog_at",
    "band_for_hour",
    "band_index_for_hour",
    "band_prior",
    "dew_point_factor",
    "fog_buffer_minutes",
    "fog_prior_table",
    "fog_risk_of",
    "recommends_earlier_service",
    "unavailable_fog",
    "visibility_factor",
]
