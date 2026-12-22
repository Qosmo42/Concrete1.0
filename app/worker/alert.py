"""Alert worker Lambda entry: ``app.worker.alert.handler``.

Event: ``{tripId, decision?|state?, prevState?, force?, now?}``.

- Loads the trip, its memory and the latest decision (unless supplied).
- Applies the shared send policy from ``app.alerts`` (transition-only, cooldown,
  escalation bypass, MISSED once, quiet hours); ``force: true`` bypasses it.
  ``prevState`` overrides the previous state from memory when supplied (for
  example when replaying an event); without it memory's ``state`` is the
  previous state and memory's ``lastAlertState`` blocks duplicates.
- Builds the alert with ``app.alerts.build_alert`` and publishes via boto3 SNS
  when ``SNS_TOPIC_ARN`` is set (log-only otherwise).
- Persists ``lastAlertAt`` / ``lastAlertState`` via ``put_memory_if_seq`` after
  a successful publish (so an SNS failure can be retried without having marked
  the alert as delivered).

Returns ``{ok, sent, reason}``. Duplicate deliveries never raise; they return
``{ok: True, sent: False, reason: "no_transition" | "already_alerted" | ...}``.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Mapping
from typing import Any

from app import alerts
from app.engine import Decision, EvaluateMemory, is_finite_num
from app.store import Store, get_store
from app.trips import memory_to_dict

logger = logging.getLogger("fogmode.worker.alert")

_ALERTABLE_OVERRIDE_STATES = ("SAFE", "WATCH", "AT_RISK", "MISSED", "UNKNOWN")


def _norm_seq(value: Any) -> int | float | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)) and is_finite_num(value):
        return int(value) if float(value).is_integer() else value
    return None


def _persist_alert_markers(
    store: Store,
    trip_id: str,
    state: str,
    now: float,
    base_memory: EvaluateMemory,
) -> None:
    """Record lastAlertAt/lastAlertState on the MEM item (conditional, one retry)."""
    memory = base_memory
    for _ in range(2):
        updated = memory.model_copy(
            update={"last_alert_at": now, "last_alert_state": state}
        )
        ok = store.put_memory_if_seq(
            trip_id, memory_to_dict(updated), expected_prev_seq=_norm_seq(memory.evidence_seq)
        )
        if ok:
            return
        raw = store.get_memory(trip_id)
        if not isinstance(raw, Mapping):
            return
        memory = EvaluateMemory.model_validate(raw)


def _coerce_decision(raw: Any) -> Decision | None:
    if isinstance(raw, Decision):
        return raw
    if isinstance(raw, Mapping):
        try:
            return Decision.model_validate(raw)
        except Exception:  # noqa: BLE001 - malformed event payload -> no decision
            return None
    return None


def handler(event: Any, context: Any = None) -> dict[str, Any]:
    ev: Mapping[str, Any] = event if isinstance(event, Mapping) else {}
    trip_id_raw = ev.get("tripId") or ev.get("trip_id")
    if not isinstance(trip_id_raw, str) or not trip_id_raw.strip():
        return {"ok": False, "sent": False, "reason": "missing_trip_id"}
    trip_id = trip_id_raw.strip()

    now_raw = ev.get("now")
    now = float(now_raw) if is_finite_num(now_raw) else time.time()

    store = get_store()
    trip = store.get_trip(trip_id)
    if trip is None:
        return {"ok": False, "sent": False, "reason": "trip_not_found"}

    raw_mem = store.get_memory(trip_id)
    memory = (
        EvaluateMemory.model_validate(raw_mem) if isinstance(raw_mem, Mapping) else EvaluateMemory()
    )

    decision = _coerce_decision(ev.get("decision"))
    if decision is None:
        decision = _coerce_decision(store.get_latest_decision(trip_id))
    state_override = ev.get("state")
    if decision is not None and isinstance(state_override, str):
        candidate = state_override.strip().upper()
        if candidate in _ALERTABLE_OVERRIDE_STATES and candidate != decision.state:
            decision = decision.model_copy(update={"state": candidate})
    if decision is None:
        return {"ok": False, "sent": False, "reason": "no_decision"}

    has_prev = "prevState" in ev or "prev_state" in ev
    prev_state = ev.get("prevState", ev.get("prev_state")) if has_prev else None
    policy_memory = memory
    if prev_state is not None:
        policy_memory = memory.model_copy(update={"state": prev_state})

    force = bool(ev.get("force"))
    if force:
        reason = "forced"
    else:
        reason = alerts.alert_reason(policy_memory, decision, now)
        if reason != "eligible":
            return {"ok": True, "sent": False, "reason": reason}

    try:
        message = alerts.build_alert(trip, decision, now)
    except Exception as exc:  # noqa: BLE001 - malformed stored decision
        logger.error("alert build failed: trip=%s error=%s", trip_id, type(exc).__name__)
        return {"ok": False, "sent": False, "reason": "build_failed"}

    result = alerts.publish_alert(message)
    if result["reason"] == "sns_error":
        return {"ok": False, "sent": False, "reason": "sns_error"}
    sent = bool(result["sent"])
    _persist_alert_markers(store, trip_id, decision.state, now, memory)
    logger.info(
        "alert handled: trip=%s state=%s sent=%s reason=%s",
        trip_id,
        decision.state,
        sent,
        "sent" if sent else "log_only",
    )
    return {"ok": True, "sent": sent, "reason": "sent" if sent else "log_only"}


__all__ = ["handler"]
