"""Alert wording + send policy (docs/COPY-DECK.md section 2, docs/EDGE-CASES.md A-group).

Pure functions:

- ``build_alert(trip, decision, now) -> {subject, body}`` — SNS email text. Every
  number in the subject/body is derived from the decision (times, slack, pMake,
  pLow, walk minutes, data age, alternatives, reach-by = depEst - 120 s) or from
  the trip (train numbers, station code, platforms, manage link). Wording never
  says "you will miss": the state is "at risk", "tight, but doable" or "has
  likely left".
- ``alert_reason(prev_memory, decision, now) -> str`` / ``should_alert(...) -> bool``
  — transition-only policy:
  * send only when the state changes to WATCH / AT_RISK / MISSED (never SAFE or
    UNKNOWN — EDGE-CASES A6/A7/A8; an all-clear is visible once as the SAFE
    decision in the timeline, and no SAFE email is sent);
  * never re-send the same state (``lastAlertState`` guards duplicate delivery;
    MISSED is sent once — A1/A5);
  * 10-minute cooldown per trip, bypassed by escalation where severity rank is
    MISSED (3) > AT_RISK (2) > WATCH (1) > SAFE/UNKNOWN (0) — A2;
  * optional quiet-hours window ``QUIET_HOURS_IST`` holds SAFE -> WATCH while
    AT_RISK / MISSED bypass it — A4. The window is disabled unless the env var
    is set because no quiet window is defined in the docs.

Transport: ``publish_alert(alert, topic_arn=None, sns_client=None)`` publishes
via boto3 SNS when ``SNS_TOPIC_ARN`` is set, otherwise logs the subject only
(log-only mode) and never logs the body (it can contain the capability token).
"""

from __future__ import annotations

import logging
from collections.abc import Mapping
from typing import Any

from app import config
from app.engine import (
    Decision,
    EvaluateMemory,
    clamp01,
    extract_numbers,
    format_ist_clock,
    is_finite_num,
    ist_parts,
    reach_by_time,
    round_half_up,
)

logger = logging.getLogger("fogmode.alerts")

ALERT_STATES: tuple[str, ...] = ("WATCH", "AT_RISK", "MISSED")
COOLDOWN_SEC = 600
SEVERITY_RANK: dict[str, int] = {
    "SAFE": 0,
    "UNKNOWN": 0,
    "WATCH": 1,
    "AT_RISK": 2,
    "MISSED": 3,
}
_STATE_PHRASE = {
    "AT_RISK": "connection at risk",
    "WATCH": "connection is tight",
    "MISSED": "connection likely missed",
}


def _coerce_decision(decision: Decision | Mapping[str, Any]) -> Decision:
    if isinstance(decision, Decision):
        return decision
    return Decision.model_validate(decision)


def _coerce_memory(prev_memory: EvaluateMemory | Mapping[str, Any] | None) -> EvaluateMemory:
    if prev_memory is None:
        return EvaluateMemory()
    if isinstance(prev_memory, EvaluateMemory):
        return prev_memory
    if isinstance(prev_memory, Mapping):
        return EvaluateMemory.model_validate(prev_memory)
    return EvaluateMemory()


def _pct(value: float) -> int:
    return int(round_half_up(clamp01(float(value)) * 100))


def _age_minutes(stale_sec: float) -> int:
    return int(round_half_up(max(0.0, float(stale_sec)) / 60))


def _walk_minutes(walk_sec: float) -> int:
    return int(round_half_up(max(0.0, float(walk_sec)) / 60))


def _signed_minutes(seconds: float) -> int:
    return int(round_half_up(float(seconds) / 60))


def _platform_text(platform: Any) -> str:
    if isinstance(platform, float) and platform.is_integer():
        return str(int(platform))
    return str(platform)


def _platform_value(value: Any) -> str | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)) and is_finite_num(value) and value > 0:
        return _platform_text(value)
    if isinstance(value, str) and value.strip():
        return value.strip()
    return None


def _leg(trip: Mapping[str, Any], index: int) -> dict[str, Any]:
    legs = trip.get("legs") if isinstance(trip, Mapping) else None
    if isinstance(legs, list) and len(legs) > index and isinstance(legs[index], Mapping):
        return dict(legs[index])
    return {}


def _platforms(trip: Mapping[str, Any]) -> tuple[tuple[str | None, bool], tuple[str | None, bool]]:
    """(leg-1 platform, leg-2/change platform) with tentative flags from the trip meta."""
    leg1 = _leg(trip, 0)
    leg2 = _leg(trip, 1)
    pf1 = _platform_value(leg1.get("platform"))
    t1 = bool(leg1.get("platformTentative"))
    pf2 = _platform_value(trip.get("changePlatform"))
    t2 = bool(trip.get("changePlatformTentative"))
    if pf2 is None:
        pf2 = _platform_value(leg2.get("platform"))
        t2 = bool(leg2.get("platformTentative"))
    return (pf1, t1), (pf2, t2)


def allowed_alert_number_tokens(
    trip: Mapping[str, Any],
    decision: Decision | Mapping[str, Any],
) -> set[str]:
    """Every numeric token the alert subject/body may contain (decision + trip facts)."""
    dec = _coerce_decision(decision)
    trip_map = trip if isinstance(trip, Mapping) else {}
    leg1 = _leg(trip_map, 0)
    leg2 = _leg(trip_map, 1)
    tokens: set[str] = {"1", "2", "90"}  # "Leg-1", "leg 2", "90% worst case"

    def add(value: Any) -> None:
        tokens.update(extract_numbers(_platform_text(value)))

    parts = dec.parts
    add(format_ist_clock(parts.arr_est))
    add(format_ist_clock(parts.dep_est))
    add(format_ist_clock(reach_by_time(parts.dep_est)))
    add(_pct(dec.p_make))
    add(_pct(dec.p_low))
    add(abs(_signed_minutes(dec.slack_sec)))
    add(_walk_minutes(parts.walk))
    add(_age_minutes(parts.stale_sec))
    add(leg1.get("trainNo") or "")
    add(leg2.get("trainNo") or "")
    (pf1, _t1), (pf2, _t2) = _platforms(trip_map)
    if pf1 is not None:
        add(pf1)
    if pf2 is not None:
        add(pf2)
    for alt in dec.alternatives:
        add(alt.train_no)
        add(format_ist_clock(alt.dep))
        if alt.platform is not None:
            add(_platform_text(alt.platform))
    if dec.next_service is not None:
        service = dec.next_service
        add(service.train_no)
        add(format_ist_clock(service.dep))
        if service.platform is not None:
            add(_platform_text(service.platform))
    for key in ("tripId", "id", "token"):
        value = trip_map.get(key)
        if isinstance(value, (str, int, float)):
            add(value)
    return tokens


def build_alert(
    trip: Mapping[str, Any],
    decision: Decision | Mapping[str, Any],
    now: float = 0.0,
) -> dict[str, str]:
    """Build the SNS email ``{subject, body}`` for a decision (COPY-DECK templates)."""
    dec = _coerce_decision(decision)
    trip_map = trip if isinstance(trip, Mapping) else {}
    leg1 = _leg(trip_map, 0)
    leg2 = _leg(trip_map, 1)
    parts = dec.parts

    station = str(trip_map.get("changeStation") or leg1.get("to") or "station")
    leg1_no = str(leg1.get("trainNo") or "first train")
    leg2_no = str(leg2.get("trainNo") or "connecting train")
    age_min = _age_minutes(parts.stale_sec)
    phrase = _STATE_PHRASE.get(dec.state, "connection update")
    subject = f"Fog Mode: {phrase} · {station} · Leg-1 data {age_min} min old"
    if len(subject) > 100:
        subject = subject[:100]

    arr_clock = format_ist_clock(parts.arr_est)
    dep_clock = format_ist_clock(parts.dep_est)
    walk_min = _walk_minutes(parts.walk)
    (pf1, t1), (pf2, t2) = _platforms(trip_map)

    delay_sec: float | None = None
    sched_arr = leg1.get("schedArr")
    if is_finite_num(sched_arr):
        delay_sec = parts.arr_est - float(sched_arr)
    first_line = (
        f"Your first train {leg1_no} is running late."
        if delay_sec is not None and delay_sec > 30
        else f"Your first train {leg1_no} is due on time."
    )
    change_bits = f"platform change ~{walk_min} min"
    if pf1 is not None and pf2 is not None:
        change_bits += f" ({pf1}{'*' if t1 else ''} → {pf2}{'*' if t2 else ''})"
    elif pf2 is not None:
        suffix = " tentative" if t2 else ""
        change_bits += f" (to platform {pf2}{'*' if t2 else ''}{suffix})"
    else:
        change_bits += " (platform unknown)"
    line1 = (
        f"{first_line} Expected arrival {arr_clock}; next departure {dep_clock}; "
        f"{change_bits}."
    )

    slack_min = _signed_minutes(dec.slack_sec)
    if slack_min > 0:
        slack_text = f"+{slack_min} min"
    elif slack_min < 0:
        slack_text = f"{slack_min} min"
    else:
        slack_text = "0 min"
    p_make_pct = _pct(dec.p_make)
    p_low_pct = _pct(dec.p_low)
    if dec.state == "AT_RISK":
        tail = f"so the {leg2_no} connection is at risk, not confirmed missed."
    elif dec.state == "WATCH":
        tail = f"so the {leg2_no} connection is tight, but doable — watch this trip."
    elif dec.state == "MISSED":
        tail = f"so the {leg2_no} connection has likely left; take the next service if you can."
    else:
        tail = f"so the {leg2_no} connection is being tracked."
    line2 = (
        f"Slack {slack_text} (probability you make it {p_make_pct}%, "
        f"90% worst case {p_low_pct}%), {tail}"
    )

    entries: list[str] = []
    for alt in dec.alternatives:
        text = f"{alt.train_no} {format_ist_clock(alt.dep)}"
        if alt.platform is not None:
            text += f" (PF {_platform_text(alt.platform)}{'*' if alt.platform_tentative else ''})"
        entries.append(text)
    if not entries and dec.next_service is not None:
        service = dec.next_service
        text = f"{service.train_no} {format_ist_clock(service.dep)}"
        if service.platform is not None:
            text += (
                f" (PF {_platform_text(service.platform)}"
                f"{'*' if service.platform_tentative else ''})"
            )
        entries.append(text)
    line3 = f"Next services: {', '.join(entries)}." if entries else "No later service is listed."

    leg2_is_observed = str(leg2.get("type") or "").lower() == "observed" or bool(
        leg2.get("platformObserved")
    )
    line4 = f"Leg-1 data {age_min} min old; leg 2 is {'observed' if leg2_is_observed else 'timetable'}."

    reach_clock = format_ist_clock(reach_by_time(parts.dep_est))
    observed_pf = pf2 if (pf2 is not None and not t2) else None
    if dec.state == "MISSED":
        if observed_pf is not None:
            line5 = (
                f"{leg2_no} left at {dep_clock}; you'd have needed platform {observed_pf} "
                f"by {reach_clock} IST."
            )
        else:
            line5 = (
                f"{leg2_no} left at {dep_clock}; you'd have needed to be at the station "
                f"by {reach_clock} IST."
            )
    elif observed_pf is not None:
        line5 = f"If you're on platform {observed_pf} by {reach_clock} IST, you make it."
    else:
        line5 = f"If you're at the station by {reach_clock} IST, you make it."

    lines = [line1, line2, line3, line4, line5]
    base = config.public_web_url().rstrip("/")
    trip_id = trip_map.get("tripId") or trip_map.get("id")
    token = trip_map.get("token")
    if base and isinstance(trip_id, str) and trip_id and isinstance(token, str) and token:
        lines.append(f"Manage: {base}/t/{trip_id}?token={token}")
    return {"subject": subject, "body": "\n".join(lines)}


def _in_quiet_hours(now: float) -> bool:
    window = config.quiet_hours_ist()
    if window is None:
        return False
    start, end = window
    if start == end:
        return False
    parts = ist_parts(now)
    minutes = parts.hour * 60 + parts.minute
    if start < end:
        return start <= minutes < end
    return minutes >= start or minutes < end  # window wraps midnight


def alert_reason(
    prev_memory: EvaluateMemory | Mapping[str, Any] | None,
    decision: Decision | Mapping[str, Any],
    now: float,
) -> str:
    """Policy decision with a machine-readable reason (``eligible`` when allowed).

    ``prev_memory`` is the trip memory *before* the evaluation: ``state`` is the
    previous evaluated state, ``lastAlertState`` / ``lastAlertAt`` record the
    last delivered alert.
    """
    mem = _coerce_memory(prev_memory)
    dec = _coerce_decision(decision)
    state = dec.state
    if state not in ALERT_STATES:
        return "state_not_alertable"
    if mem.state == state:
        return "no_transition"
    if mem.last_alert_state == state:
        return "already_alerted"
    if state == "WATCH" and _in_quiet_hours(float(now)):
        return "quiet_hours"
    last_at = float(mem.last_alert_at) if is_finite_num(mem.last_alert_at) else None
    if last_at is not None:
        elapsed = float(now) - last_at
        last_state = mem.last_alert_state if mem.last_alert_state in SEVERITY_RANK else "SAFE"
        if elapsed < COOLDOWN_SEC and SEVERITY_RANK[state] <= SEVERITY_RANK[last_state]:
            return "cooldown"
    return "eligible"


def should_alert(
    prev_memory: EvaluateMemory | Mapping[str, Any] | None,
    decision: Decision | Mapping[str, Any],
    now: float,
) -> bool:
    """True when a state transition should send an alert (see module docstring)."""
    return alert_reason(prev_memory, decision, now) == "eligible"


def _default_sns_client() -> Any:
    # boto3 comes from the Lambda runtime (pruned from the local bundle); import
    # lazily so local runs never need AWS credentials unless SNS is configured.
    import boto3

    return boto3.client("sns", region_name=config.aws_region())


def publish_alert(
    alert: Mapping[str, str],
    *,
    topic_arn: str | None = None,
    sns_client: Any = None,
) -> dict[str, Any]:
    """Publish ``{subject, body}`` via SNS or log the subject only (log-only mode)."""
    subject = str(alert.get("subject") or "Fog Mode alert")[:100]
    body = str(alert.get("body") or "")
    arn = topic_arn if topic_arn is not None else config.sns_topic_arn()
    if not arn:
        logger.info("alert (log-only, SNS_TOPIC_ARN unset): %s", subject)
        return {"sent": False, "reason": "log_only"}
    try:
        client = sns_client or _default_sns_client()
        client.publish(TopicArn=arn, Subject=subject, Message=body)
        logger.info("alert published to SNS: %s", subject)
        return {"sent": True, "reason": "sent"}
    except Exception as exc:  # noqa: BLE001 - transport failure must not crash a sweep
        logger.warning("alert publish failed: %s", type(exc).__name__)
        return {"sent": False, "reason": "sns_error"}


__all__ = [
    "ALERT_STATES",
    "COOLDOWN_SEC",
    "SEVERITY_RANK",
    "alert_reason",
    "allowed_alert_number_tokens",
    "build_alert",
    "publish_alert",
    "should_alert",
]
