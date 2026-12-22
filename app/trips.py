"""Trip domain helpers shared by the API routes and workers.

A trip record (``TRIP#<id>/META``) is a plain JSON-like dict:

- identity: ``id`` / ``tripId``, ``token`` (capability secret, stored plainly
  in META for this hackathon — never logged or returned in trip payloads),
  ``isDemo``, ``mode`` (``replay`` | ``live``), ``scenarioId``, ``label``,
  ``title``, ``blurb``
- client-facing trip info: ``legs``, ``changeStation``, ``changeStationName``,
  ``changePlatform``, ``changePlatformTentative``, ``walkSec``, ``lastService``,
  ``priors``
- scheduling: ``dueAt`` (GSI1 due sweep), ``nextCheckAt``, ``state``,
  ``startedAt`` + ``tickIndex`` + ``tickCount`` (replay cursor), ``evalStartAt``
  + ``candidates`` (live trips), ``speed``, ``createdAt`` / ``updatedAt``

Replay/demo trips are seeded with the full deterministic timeline (DEC#1..N)
and memory advanced through tick 0; the worker advances the cursor by
``startedAt + atSec`` and re-evaluates each due tick (same result) while
driving alerts. Demo tokens are stable constants so ``/api/demo`` is
idempotent across restarts.
"""

from __future__ import annotations

import copy
import logging
import secrets
from collections.abc import Mapping
from typing import Any

from app import config, fixtures
from app.adapters import replay, timetable
from app.engine import (
    ENGINE_VERSION,
    Decision,
    EvaluateMemory,
    LegSnapshot,
    NextCandidate,
    Snapshot,
    SnapshotProvenance,
    StationParams,
    advance_memory,
    evaluate,
    is_finite_num,
)
from app.store import Store

logger = logging.getLogger("fogmode.trips")

#: Demo presets: canonical backend scenario ids, stable trip ids and stable tokens.
DEMO_PRESETS: tuple[dict[str, str], ...] = (
    {
        "scenarioId": "fog-morning-ndls",
        "tripId": "demo-fog-morning-ndls",
        "token": "demo-fog-morning-ndls-7Qk3v9Xr2mT8pLw4zNc6",
    },
    {
        "scenarioId": "tight-change-howrah",
        "tripId": "demo-tight-change-howrah",
        "token": "demo-tight-change-howrah-4Hb8nR2sY6wJ1eKq9Td3",
    },
    {
        "scenarioId": "last-train-home",
        "tripId": "demo-last-train-home",
        "token": "demo-last-train-home-2Vx7cM5pQ8zL3fNw6Gs1",
    },
    {
        "scenarioId": "stale-feed",
        "tripId": "demo-stale-feed",
        "token": "demo-stale-feed-9Jr4tW6yB1kD8mHc3Pz5",
    },
    {
        "scenarioId": "both-legs-late",
        "tripId": "demo-both-legs-late",
        "token": "demo-both-legs-late-5Nq2gF7uS3xA9vLe4Rm8",
    },
)


def memory_to_dict(memory: EvaluateMemory | None) -> dict[str, Any]:
    if memory is None:
        return {}
    return memory.model_dump(by_alias=True, mode="json")


def memory_from_store(raw: Mapping[str, Any] | None) -> EvaluateMemory | None:
    if not isinstance(raw, Mapping) or not raw:
        return None
    return EvaluateMemory.model_validate(raw)


def decision_to_dict(decision: Decision) -> dict[str, Any]:
    return decision.model_dump(by_alias=True, mode="json")


def _num(value: Any) -> int | float | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)) and is_finite_num(value):
        return int(value) if float(value).is_integer() else value
    return None


def priors_for_station(station_code: str | None) -> dict[str, Any]:
    """Presentation priors for a trip (platform-change minutes from the station fixture)."""
    if not station_code:
        return {}
    params = fixtures.station_params(station_code)
    if params is None:
        return {}
    return {"platformChange": {"minutes": params.chg, "basis": "inferred"}}


def _replay_priors(replay_run: Any) -> dict[str, Any]:
    """Platform-change prior for a replay trip (fixture station, else inline scenario station)."""
    priors = priors_for_station(replay_run.change_station)
    if priors:
        return priors
    station = getattr(replay_run, "station", None)
    if station is not None and is_finite_num(getattr(station, "chg", None)):
        return {"platformChange": {"minutes": station.chg, "basis": "inferred"}}
    return {}


def get_station_params(store: Store, station_code: str | None) -> StationParams | None:
    """Station parameters from STN#<code>/PARAM (cached) or the platform fixture."""
    if not isinstance(station_code, str) or not station_code.strip():
        return None
    upper = station_code.strip().upper()
    cached = store.get_params(upper)
    if isinstance(cached, Mapping):
        try:
            return StationParams.model_validate(cached)
        except Exception as exc:  # noqa: BLE001 - fall through to the fixture on bad cache data
            logger.debug("station params cache invalid: %s", type(exc).__name__)
    params = fixtures.station_params(upper)
    if params is not None:
        try:
            store.put_params(upper, params.model_dump(by_alias=True, mode="json"))
        except Exception as exc:  # noqa: BLE001 - cache write is best effort
            logger.debug("station params cache write failed: %s", type(exc).__name__)
    return params


def apply_snapshot_to_trip(trip: dict[str, Any], snapshot: Snapshot) -> None:
    """Copy observed platform/delay hints from a snapshot onto the trip record."""
    legs = list(trip.get("legs") or [])
    while len(legs) < 2:
        legs.append({})
    leg1 = dict(legs[0]) if isinstance(legs[0], Mapping) else {}
    leg2 = dict(legs[1]) if isinstance(legs[1], Mapping) else {}

    leg1_platform = snapshot.leg1.platform
    if leg1_platform is not None and leg1_platform.platform is not None:
        leg1["platform"] = _num(leg1_platform.platform)
        leg1["platformTentative"] = bool(leg1_platform.tentative)
    if is_finite_num(snapshot.leg1.delay_min):
        leg1["delayMin"] = snapshot.leg1.delay_min

    leg2_platform = snapshot.leg2.platform
    if leg2_platform is not None and leg2_platform.platform is not None:
        leg2["platform"] = _num(leg2_platform.platform)
        leg2["platformTentative"] = bool(leg2_platform.tentative)
        trip["changePlatform"] = _num(leg2_platform.platform)
        trip["changePlatformTentative"] = bool(leg2_platform.tentative)
    else:
        trip["changePlatform"] = None
        trip["changePlatformTentative"] = False
    if is_finite_num(snapshot.leg2.dep_delay_min):
        leg2["delayMin"] = snapshot.leg2.dep_delay_min
    if isinstance(snapshot.leg2.type, str) and snapshot.leg2.type:
        leg2["type"] = snapshot.leg2.type

    legs[0] = leg1
    legs[1] = leg2
    trip["legs"] = legs


def trip_public(trip: Mapping[str, Any]) -> dict[str, Any]:
    """Client-friendly trip payload (never includes the capability token or keys)."""
    return {
        "id": trip.get("id"),
        "tripId": trip.get("tripId") or trip.get("id"),
        "mode": trip.get("mode"),
        "isDemo": bool(trip.get("isDemo")),
        "scenarioId": trip.get("scenarioId"),
        "label": trip.get("label"),
        "title": trip.get("title"),
        "blurb": trip.get("blurb"),
        "changeStation": trip.get("changeStation"),
        "changeStationName": trip.get("changeStationName"),
        "changePlatform": trip.get("changePlatform"),
        "changePlatformTentative": bool(trip.get("changePlatformTentative")),
        "walkSec": trip.get("walkSec"),
        "lastService": bool(trip.get("lastService")),
        "legs": copy.deepcopy(list(trip.get("legs") or [])),
        "priors": copy.deepcopy(dict(trip.get("priors") or {})),
        "state": trip.get("state"),
        "nextCheckAt": trip.get("nextCheckAt"),
        "startedAt": trip.get("startedAt"),
        "tickIndex": trip.get("tickIndex"),
        "tickCount": trip.get("tickCount"),
        "dueAt": trip.get("dueAt"),
    }


def timeline_events(store: Store, trip_id: str) -> list[dict[str, Any]]:
    """Public timeline events ``[{seq, atSec, decision}]`` sorted by seq."""
    events: list[dict[str, Any]] = []
    for record in store.list_decisions(trip_id):
        events.append(
            {
                "seq": record.get("seq"),
                "atSec": record.get("atSec", 0),
                "decision": record.get("decision"),
            }
        )
    return events


def seed_replay_trip(
    store: Store,
    *,
    trip_id: str,
    token: str,
    scenario_id: str,
    now: float,
    is_demo: bool,
    existing: Mapping[str, Any] | None = None,
    speed: int = 1,
) -> dict[str, Any]:
    """(Re)seed a replay trip from a scenario: full timeline stored, memory at tick 0."""
    replay_run = replay.scenario_replay(scenario_id)
    scenario = replay_run.scenario
    ticks = replay_run.ticks
    if not ticks:
        raise ValueError(f"Scenario {scenario.id} has no timeline ticks")

    first = ticks[0]
    first_at_sec = first.at_sec
    next_due = now + ticks[1].at_sec if len(ticks) > 1 else None
    existing_map: Mapping[str, Any] = existing if isinstance(existing, Mapping) else {}

    trip: dict[str, Any] = dict(existing_map)
    trip.update(
        {
            "id": trip_id,
            "tripId": trip_id,
            "v": 1,
            "mode": "replay",
            "isDemo": bool(is_demo),
            "scenarioId": scenario.id,
            "label": scenario.label,
            "title": scenario.title,
            "blurb": replay.PRESET_BLURBS.get(scenario.id, ""),
            "token": token,
            "changeStation": replay_run.change_station,
            "changeStationName": replay_run.change_station_name,
            "changePlatform": None,
            "changePlatformTentative": False,
            "walkSec": None,
            "lastService": len(scenario.next_services or []) == 0,
            "legs": replay.scenario_legs_public(replay_run),
            "priors": _replay_priors(replay_run),
            "speed": int(speed),
            "state": first.decision.state,
            # Pacing anchor (wall clock at reset) vs scenario clock (fixture startAt):
            # dueAt = startedAt + atSec, engine tick time = scenarioStartAt + atSec.
            "startedAt": now,
            "scenarioStartAt": replay_run.start_at,
            "createdAt": existing_map.get("createdAt", now),
            "updatedAt": now,
            "tickIndex": 1,
            "tickCount": len(ticks),
            "nextCheckAt": next_due,
            "dueAt": next_due,
        }
    )
    trip.pop("evalStartAt", None)
    trip.pop("candidates", None)
    apply_snapshot_to_trip(trip, first.snapshot)

    store.delete_decisions(trip_id)
    for tick in ticks:
        store.put_decision(
            trip_id,
            tick.seq,
            decision_to_dict(tick.decision),
            at=tick.at,
            at_sec=tick.at_sec,
        )
    store.put_memory(trip_id, memory_to_dict(first.memory))
    store.put_trip(trip)
    return {
        "trip": trip,
        "replay": replay_run,
        "first_at_sec": first_at_sec,
    }


def demo_preset_list() -> list[dict[str, str]]:
    summaries = {item["id"]: item for item in replay.preset_summaries()}
    out: list[dict[str, str]] = []
    for preset in DEMO_PRESETS:
        scenario_id = preset["scenarioId"]
        summary = summaries.get(scenario_id, {})
        out.append(
            {
                "id": scenario_id,
                "title": str(summary.get("title") or scenario_id),
                "blurb": str(summary.get("blurb") or ""),
                "tripId": preset["tripId"],
                "token": preset["token"],
            }
        )
    return out


def ensure_demo_trips(store: Store, now: float) -> list[dict[str, str]]:
    """Create the five demo trips lazily and idempotently; return presets with tripId/token."""
    out: list[dict[str, str]] = []
    for preset in DEMO_PRESETS:
        scenario_id = preset["scenarioId"]
        trip_id = preset["tripId"]
        token = preset["token"]
        existing = store.get_trip(trip_id)
        if existing is None:
            seeded = seed_replay_trip(
                store,
                trip_id=trip_id,
                token=token,
                scenario_id=scenario_id,
                now=now,
                is_demo=True,
            )
            trip = seeded["trip"]
        else:
            trip = existing
        out.append(
            {
                "id": scenario_id,
                "title": str(trip.get("title") or scenario_id),
                "blurb": str(trip.get("blurb") or ""),
                "tripId": trip_id,
                "token": str(trip.get("token") or token),
            }
        )
    return out


def create_live_trip(store: Store, payload: Any, now: float) -> dict[str, Any]:
    """Validate a POST /api/trips payload, create a live trip and its first decision."""
    resolved = timetable.resolve_trip(payload, now)
    leg1, leg2 = resolved["legs"]
    trip_id = f"trip-{secrets.token_hex(8)}"
    token = secrets.token_urlsafe(24)
    key_present = bool(config.railradar_key())
    label = "LIVE" if key_present else "SIMULATED"
    lookahead_sec = config.eval_lookahead_min() * 60

    station = get_station_params(store, resolved["changeStation"])
    candidates = [
        NextCandidate(train_no=str(item["trainNo"]), sched_dep=item.get("schedDep"))
        for item in resolved.get("candidates", [])
        if isinstance(item, Mapping) and item.get("trainNo")
    ]
    snapshot = Snapshot(
        v=1,
        trip_id=trip_id,
        label=label,
        evidence_seq=1,
        observed_at=None,
        leg1=LegSnapshot(
            train_no=leg1["trainNo"],
            sched_arr=leg1.get("schedArr"),
            sched_dep=leg1.get("schedDep"),
            source="timetable",
        ),
        leg2=LegSnapshot(
            train_no=leg2["trainNo"],
            sched_dep=leg2.get("schedDep"),
            sched_arr=leg2.get("schedArr"),
            source="timetable",
        ),
        station=station,
        fog=None,
        next_services=candidates,
        provenance=SnapshotProvenance(
            sources=["Fog Mode timetable snapshot"],
            notes=["Scheduled timetable only until a live feed update arrives."],
        ),
    )
    decision = evaluate(snapshot, now, None)
    memory = advance_memory(None, snapshot, decision)

    leg1_anchor = leg1.get("schedDep") or leg1.get("schedArr") or now
    eval_start = max(now, float(leg1_anchor) - lookahead_sec)
    if eval_start > now:
        due: float | None = eval_start
    else:
        due = decision.next_check_at
    requested_walk = payload.get("walkSec") if isinstance(payload, Mapping) else None
    walk_sec = (
        float(requested_walk)
        if isinstance(requested_walk, (int, float))
        and not isinstance(requested_walk, bool)
        and is_finite_num(requested_walk)
        and requested_walk >= 0
        else None
    )

    trip: dict[str, Any] = {
        "id": trip_id,
        "tripId": trip_id,
        "v": 1,
        "mode": "live",
        "isDemo": False,
        "scenarioId": None,
        "label": label,
        "title": f"{leg1['trainNo']} → {leg2['trainNo']} via {resolved['changeStation']}",
        "blurb": f"{leg1['from']} → {resolved['changeStation']} → {leg2['to']}",
        "token": token,
        "changeStation": resolved["changeStation"],
        "changeStationName": resolved["changeStationName"],
        "changePlatform": None,
        "changePlatformTentative": False,
        "walkSec": walk_sec,
        "lastService": bool(resolved.get("lastService")),
        "legs": resolved["legs"],
        "priors": priors_for_station(resolved["changeStation"]),
        "candidates": resolved.get("candidates", []),
        "speed": 1,
        "state": decision.state,
        "createdAt": now,
        "updatedAt": now,
        "startedAt": None,
        "tickIndex": 0,
        "tickCount": 0,
        "evalStartAt": eval_start,
        "nextCheckAt": due,
        "dueAt": due,
        "engineVersion": ENGINE_VERSION,
    }
    apply_snapshot_to_trip(trip, snapshot)
    store.put_decision(trip_id, 1, decision_to_dict(decision), at=now, at_sec=0)
    store.put_memory(trip_id, memory_to_dict(memory))
    store.put_trip(trip)
    return {"trip": trip, "decision": decision_to_dict(decision)}


__all__ = [
    "DEMO_PRESETS",
    "apply_snapshot_to_trip",
    "create_live_trip",
    "decision_to_dict",
    "demo_preset_list",
    "ensure_demo_trips",
    "get_station_params",
    "memory_from_store",
    "memory_to_dict",
    "priors_for_station",
    "seed_replay_trip",
    "timeline_events",
    "trip_public",
]
