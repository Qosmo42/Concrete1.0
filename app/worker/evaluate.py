"""Evaluate worker Lambda entry: ``app.worker.evaluate.handler``.

EventBridge Scheduler invokes this every minute with ``{"source": "scheduler"}``.
Each sweep:

1. ``store.list_due(now)`` (GSI1 on META.dueAt, ``now`` = event ``now`` or the
   wall clock — the engine itself never reads a clock).
2. Replay/demo trips (``mode="replay"``): advance the deterministic timeline to
   the tick(s) with ``atSec <= now - startedAt``. For each due tick: evaluate
   with current memory, ``advance_memory``, conditional ``put_memory_if_seq`` on
   ``evidenceSeq`` (a conflict means another worker applied newer evidence: skip
   the tick and leave the trip due), append the decision item, apply the shared
   alert policy and publish if eligible, then persist META ``tickIndex`` /
   ``dueAt`` (next tick time, or cleared when finished).
3. Live trips (``mode="live"``): only inside the evaluation window
   (``EVAL_LOOKAHEAD_MIN`` before the first leg). With ``RAILRADAR_KEY`` set,
   fetch RailRadar live status for both legs + Open-Meteo fog, build the
   snapshot, evaluate and persist; without a key the trip is skipped with
   reason ``no_live_key``. ``AdapterUnavailable`` leaves state untouched and
   backs off ``nextCheckAt`` using ``next_check_delay_sec`` with the stale
   streak.
4. Per-trip errors are caught and returned in ``errors``; the handler never
   sleeps or retries over the network. Alerts are published directly through
   ``app.alerts.publish_alert`` (no Lambda invoke).

Idempotent under duplicate scheduler delivery: replay ticks advance on
``evidenceSeq`` plus META ``tickIndex``/``dueAt``; sequential duplicates find
nothing due (or skip already-applied evidence) and never double-alert.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Mapping
from typing import Any

from app import alerts, config
from app.adapters import railradar, replay, weather
from app.adapters.errors import AdapterUnavailable, UnknownScenario
from app.engine import (
    EvaluateMemory,
    FeedObservation,
    LegSnapshot,
    NextCandidate,
    Snapshot,
    SnapshotProvenance,
    TripLeg,
    advance_memory,
    evaluate,
    is_finite_num,
    next_check_delay_sec,
)
from app.store import Store, get_store
from app.trips import (
    apply_snapshot_to_trip,
    decision_to_dict,
    get_station_params,
    memory_from_store,
    memory_to_dict,
)

logger = logging.getLogger("fogmode.worker.evaluate")

#: Stop polling a live trip this long after leg 2's scheduled departure.
LIVE_GRACE_SEC = 3 * 3600
_LIVE_STATES = ("SAFE", "WATCH", "AT_RISK", "MISSED", "UNKNOWN")


def _norm_seq(value: Any) -> int | float | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)) and is_finite_num(value):
        return int(value) if float(value).is_integer() else value
    return None


def _record_alert(
    store: Store,
    trip_id: str,
    state: str,
    now: float,
    applied_memory: EvaluateMemory,
) -> None:
    """Persist lastAlertAt/lastAlertState after a successful publish (one retry on conflict)."""
    for _ in range(2):
        raw = store.get_memory(trip_id)
        current = (
            EvaluateMemory.model_validate(raw)
            if isinstance(raw, Mapping)
            else applied_memory
        )
        updated = current.model_copy(update={"last_alert_at": now, "last_alert_state": state})
        ok = store.put_memory_if_seq(
            trip_id,
            memory_to_dict(updated),
            expected_prev_seq=_norm_seq(current.evidence_seq),
        )
        if ok:
            return


def _publish_if_needed(
    store: Store,
    trip: dict[str, Any],
    decision: Any,
    prev_memory: EvaluateMemory,
    applied_memory: EvaluateMemory,
    now: float,
    counts: dict[str, int],
    errors: list[dict[str, Any]],
) -> None:
    trip_id = str(trip.get("tripId") or trip.get("id"))
    if not alerts.should_alert(prev_memory, decision, now):
        return
    message = alerts.build_alert(trip, decision, now)
    result = alerts.publish_alert(message)
    if result["reason"] == "sns_error":
        errors.append({"tripId": trip_id, "error": "sns_error"})
        return
    counts["alerts"] += 1
    _record_alert(store, trip_id, decision.state, now, applied_memory)


# ---------------------------------------------------------------------------
# Replay trips
# ---------------------------------------------------------------------------


def _process_replay_trip(
    store: Store,
    trip: dict[str, Any],
    now: float,
    counts: dict[str, int],
    errors: list[dict[str, Any]],
) -> None:
    trip = dict(trip)
    trip_id = str(trip.get("tripId") or trip.get("id"))
    try:
        replay_run = replay.scenario_replay(str(trip.get("scenarioId")))
    except UnknownScenario:
        trip["dueAt"] = None
        trip["nextCheckAt"] = None
        store.put_trip(trip)
        return

    ticks = replay_run.ticks
    started_at = trip.get("startedAt")
    if not is_finite_num(started_at):
        started_at = now
        trip["startedAt"] = now
    started_at = float(started_at)
    # Pacing uses the wall-clock anchor startedAt; engine time uses the scenario's own
    # clock so tick outputs equal the golden runner (fixture startAt + atSec).
    scenario_start = trip.get("scenarioStartAt")
    if not is_finite_num(scenario_start):
        scenario_start = started_at
    scenario_start = float(scenario_start)
    elapsed = float(now) - started_at
    tick_index = int(trip.get("tickIndex") or 0)
    tick_index = max(0, min(tick_index, len(ticks)))
    if tick_index >= len(ticks):
        if trip.get("dueAt") is not None:
            trip["dueAt"] = None
            trip["nextCheckAt"] = None
            store.put_trip(trip)
        return

    conflict = False
    while tick_index < len(ticks):
        tick = ticks[tick_index]
        if tick.at_sec > elapsed:
            break
        tick_now = scenario_start + tick.at_sec
        snapshot = tick.snapshot

        raw_mem = store.get_memory(trip_id)
        mem_before = memory_from_store(raw_mem) or EvaluateMemory()
        prev_seq = _norm_seq(mem_before.evidence_seq)
        seq = _norm_seq(snapshot.evidence_seq)

        if prev_seq is not None and seq is not None and seq <= prev_seq:
            # Older or duplicate evidence: never regress state, re-append or re-alert.
            if mem_before.state:
                trip["state"] = mem_before.state
            tick_index += 1
            continue

        decision = evaluate(snapshot, tick_now, mem_before)
        new_mem = advance_memory(mem_before, snapshot, decision)
        ok = store.put_memory_if_seq(
            trip_id, memory_to_dict(new_mem), expected_prev_seq=prev_seq
        )
        if not ok:
            # Another worker applied newer evidence. Leave META untouched (still due)
            # so the next sweep re-reads memory and skips already-applied ticks.
            counts["conflicts"] += 1
            conflict = True
            break

        apply_snapshot_to_trip(trip, snapshot)
        trip["state"] = decision.state
        store.put_decision(
            trip_id,
            tick.seq,
            decision_to_dict(decision),
            at=round(tick_now, 3),
            at_sec=tick.at_sec,
        )
        counts["evaluated"] += 1
        _publish_if_needed(
            store, trip, decision, mem_before, new_mem, tick_now, counts, errors
        )
        tick_index += 1

    if conflict:
        return

    trip["tickIndex"] = tick_index
    if tick_index < len(ticks):
        due = started_at + ticks[tick_index].at_sec
        trip["dueAt"] = due
        trip["nextCheckAt"] = due
    else:
        trip["dueAt"] = None
        trip["nextCheckAt"] = None
    trip["updatedAt"] = now
    store.put_trip(trip)


# ---------------------------------------------------------------------------
# Live trips
# ---------------------------------------------------------------------------


def _trip_leg(meta: Mapping[str, Any]) -> TripLeg:
    """Planned leg for the engine; platforms are never carried over from cache."""
    return TripLeg(
        train_no=str(meta.get("trainNo") or ""),
        name=meta.get("name") if isinstance(meta.get("name"), str) else None,
        from_station=meta.get("from") if isinstance(meta.get("from"), str) else None,
        to_station=meta.get("to") if isinstance(meta.get("to"), str) else None,
        date=meta.get("departureDate") if isinstance(meta.get("departureDate"), str) else None,
        sched_arr=meta.get("schedArr") if is_finite_num(meta.get("schedArr")) else None,
        sched_dep=meta.get("schedDep") if is_finite_num(meta.get("schedDep")) else None,
        source="timetable",
    )


def _feed_to_dict(observation: FeedObservation) -> dict[str, Any]:
    return observation.model_dump(by_alias=True, mode="json", exclude_none=True)


def _live_state(mem: EvaluateMemory, trip: Mapping[str, Any]) -> str:
    state = mem.state or trip.get("state") or "UNKNOWN"
    return state if state in _LIVE_STATES else "UNKNOWN"


def _stale_backoff(state: str, streak: int) -> int:
    """Stale poll backoff (2 -> 4 -> 8 -> 10 min) for any state, including UNKNOWN.

    ``next_check_delay_sec`` returns the UNKNOWN cadence (300 s) before reaching
    its stale branch, so an UNKNOWN trip is probed as SAFE to get the stale
    backoff when the live adapter is unavailable.
    """
    probe = state if state in ("SAFE", "WATCH", "AT_RISK", "MISSED") else "SAFE"
    return next_check_delay_sec(probe, True, streak)  # type: ignore[arg-type]


def _process_live_trip(
    store: Store,
    trip: dict[str, Any],
    now: float,
    counts: dict[str, int],
    errors: list[dict[str, Any]],
    skipped: list[dict[str, Any]],
) -> None:
    trip = dict(trip)
    trip_id = str(trip.get("tripId") or trip.get("id"))
    legs = trip.get("legs") or [{}, {}]
    leg1_meta: Mapping[str, Any] = legs[0] if isinstance(legs[0], Mapping) else {}
    leg2_meta: Mapping[str, Any] = legs[1] if isinstance(legs[1], Mapping) else {}

    leg2_sched_dep = leg2_meta.get("schedDep")
    if is_finite_num(leg2_sched_dep) and now > float(leg2_sched_dep) + LIVE_GRACE_SEC:
        trip["dueAt"] = None
        trip["nextCheckAt"] = None
        store.put_trip(trip)
        return

    eval_start = trip.get("evalStartAt")
    if is_finite_num(eval_start) and now < float(eval_start):
        trip["dueAt"] = float(eval_start)
        trip["nextCheckAt"] = float(eval_start)
        store.put_trip(trip)
        return

    raw_mem = store.get_memory(trip_id)
    mem_before = memory_from_store(raw_mem) or EvaluateMemory()
    state = _live_state(mem_before, trip)

    if not config.railradar_key():
        delay = next_check_delay_sec(state, False, 1)  # type: ignore[arg-type]
        due = now + delay
        trip["dueAt"] = due
        trip["nextCheckAt"] = due
        trip["updatedAt"] = now
        store.put_trip(trip)
        skipped.append({"tripId": trip_id, "reason": "no_live_key"})
        return

    change_station = str(trip.get("changeStation") or "")
    leg1_no = str(leg1_meta.get("trainNo") or "")
    leg2_no = str(leg2_meta.get("trainNo") or "")
    try:
        obs1 = railradar.fetch_train_live(
            leg1_no,
            station=change_station,
            date=leg1_meta.get("departureDate")
            if isinstance(leg1_meta.get("departureDate"), str)
            else None,
        )
        obs2 = railradar.fetch_train_live(
            leg2_no,
            station=change_station,
            date=leg2_meta.get("departureDate")
            if isinstance(leg2_meta.get("departureDate"), str)
            else None,
        )
    except AdapterUnavailable as exc:
        streak = int(mem_before.stale_streak or 0) + 1
        delay = _stale_backoff(state, streak)
        due = now + delay
        trip["dueAt"] = due
        trip["nextCheckAt"] = due
        trip["updatedAt"] = now
        store.put_trip(trip)
        skipped.append({"tripId": trip_id, "reason": f"adapter_unavailable:{exc.reason}"})
        return

    fog = weather.fetch_fog_observation(change_station, now)
    station = get_station_params(store, change_station)
    candidates = [
        NextCandidate(train_no=str(item["trainNo"]), sched_dep=item.get("schedDep"))
        for item in (trip.get("candidates") or [])
        if isinstance(item, Mapping) and item.get("trainNo")
    ]

    fallback_date = str(leg1_meta.get("departureDate") or "unknown")
    store.put_feed(
        leg1_no, str(obs1.start_date or fallback_date), _feed_to_dict(obs1)
    )
    store.put_feed(
        leg2_no,
        str(obs2.start_date or leg2_meta.get("departureDate") or "unknown"),
        _feed_to_dict(obs2),
    )

    prev_seq = _norm_seq(mem_before.evidence_seq)
    seq = int(prev_seq + 1) if prev_seq is not None else 1
    snapshot = Snapshot(
        v=1,
        trip_id=trip_id,
        label="LIVE",
        evidence_seq=seq,
        observed_at=obs1.observed_at if is_finite_num(obs1.observed_at) else None,
        leg1=LegSnapshot.from_parts(_trip_leg(leg1_meta), obs1),
        leg2=LegSnapshot.from_parts(_trip_leg(leg2_meta), obs2),
        station=station,
        fog=fog,
        next_services=candidates,
        provenance=SnapshotProvenance(
            sources=[
                "RailRadar live (best-effort)",
                "Open-Meteo fog observation (airport proxy)"
                if fog is not None
                else "fog: no observation",
            ],
            notes=["Live adapter data can be late or missing; timetable is the fallback baseline."],
        ),
    )
    decision = evaluate(snapshot, now, mem_before)
    new_mem = advance_memory(mem_before, snapshot, decision)
    if not store.put_memory_if_seq(
        trip_id, memory_to_dict(new_mem), expected_prev_seq=prev_seq
    ):
        counts["conflicts"] += 1
        trip["dueAt"] = now + 60
        trip["nextCheckAt"] = now + 60
        store.put_trip(trip)
        return

    apply_snapshot_to_trip(trip, snapshot)
    trip["state"] = decision.state
    created_at = trip.get("createdAt")
    at_sec = int(max(0.0, now - float(created_at))) if is_finite_num(created_at) else 0
    store.put_decision(trip_id, seq, decision_to_dict(decision), at=now, at_sec=at_sec)
    counts["evaluated"] += 1
    _publish_if_needed(store, trip, decision, mem_before, new_mem, now, counts, errors)

    trip["nextCheckAt"] = decision.next_check_at
    trip["dueAt"] = decision.next_check_at
    trip["updatedAt"] = now
    store.put_trip(trip)


# ---------------------------------------------------------------------------
# Handler
# ---------------------------------------------------------------------------


def handler(event: Any, context: Any = None) -> dict[str, Any]:
    ev: Mapping[str, Any] = event if isinstance(event, Mapping) else {}
    now_raw = ev.get("now")
    now = float(now_raw) if is_finite_num(now_raw) else time.time()
    store = get_store()
    counts = {"scanned": 0, "evaluated": 0, "alerts": 0, "conflicts": 0}
    errors: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []

    try:
        due = store.list_due(now)
    except Exception as exc:  # noqa: BLE001 - sweep must report, not crash the scheduler
        logger.error("due sweep failed: %s", type(exc).__name__)
        return {
            "ok": False,
            "scanned": 0,
            "evaluated": 0,
            "alerts": 0,
            "errors": [{"error": type(exc).__name__}],
            "skipped": [],
        }

    counts["scanned"] = len(due)
    for trip in due:
        trip_id = trip.get("tripId") or trip.get("id")
        try:
            if trip.get("mode") == "replay" and trip.get("scenarioId"):
                _process_replay_trip(store, trip, now, counts, errors)
            elif trip.get("mode") == "live":
                _process_live_trip(store, trip, now, counts, errors, skipped)
            else:
                stale_trip = dict(trip)
                stale_trip["dueAt"] = None
                stale_trip["nextCheckAt"] = None
                store.put_trip(stale_trip)
        except Exception as exc:  # noqa: BLE001 - per-trip isolation
            logger.error(
                "trip evaluation failed: trip=%s error=%s", trip_id, type(exc).__name__
            )
            errors.append({"tripId": trip_id, "error": type(exc).__name__})

    return {
        "ok": True,
        "scanned": counts["scanned"],
        "evaluated": counts["evaluated"],
        "alerts": counts["alerts"],
        "errors": errors,
        "skipped": skipped,
        "conflicts": counts["conflicts"],
    }


__all__ = ["handler"]
