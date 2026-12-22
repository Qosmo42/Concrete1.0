"""Risk arithmetic and the state machine (SAFE / WATCH / AT_RISK / MISSED / UNKNOWN).

``slack    = depEst - arrEst - walk``            (walk excludes the 120 s boarding buffer)
``sigma    = max(60, hypot(sigmaArrEff, sigmaWalk, sigmaDep))``
``sigmaArrEff = stale ? sigmaStale : sigmaArr``, ``sigmaStale = min(360, hypot(60, 0.5*staleness))``
``pMake    = Phi(slack / sigma)``
``pLow     = Phi(slack / sigma - 1.28)``

Corrected canonical hysteresis (all bands in pLow; pMake equivalents in brackets):
- prev SAFE / fresh start: AT_RISK if pLow < 0.40 [pMake < 0.848]; else WATCH if
  pLow < 0.50 [pMake < 0.900]; else SAFE. Direct SAFE -> AT_RISK is allowed.
- prev WATCH: AT_RISK if pLow < 0.40; SAFE if pLow > 0.60 [pMake > 0.937]; else WATCH.
- prev AT_RISK: WATCH if pLow > 0.50 [pMake > 0.900]; else AT_RISK.
The 0.10 pLow gaps on both boundaries make flapping impossible: inside
pLow in (0.40, 0.50) a previous AT_RISK stays AT_RISK and a previous WATCH stays WATCH.
"""

from __future__ import annotations

import math

from .stats import is_finite_num, normal_cdf
from .types import ActiveState, DecisionState

AT_RISK_ENTER_PLOW = 0.40
AT_RISK_EXIT_PLOW = 0.50
WATCH_ENTER_PLOW = 0.50
WATCH_EXIT_PLOW = 0.60
LAST_SERVICE_THRESHOLD = 0.55
P_LOW_Z_OFFSET = 1.28

SIGMA_FLOOR_SEC = 60
SIGMA_STALE_BASE_SEC = 60
SIGMA_STALE_RATE = 0.5
SIGMA_STALE_CAP_SEC = 360
#: Default freshness limit: feed age (seconds) above which the snapshot is stale. 600 s = 10 min.
DEFAULT_STALE_AFTER_SEC = 600

DEFAULT_SIGMA_ARR_OBSERVED_SEC = 90
DEFAULT_SIGMA_ARR_SCHEDULED_SEC = 240
DEFAULT_SIGMA_DEP_OBSERVED_SEC = 60
DEFAULT_SIGMA_DEP_SCHEDULED_SEC = 180

CADENCE_SAFE_SEC = 300
CADENCE_WATCH_SEC = 120
CADENCE_AT_RISK_SEC = 60
CADENCE_UNKNOWN_SEC = 300
CADENCE_MISSED_SEC = 900
STALE_BACKOFF_BASE_SEC = 120
STALE_BACKOFF_CAP_SEC = 600


def slack_seconds(arr_est: float, dep_est: float, walk_sec: float) -> float:
    """slack = depEst - arrEst - walk, in seconds. No boarding buffer here (next-service only)."""
    return dep_est - arr_est - walk_sec


def sigma_stale_sec(staleness_sec: float) -> float:
    """sigma_stale = min(360, hypot(60, 0.5 * stalenessSec))."""
    s = staleness_sec if is_finite_num(staleness_sec) and staleness_sec > 0 else 0
    return min(SIGMA_STALE_CAP_SEC, math.hypot(SIGMA_STALE_BASE_SEC, SIGMA_STALE_RATE * s))


def sigma_arr_effective_sec(
    base_arr_sigma_sec: float,
    staleness_sec: float,
    stale_after_sec: float = DEFAULT_STALE_AFTER_SEC,
) -> float:
    """Effective arrival sigma: staleness replaces the base sigma once the feed is stale."""
    base = abs(base_arr_sigma_sec) if is_finite_num(base_arr_sigma_sec) else 0
    return sigma_stale_sec(staleness_sec) if is_stale(staleness_sec, stale_after_sec) else base


def combine_sigma(arr_sec: float, walk_sec: float, dep_sec: float) -> float:
    """sigma = max(60, hypot(sigmaArrEff, sigmaWalk, sigmaDep))."""
    a = abs(arr_sec) if is_finite_num(arr_sec) else 0
    w = abs(walk_sec) if is_finite_num(walk_sec) else 0
    d = abs(dep_sec) if is_finite_num(dep_sec) else 0
    return max(SIGMA_FLOOR_SEC, math.hypot(a, w, d))


class Probabilities:
    """z, pMake and pLow for a (slack, sigma) pair."""

    __slots__ = ("p_low", "p_make", "z")

    def __init__(self, z: float, p_make: float, p_low: float) -> None:
        self.z = z
        self.p_make = p_make
        self.p_low = p_low

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"Probabilities(z={self.z!r}, p_make={self.p_make!r}, p_low={self.p_low!r})"


def probabilities(slack_sec: float, sigma_sec: float) -> Probabilities:
    """Compute ``z = slack/sigma``, ``pMake = Phi(z)`` and ``pLow = Phi(z - 1.28)``."""
    sigma = max(SIGMA_FLOOR_SEC, abs(sigma_sec) if is_finite_num(sigma_sec) else SIGMA_FLOOR_SEC)
    slack = slack_sec if is_finite_num(slack_sec) else 0
    z = slack / sigma
    return Probabilities(z=z, p_make=normal_cdf(z), p_low=normal_cdf(z - P_LOW_Z_OFFSET))


def hysteresis(
    prev: DecisionState | None,
    p_make: float,
    p_low: float,
) -> ActiveState:
    """One step of the corrected hysteresis state machine (no staleness / last-service rules).

    MISSED is handled by the caller (``is_missed``). prev MISSED/UNKNOWN/None is
    treated as a fresh start (SAFE rules).
    """
    if prev == "AT_RISK":
        if p_low > AT_RISK_EXIT_PLOW:
            return "WATCH"
        return "AT_RISK"
    if prev == "WATCH":
        if p_low < AT_RISK_ENTER_PLOW:
            return "AT_RISK"
        if p_low > WATCH_EXIT_PLOW:
            return "SAFE"
        return "WATCH"
    # SAFE or fresh start (None / MISSED / UNKNOWN).
    if p_low < AT_RISK_ENTER_PLOW:
        return "AT_RISK"
    if p_low < WATCH_ENTER_PLOW:
        return "WATCH"
    return "SAFE"


def apply_stale_cap(
    raw: ActiveState,
    prev: DecisionState | None,
    stale: bool,
    planned_infeasible: bool,
) -> ActiveState:
    """Stale cap (canonical):
    - prev AT_RISK  -> stays AT_RISK (stale evidence never clears AT_RISK)
    - otherwise raw AT_RISK is capped to WATCH; raw SAFE/WATCH unchanged
    - a timetable-infeasible plan is exempt (may still raise AT_RISK/MISSED while stale)
    """
    if not stale or planned_infeasible:
        return raw
    if prev == "AT_RISK":
        return "AT_RISK"
    if raw == "AT_RISK":
        return "WATCH"
    return raw


def escalate_for_last_service(
    state: ActiveState,
    p_make: float,
    catchable_exists: bool,
    threshold: float = LAST_SERVICE_THRESHOLD,
) -> ActiveState:
    """If no later service can be caught and pMake < threshold, SAFE/WATCH escalate to AT_RISK."""
    if not catchable_exists and p_make < threshold and state != "AT_RISK":
        return "AT_RISK"
    return state


def is_missed(now: float, dep_est: float, arr_est: float) -> bool:
    """MISSED iff now >= depEst && arrEst > depEst."""
    return now >= dep_est and arr_est > dep_est


def is_stale(staleness_sec: float, limit_sec: float = DEFAULT_STALE_AFTER_SEC) -> bool:
    """Stale iff feed age is strictly greater than the freshness limit (default 600 s)."""
    return staleness_sec > limit_sec


def is_planned_infeasible(
    sched_arr1: float | None,
    sched_dep2: float | None,
    now: float,
) -> bool:
    """Timetable-infeasible plan, independent of the feed.

    The scheduled connection cannot work (``schedDep2 <= schedArr1``) or the
    connecting train's scheduled departure has already passed. Used only for
    the stale-cap exemption.
    """
    if is_finite_num(sched_dep2) and is_finite_num(now) and now >= sched_dep2:
        return True
    return bool(
        is_finite_num(sched_arr1) and is_finite_num(sched_dep2) and sched_dep2 <= sched_arr1
    )


def next_check_delay_sec(state: DecisionState, stale: bool, stale_streak: float = 1) -> int:
    """Poll cadence in seconds. Stale feeds back off 2 -> 4 -> 8 -> 10 min.

    ``stale_streak`` is the 1-based count of consecutive stale evaluations.
    Non-stale states use SAFE 5m / WATCH 2m / AT_RISK 1m / UNKNOWN 5m / MISSED 15m.
    """
    if state == "UNKNOWN":
        return CADENCE_UNKNOWN_SEC
    if state == "MISSED":
        return CADENCE_MISSED_SEC
    if stale:
        streak = max(1, math.floor(stale_streak)) if is_finite_num(stale_streak) else 1
        return int(min(STALE_BACKOFF_CAP_SEC, STALE_BACKOFF_BASE_SEC * 2 ** min(streak - 1, 3)))
    if state == "AT_RISK":
        return CADENCE_AT_RISK_SEC
    if state == "WATCH":
        return CADENCE_WATCH_SEC
    return CADENCE_SAFE_SEC


__all__ = [
    "AT_RISK_ENTER_PLOW",
    "AT_RISK_EXIT_PLOW",
    "CADENCE_AT_RISK_SEC",
    "CADENCE_MISSED_SEC",
    "CADENCE_SAFE_SEC",
    "CADENCE_UNKNOWN_SEC",
    "CADENCE_WATCH_SEC",
    "DEFAULT_SIGMA_ARR_OBSERVED_SEC",
    "DEFAULT_SIGMA_ARR_SCHEDULED_SEC",
    "DEFAULT_SIGMA_DEP_OBSERVED_SEC",
    "DEFAULT_SIGMA_DEP_SCHEDULED_SEC",
    "DEFAULT_STALE_AFTER_SEC",
    "LAST_SERVICE_THRESHOLD",
    "P_LOW_Z_OFFSET",
    "SIGMA_FLOOR_SEC",
    "SIGMA_STALE_BASE_SEC",
    "SIGMA_STALE_CAP_SEC",
    "SIGMA_STALE_RATE",
    "STALE_BACKOFF_BASE_SEC",
    "STALE_BACKOFF_CAP_SEC",
    "WATCH_ENTER_PLOW",
    "WATCH_EXIT_PLOW",
    "Probabilities",
    "apply_stale_cap",
    "combine_sigma",
    "escalate_for_last_service",
    "hysteresis",
    "is_missed",
    "is_planned_infeasible",
    "is_stale",
    "next_check_delay_sec",
    "probabilities",
    "sigma_arr_effective_sec",
    "sigma_stale_sec",
    "slack_seconds",
]
