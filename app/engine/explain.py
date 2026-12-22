"""Code-decided wording. Every number in every sentence is interpolated from engine outputs.

Each record is an audit entry ``{ruleId, margin, sentence}``. The
number-check helpers extract every numeric token from the rendered sentences
and assert it is an engine output (probabilities as whole percents, durations
in minutes at 1 dp, IST clock components, train numbers, observed platform,
fog buffer ``round(25 * fogRisk)``).
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any

from .fog import FOG_BUFFER_MAX_MIN, FOG_EARLIER_SERVICE_THRESHOLD
from .next_service import BOARDING_BUFFER_SEC, NEXT_SERVICE_CATCH_THRESHOLD
from .risk import (
    AT_RISK_ENTER_PLOW,
    DEFAULT_STALE_AFTER_SEC,
    LAST_SERVICE_THRESHOLD,
    WATCH_ENTER_PLOW,
    WATCH_EXIT_PLOW,
)
from .stats import clamp01, is_finite_num, round1, round_half_up
from .time import format_ist_clock
from .types import Decision, ExplainContext, ExplainRecord, ExplainViolation

_NUMBER_RE = re.compile(r"\d+(?:\.\d+)?")


def _pct(p: float) -> str:
    return str(int(round_half_up(clamp01(p) * 100)))


def _mins1(sec: float) -> str:
    value = round_half_up((sec / 60) * 10) / 10
    if value == 0:
        value = 0.0
    return f"{value:.1f}"


def _age_minutes(sec: float) -> int:
    return int(round_half_up(max(0.0, sec) / 60))


def _fog_buf(fog: float) -> int:
    return int(round_half_up(FOG_BUFFER_MAX_MIN * clamp01(fog)))


def _platform_text(platform: float) -> str:
    if isinstance(platform, float) and platform.is_integer():
        return str(int(platform))
    return str(platform)


def reach_by_time(dep_est: float) -> float:
    """Reach-by clock time for the counterfactual: depEst - 120 s."""
    return dep_est - BOARDING_BUFFER_SEC


def _coerce_ctx(ctx: ExplainContext | Mapping[str, Any] | None) -> ExplainContext:
    if ctx is None:
        return ExplainContext()
    if isinstance(ctx, ExplainContext):
        return ctx
    return ExplainContext.model_validate(ctx)


def build_explain(
    decision: Decision,
    ctx: ExplainContext | Mapping[str, Any] | None = None,
) -> list[ExplainRecord]:
    """Build the audit-strip sentences for a decision."""
    context = _coerce_ctx(ctx)
    out: list[ExplainRecord] = []
    reason_ids = {reason.rule_id for reason in decision.reasons}
    p_make = decision.p_make
    p_low = decision.p_low
    slack_sec = decision.slack_sec
    sigma_sec = decision.sigma_sec
    parts = decision.parts
    state = decision.state
    next_service = decision.next_service
    stale_limit = (
        context.stale_limit_sec
        if is_finite_num(context.stale_limit_sec)
        else DEFAULT_STALE_AFTER_SEC
    )
    fog_earlier = (
        context.fog_earlier_threshold
        if is_finite_num(context.fog_earlier_threshold)
        else FOG_EARLIER_SERVICE_THRESHOLD
    )
    catch_threshold = (
        context.catch_threshold
        if is_finite_num(context.catch_threshold)
        else NEXT_SERVICE_CATCH_THRESHOLD
    )

    # 1. State sentence.
    if state == "SAFE":
        out.append(
            ExplainRecord(
                rule_id="STATE_SAFE",
                margin=p_low - WATCH_ENTER_PLOW,
                sentence=(
                    f"On track: {_pct(p_make)}% chance of making the connection "
                    f"(lower-bound {_pct(p_low)}%)."
                ),
            )
        )
    elif state == "WATCH":
        out.append(
            ExplainRecord(
                rule_id="STATE_WATCH",
                margin=WATCH_EXIT_PLOW - p_low,
                sentence=(
                    f"Tight, but doable: {_pct(p_make)}% chance of making it "
                    f"(lower-bound {_pct(p_low)}%)."
                ),
            )
        )
    elif state == "AT_RISK":
        out.append(
            ExplainRecord(
                rule_id="STATE_AT_RISK",
                margin=AT_RISK_ENTER_PLOW - p_low,
                sentence=(
                    f"Connection at risk: {_pct(p_make)}% chance of making it "
                    f"(lower-bound {_pct(p_low)}%)."
                ),
            )
        )
    elif state == "MISSED":
        missed_margin = (
            context.now - parts.dep_est
            if is_finite_num(context.now)
            else parts.arr_est - parts.dep_est
        )
        out.append(
            ExplainRecord(
                rule_id="STATE_MISSED",
                margin=missed_margin,
                sentence=(
                    f"This connection has left: expected arrival {format_ist_clock(parts.arr_est)}, "
                    f"departure {format_ist_clock(parts.dep_est)}."
                ),
            )
        )
    else:
        out.append(
            ExplainRecord(
                rule_id="STATE_UNKNOWN",
                margin=0.0,
                sentence="We don't know yet: data is missing or insufficient to compute a chance.",
            )
        )

    if state == "UNKNOWN":
        return out

    # 2. Slack arithmetic: every term is an engine output.
    out.append(
        ExplainRecord(
            rule_id="SLACK_ARITHMETIC",
            margin=slack_sec,
            sentence=(
                f"Slack = departure {format_ist_clock(parts.dep_est)} "
                f"− expected arrival {format_ist_clock(parts.arr_est)} "
                f"− platform change {_mins1(parts.walk)} min = {_mins1(slack_sec)} min; "
                f"uncertainty sigma {_mins1(sigma_sec)} min."
            ),
        )
    )

    # 3. Counterfactual close: reach the platform 120 s before departure.
    if state != "MISSED":
        reach_by = reach_by_time(parts.dep_est)
        platform = (
            _platform_text(context.platform)
            if is_finite_num(context.platform) and context.platform > 0
            else None
        )
        sentence = (
            f"If you're on platform {platform} by {format_ist_clock(reach_by)} IST, you make it."
            if platform is not None
            else f"If you're at the station by {format_ist_clock(reach_by)} IST, you make it."
        )
        out.append(
            ExplainRecord(
                rule_id="COUNTERFACTUAL",
                margin=slack_sec - BOARDING_BUFFER_SEC,
                sentence=sentence,
            )
        )

    # 4. Fog.
    if parts.fog > 0:
        out.append(
            ExplainRecord(
                rule_id="FOG_STRETCH",
                margin=parts.fog,
                sentence=(
                    f"Fog risk {_pct(parts.fog)}%: the platform change is stretched and "
                    f"{_fog_buf(parts.fog)} min is added to the walk."
                ),
            )
        )
    if parts.fog >= fog_earlier:
        out.append(
            ExplainRecord(
                rule_id="FOG_EARLIER_SERVICE",
                margin=parts.fog - fog_earlier,
                sentence=(
                    f"Fog risk {_pct(parts.fog)}% is high enough to suggest booking one earlier service."
                ),
            )
        )

    # 5. Staleness.
    if "STALE_CAP_WATCH" in reason_ids:
        out.append(
            ExplainRecord(
                rule_id="STALE_CAP_WATCH",
                margin=parts.stale_sec - stale_limit,
                sentence=(
                    f"Latest update is {_age_minutes(parts.stale_sec)} min old: "
                    "stale data caps the state at WATCH."
                ),
            )
        )
    if "STALE_HOLD_AT_RISK" in reason_ids:
        out.append(
            ExplainRecord(
                rule_id="STALE_HOLD_AT_RISK",
                margin=parts.stale_sec - stale_limit,
                sentence=(
                    f"Latest update is {_age_minutes(parts.stale_sec)} min old: "
                    "AT_RISK is held until fresh data arrives."
                ),
            )
        )

    # 6. Platform walk model.
    if "PLATFORM_SAME_ISLAND" in reason_ids:
        out.append(
            ExplainRecord(
                rule_id="PLATFORM_SAME_ISLAND",
                margin=parts.walk,
                sentence=f"Same platform or island: allow {_mins1(parts.walk)} min to change.",
            )
        )
    if "PLATFORM_TENTATIVE_DEFAULT" in reason_ids:
        out.append(
            ExplainRecord(
                rule_id="PLATFORM_TENTATIVE_DEFAULT",
                margin=parts.walk,
                sentence=(
                    f"Platform is tentative: the station default of {_mins1(parts.walk)} min "
                    "is used for the change."
                ),
            )
        )
    if "PLATFORM_UNKNOWN_WIDENED" in reason_ids:
        out.append(
            ExplainRecord(
                rule_id="PLATFORM_UNKNOWN_WIDENED",
                margin=parts.walk,
                sentence=(
                    f"Platform is not confirmed: the change estimate is widened to "
                    f"{_mins1(parts.walk)} min."
                ),
            )
        )
    if "PLATFORM_STATION_FALLBACK" in reason_ids:
        out.append(
            ExplainRecord(
                rule_id="PLATFORM_STATION_FALLBACK",
                margin=parts.walk,
                sentence=(
                    f"Station is not in the platform table: the fallback change of "
                    f"{_mins1(parts.walk)} min is used."
                ),
            )
        )

    # 7. Last-service consequence scaling.
    if "LAST_SERVICE_ESCALATION" in reason_ids:
        out.append(
            ExplainRecord(
                rule_id="LAST_SERVICE_ESCALATION",
                margin=LAST_SERVICE_THRESHOLD - p_make,
                sentence=(
                    f"No later service can be caught and the chance is {_pct(p_make)}%: "
                    "this is treated as at risk."
                ),
            )
        )

    # 8. Next catchable service.
    if next_service is not None:
        out.append(
            ExplainRecord(
                rule_id="NEXT_SERVICE",
                margin=next_service.p_make - catch_threshold,
                sentence=(
                    f"Next catchable service {next_service.train_no} departs "
                    f"{format_ist_clock(next_service.dep)} "
                    f"({_pct(next_service.p_make)}% chance, {_mins1(next_service.buffer_min * 60)} min buffer)."
                ),
            )
        )

    return out


def extract_numbers(text: str) -> list[str]:
    """Every numeric token in ``text`` (integers and decimals)."""
    return _NUMBER_RE.findall(text)


def allowed_number_tokens(
    decision: Decision,
    ctx: ExplainContext | Mapping[str, Any] | None = None,
) -> set[str]:
    """Every numeric token a sentence is allowed to contain, derived from engine outputs."""
    context = _coerce_ctx(ctx)
    tokens: set[str] = set()

    def add(text: str) -> None:
        tokens.update(extract_numbers(text))

    parts = decision.parts
    add(_pct(decision.p_make))
    add(_pct(decision.p_low))
    add(_mins1(decision.slack_sec))
    add(_mins1(decision.sigma_sec))
    add(_mins1(parts.walk))
    add(format_ist_clock(parts.arr_est))
    add(format_ist_clock(parts.dep_est))
    add(format_ist_clock(reach_by_time(parts.dep_est)))
    add(str(_age_minutes(parts.stale_sec)))
    add(_pct(parts.fog))
    add(str(_fog_buf(parts.fog)))
    add(str(round1(parts.fog)))
    if is_finite_num(context.platform) and context.platform > 0:
        add(str(context.platform))
    next_service = decision.next_service
    if next_service is not None:
        add(next_service.train_no)
        add(format_ist_clock(next_service.dep))
        add(_pct(next_service.p_make))
        add(_mins1(next_service.buffer_min * 60))
    return tokens


def check_explain_numbers(
    decision: Decision,
    explain: list[ExplainRecord] | None = None,
    ctx: ExplainContext | Mapping[str, Any] | None = None,
) -> list[ExplainViolation]:
    """Return every numeric token in explain sentences that is not an engine output."""
    allowed = allowed_number_tokens(decision, ctx)
    records = decision.explain if explain is None else explain
    violations: list[ExplainViolation] = []
    for record in records:
        for token in extract_numbers(record.sentence):
            if token not in allowed:
                violations.append(
                    ExplainViolation(
                        rule_id=record.rule_id,
                        token=token,
                        sentence=record.sentence,
                    )
                )
    return violations


__all__ = [
    "allowed_number_tokens",
    "build_explain",
    "check_explain_numbers",
    "extract_numbers",
    "reach_by_time",
]
