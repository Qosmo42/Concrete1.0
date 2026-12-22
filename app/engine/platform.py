"""Station-specific platform-change model (README "Station-specific platform-change fixture").

``change = clamp(ceil((4 + 0.40*d*D + V)*M), 6, 25)``
  ``d = (P-1)/3``, ``D = 1 + 0.25*max(0, 2-F)``
  ``V = 6`` stairs-only ('n') / ``4`` step-free ('y') / ``5`` unknown
  ``M = 1.15`` if ``P >= 10`` else 1
Same island/platform = 3 min. ``P(change) = 1 - 2/P`` (clamped to [0, 1]).
Expected buffer = ``(2/P)*3 + (1 - 2/P)*change``.

Platform numbers are NEVER cached here: every call resolves the observation it
is given.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal

from .fog import fog_buffer_minutes
from .stats import clamp, clamp01, is_finite_num
from .types import (
    PlatformChangeParams,
    PlatformObservation,
    StationParams,
    StepFree,
    WalkInput,
)

SAME_ISLAND_MIN = 3
PLATFORM_CHANGE_MIN = 6
PLATFORM_CHANGE_MAX = 25
HIGH_PLATFORM_COUNT = 10
HIGH_PLATFORM_MULTIPLIER = 1.15
#: Inferred heuristic: p90 platform-change time = chg + 3 min, so sigma_walk = (3/1.28)*60 s.
P90_MARGIN_MIN = 3
#: Guessed fallback for a station missing from the fixture: conservative vs the fixture median (11 min).
UNKNOWN_STATION_CHG_MIN = 12
#: Unknown platform widens the station default: +3 min and sigma_walk x 1.5 (inferred, documented).
UNKNOWN_PLATFORM_WIDEN_MIN = 3
UNKNOWN_PLATFORM_SIGMA_MULTIPLIER = 1.5
P90_TO_SIGMA_DIVISOR = 1.28
#: Unknown footbridge count: assume 2 (no D penalty) when the fixture has no value.
UNKNOWN_FOOTBRIDGES = 2

WalkKind = Literal[
    "same_island",
    "change_known",
    "station_fallback",
    "tentative_default",
    "unknown_widened",
]


def _obj_field(obj: Any, snake: str, camel: str, default: Any = None) -> Any:
    """Read a field from a Pydantic model, dict (camelCase or snake_case) or None."""
    if obj is None:
        return default
    if isinstance(obj, Mapping):
        if snake in obj:
            return obj[snake]
        if camel in obj:
            return obj[camel]
        return default
    return getattr(obj, snake, default)


def _step_free_code(step_free: StepFree | str | None | Any) -> StepFree:
    return step_free if step_free in ("y", "n", "u") else "u"


def vertical_penalty_min(step_free: StepFree | str | None | Any) -> int:
    """V: 6 stairs-only / 4 step-free / 5 unknown."""
    sf = _step_free_code(step_free)
    if sf == "y":
        return 4
    if sf == "n":
        return 6
    return 5


def platform_change_minutes(
    params: PlatformChangeParams | StationParams | Mapping[str, Any] | None,
) -> int:
    """Typical minutes to change platforms at a station (integer, 6..25)."""
    p = _obj_field(params, "platforms", "platforms")
    if not is_finite_num(p) or p < 1:
        return UNKNOWN_STATION_CHG_MIN
    footbridges = _obj_field(params, "footbridges", "footbridges")
    if not is_finite_num(footbridges):
        footbridges = UNKNOWN_FOOTBRIDGES
    d = (p - 1) / 3
    dfactor = 1 + 0.25 * max(0, 2 - footbridges)
    v = vertical_penalty_min(_obj_field(params, "step_free", "stepFree"))
    m = HIGH_PLATFORM_MULTIPLIER if p >= HIGH_PLATFORM_COUNT else 1
    raw = (4 + 0.4 * d * dfactor + v) * m
    return int(clamp(math.ceil(raw), PLATFORM_CHANGE_MIN, PLATFORM_CHANGE_MAX))


def p_platform_change(platforms: float | None) -> float:
    """P(platform change) = 1 - 2/P, clamped to [0, 1] (0 for P <= 1)."""
    if not is_finite_num(platforms) or platforms <= 0:
        return 0.0
    return clamp01(1 - 2 / platforms)


def expected_buffer_min(platforms: float | None, change_min: float) -> float:
    """Expected buffer in minutes = (2/P)*3 + (1 - 2/P)*change, using the fixture ``chg``."""
    # 2/P is the chance the platform does NOT change (same island).
    q = 1 - p_platform_change(platforms)
    return q * SAME_ISLAND_MIN + (1 - q) * change_min


def p90_change_minutes(station: StationParams | Mapping[str, Any] | None, chg: float) -> float:
    """p90 platform-change minutes: explicit p90Min when present, otherwise chg + 3 (inferred)."""
    p90 = _obj_field(station, "p90_min", "p90Min")
    if is_finite_num(p90) and p90 >= chg:
        return p90
    return chg + P90_MARGIN_MIN


@dataclass(frozen=True, slots=True)
class ResolvedPlatform:
    """Resolved platform observation. A tentative number is never returned or cached."""

    kind: Literal["observed", "tentative", "unknown"]
    #: Only populated for ``observed``. A tentative number is never returned or cached.
    platform: int | float | None
    tentative: bool
    cacheable: bool
    provenance: Literal["observed", "tentative", "guessed"]
    note: str


def _normalise_platform(value: Any) -> int | float | None:
    if not is_finite_num(value) or value <= 0:
        return None
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def resolve_platform(
    obs: PlatformObservation | Mapping[str, Any] | None,
) -> ResolvedPlatform:
    """Resolve a raw platform observation. Fresh object every call; nothing is memoised."""
    if obs is None:
        return ResolvedPlatform(
            kind="unknown",
            platform=None,
            tentative=False,
            cacheable=False,
            provenance="guessed",
            note="no platform observation",
        )
    raw_platform = _obj_field(obs, "platform", "platform")
    tentative = _obj_field(obs, "tentative", "tentative", False) is True
    num = _normalise_platform(raw_platform)
    if tentative:
        return ResolvedPlatform(
            kind="tentative",
            platform=None,
            tentative=True,
            cacheable=False,
            provenance="tentative",
            note="tentative (*) platform: number is not cached or used",
        )
    if num is None:
        return ResolvedPlatform(
            kind="unknown",
            platform=None,
            tentative=False,
            cacheable=False,
            provenance="guessed",
            note="platform unknown",
        )
    return ResolvedPlatform(
        kind="observed",
        platform=num,
        tentative=False,
        cacheable=True,
        provenance="observed",
        note="observed platform",
    )


def is_same_island(
    a: float,
    b: float,
    station: StationParams | Mapping[str, Any] | None = None,
) -> bool:
    """Same platform number or same island group (when the station lists islands)."""
    if a == b:
        return True
    islands = _obj_field(station, "islands", "islands")
    if isinstance(islands, list):
        return any(
            isinstance(group, (list, tuple)) and a in group and b in group for group in islands
        )
    return False


@dataclass(frozen=True, slots=True)
class WalkEstimate:
    """Walk estimate between leg 1's arrival platform and leg 2's departure platform."""

    walk_sec: float
    sigma_walk_sec: float
    kind: WalkKind
    #: Median change minutes before the fog stretch (includes +3 when widened).
    change_minutes: float
    fog_buffer_min: int
    #: True when the estimate relies on a default/fallback rather than observed platforms + fixture.
    inferred: bool
    same_island: bool
    note: str


def platform_walk(inp: WalkInput | Mapping[str, Any]) -> WalkEstimate:
    """Walk estimate between leg 1's arrival platform and leg 2's departure platform.

    - same island (both observed)          -> 180 s flat, sigma 0
    - both observed, different platforms   -> chg*60*(1 + 0.5*fog) + round(25*fog)*60
    - tentative platform(s), station known -> station ``chg`` default (no widening), inferred
    - any unknown platform                 -> (chg or fallback) + 3 min, sigma_walk x 1.5
    - station unknown                      -> fallback chg 12 min (+3 if platform unknown)
    """
    data = inp if isinstance(inp, WalkInput) else WalkInput.model_validate(inp)
    fog = clamp01(data.fog_risk) if is_finite_num(data.fog_risk) else 0.0
    fog_buffer_min = fog_buffer_minutes(fog)
    r1 = resolve_platform(data.leg1_platform)
    r2 = resolve_platform(data.leg2_platform)
    station = data.station

    if (
        r1.kind == "observed"
        and r2.kind == "observed"
        and r1.platform is not None
        and r2.platform is not None
        and is_same_island(r1.platform, r2.platform, station)
    ):
        return WalkEstimate(
            walk_sec=SAME_ISLAND_MIN * 60,
            sigma_walk_sec=0,
            kind="same_island",
            change_minutes=SAME_ISLAND_MIN,
            fog_buffer_min=0,
            inferred=False,
            same_island=True,
            note="same platform/island: 3 min flat, fog buffer not applied",
        )

    station_chg = station.chg if station is not None else None
    has_station = is_finite_num(station_chg) and station_chg > 0
    median = station_chg if has_station else UNKNOWN_STATION_CHG_MIN
    p90 = p90_change_minutes(station, median) if has_station else median + P90_MARGIN_MIN
    base_sigma_walk = max(0.0, ((p90 - median) / P90_TO_SIGMA_DIVISOR) * 60)
    any_unknown = r1.kind == "unknown" or r2.kind == "unknown"
    change_minutes = median + (UNKNOWN_PLATFORM_WIDEN_MIN if any_unknown else 0)
    walk_sec = change_minutes * 60 * (1 + 0.5 * fog) + fog_buffer_min * 60
    sigma_walk_sec = base_sigma_walk * (
        UNKNOWN_PLATFORM_SIGMA_MULTIPLIER if any_unknown else 1
    )

    if any_unknown:
        kind: WalkKind = "unknown_widened"
        note = "platform unknown/tentative: station default +3 min, sigma_walk x1.5 (inferred)"
    elif not has_station:
        kind = "station_fallback"
        note = "station not in fixture: fallback change 12 min (guessed)"
    elif r1.kind == "tentative" or r2.kind == "tentative":
        kind = "tentative_default"
        note = "tentative (*) platform: station default chg used, number not cached (inferred)"
    else:
        kind = "change_known"
        note = "observed platforms: station chg with fog stretch"

    return WalkEstimate(
        walk_sec=walk_sec,
        sigma_walk_sec=sigma_walk_sec,
        kind=kind,
        change_minutes=change_minutes,
        fog_buffer_min=fog_buffer_min,
        inferred=kind != "change_known",
        same_island=False,
        note=note,
    )


__all__ = [
    "HIGH_PLATFORM_COUNT",
    "HIGH_PLATFORM_MULTIPLIER",
    "P90_MARGIN_MIN",
    "P90_TO_SIGMA_DIVISOR",
    "PLATFORM_CHANGE_MAX",
    "PLATFORM_CHANGE_MIN",
    "SAME_ISLAND_MIN",
    "UNKNOWN_FOOTBRIDGES",
    "UNKNOWN_PLATFORM_SIGMA_MULTIPLIER",
    "UNKNOWN_PLATFORM_WIDEN_MIN",
    "UNKNOWN_STATION_CHG_MIN",
    "ResolvedPlatform",
    "WalkEstimate",
    "WalkKind",
    "expected_buffer_min",
    "is_same_island",
    "p90_change_minutes",
    "p_platform_change",
    "platform_change_minutes",
    "platform_walk",
    "resolve_platform",
    "vertical_penalty_min",
]
