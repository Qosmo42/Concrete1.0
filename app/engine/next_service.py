"""Next-service ranking. Catchability threshold 0.55; up to 3 candidates listed (catchable first).

Only here does the 120 s boarding buffer apply: a candidate must depart at or
after ``arrEst + walk + 120 s``. Slack itself never includes the boarding
buffer. Cancelled candidates and already-departed candidates are skipped;
the connecting train itself is excluded.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from .risk import DEFAULT_SIGMA_DEP_SCHEDULED_SEC, SIGMA_FLOOR_SEC
from .stats import clamp01, is_finite_num, normal_cdf, round1
from .types import (
    Alternative,
    NextCandidate,
    NextServiceInfo,
    NextServiceOptions,
    NextServiceStatus,
)

NEXT_SERVICE_CATCH_THRESHOLD = 0.55
BOARDING_BUFFER_SEC = 120
NEXT_SERVICE_LIMIT = 3


@dataclass(frozen=True, slots=True)
class NextServiceResult:
    """Ranked candidates.

    ``listed`` holds up to ``limit`` candidates (catchable first, then
    cannot-make-it, each by departure). ``earliest_catchable`` is the earliest
    catchable candidate by departure, or None.
    """

    listed: list[Alternative]
    earliest_catchable: Alternative | None
    catchable_count: int
    eligible_count: int


def _coerce_candidate(candidate: Any) -> NextCandidate | None:
    if candidate is None:
        return None
    if isinstance(candidate, NextCandidate):
        return candidate
    if isinstance(candidate, Mapping):
        train_no = candidate.get("trainNo", candidate.get("train_no"))
        if not isinstance(train_no, str):
            return None
        return NextCandidate.model_validate(candidate)
    return None


def platform_fields(candidate: NextCandidate) -> dict[str, Any]:
    """Platform fields passed through only when the feed supplied a number.

    Unknown omits both keys. A tentative number is included with
    ``platform_tentative=True`` so the UI can show ``PF 9*``.
    """
    platform = candidate.platform
    if is_finite_num(platform) and platform > 0:
        value: int | float = platform
        if isinstance(value, float) and value.is_integer():
            value = int(value)
        if candidate.platform_tentative is True:
            return {"platform": value, "platform_tentative": True}
        return {"platform": value}
    return {}


def candidate_departure(candidate: NextCandidate, now: float) -> float | None:
    """Expected departure of a candidate, or None when it cannot be computed."""
    raw: float | None = None
    if is_finite_num(candidate.exp_dep):
        raw = candidate.exp_dep
    elif is_finite_num(candidate.sched_dep):
        raw = candidate.sched_dep + (
            candidate.delay_min if is_finite_num(candidate.delay_min) else 0
        ) * 60
    if raw is None:
        return None
    return max(now, raw)


def rank_next_services(
    candidates: list[NextCandidate | Mapping[str, Any] | None] | None,
    opts: NextServiceOptions | Mapping[str, Any],
) -> NextServiceResult:
    """Rank next-service candidates for the change station."""
    options = opts if isinstance(opts, NextServiceOptions) else NextServiceOptions.model_validate(opts)
    raw_list = candidates if isinstance(candidates, list) else []
    threshold = (
        options.threshold
        if is_finite_num(options.threshold)
        else NEXT_SERVICE_CATCH_THRESHOLD
    )
    limit = (
        max(0, math.floor(options.limit))
        if is_finite_num(options.limit)
        else NEXT_SERVICE_LIMIT
    )
    exclude = options.exclude_train_no if options.exclude_train_no is not None else None

    eligible: list[Alternative] = []

    for raw_candidate in raw_list:
        candidate = _coerce_candidate(raw_candidate)
        if candidate is None:
            continue
        if candidate.cancelled is True:
            continue
        if exclude is not None and candidate.train_no == exclude:
            continue
        if is_finite_num(candidate.exp_dep):
            if candidate.exp_dep <= options.now:
                continue
        elif is_finite_num(candidate.sched_dep):
            raw_dep = candidate.sched_dep + (
                candidate.delay_min if is_finite_num(candidate.delay_min) else 0
            ) * 60
            if raw_dep <= options.now:
                continue
        dep = candidate_departure(candidate, options.now)
        if dep is None:
            continue
        # Boarding buffer is only applied here: the candidate must be reachable on foot with 2 min to board.
        if dep < options.arr_est + options.walk_sec + BOARDING_BUFFER_SEC:
            continue

        sigma_dep = (
            abs(candidate.sigma_dep_sec)
            if is_finite_num(candidate.sigma_dep_sec)
            else DEFAULT_SIGMA_DEP_SCHEDULED_SEC
        )
        sigma = max(
            SIGMA_FLOOR_SEC,
            math.hypot(
                abs(options.sigma_arr_sec) if is_finite_num(options.sigma_arr_sec) else 0,
                abs(options.sigma_walk_sec) if is_finite_num(options.sigma_walk_sec) else 0,
                sigma_dep,
            ),
        )
        slack = dep - options.arr_est - options.walk_sec
        p_make = clamp01(normal_cdf(slack / sigma))
        catchable = p_make >= threshold
        status: NextServiceStatus = "catchable" if catchable else "cant_make_it"
        eligible.append(
            Alternative(
                train_no=candidate.train_no,
                dep=dep,
                p_make=p_make,
                status=status,
                buffer_min=round1(slack / 60),
                **platform_fields(candidate),
            )
        )

    eligible.sort(key=lambda item: (item.dep, item.train_no))
    catchable_list = [item for item in eligible if item.status == "catchable"]
    other_list = [item for item in eligible if item.status != "catchable"]
    listed = [*catchable_list, *other_list][:limit]

    return NextServiceResult(
        listed=listed,
        earliest_catchable=catchable_list[0] if catchable_list else None,
        catchable_count=len(catchable_list),
        eligible_count=len(eligible),
    )


def to_next_service_info(alternative: Alternative | None) -> NextServiceInfo | None:
    """Canonical ``nextService`` summary (no ``status`` field) from the earliest catchable."""
    if alternative is None:
        return None
    return NextServiceInfo(
        train_no=alternative.train_no,
        dep=alternative.dep,
        p_make=alternative.p_make,
        buffer_min=alternative.buffer_min,
        platform=alternative.platform,
        platform_tentative=alternative.platform_tentative,
    )


__all__ = [
    "BOARDING_BUFFER_SEC",
    "NEXT_SERVICE_CATCH_THRESHOLD",
    "NEXT_SERVICE_LIMIT",
    "NextServiceResult",
    "candidate_departure",
    "platform_fields",
    "rank_next_services",
    "to_next_service_info",
]
