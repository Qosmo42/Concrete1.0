"""Deterministic scenario replay runner (production port of the golden test runner).

Each scenario fixture in ``fixtures/scenarios/*.json`` is a timeline of
``feed`` / ``tick`` / ``duplicate`` events relative to ``startAt``. The runner
applies them tick by tick with injected time (``startAt + atSec``), calling the
pure ``app.engine.evaluate`` / ``advance_memory`` exactly like the golden test
runner in ``tests/conftest.py`` — no wall clock, no I/O beyond loading the
fixture. Output states equal each fixture's ``expected`` list.

Scenario ids: ``fog-morning-ndls``, ``tight-change-howrah``, ``last-train-home``,
``stale-feed``, ``both-legs-late``. Aliases ``fog-ndls`` -> ``fog-morning-ndls``
and ``howrah`` -> ``tight-change-howrah`` are accepted for preset opening and
replay until the web ids are aligned.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app import fixtures as fixtures_mod
from app.adapters.errors import UnknownScenario
from app.engine import (
    Decision,
    EngineOptions,
    EvaluateMemory,
    FogObservation,
    LegSnapshot,
    NextCandidate,
    PlatformObservation,
    Scenario,
    ScenarioCandidateDef,
    ScenarioLegDef,
    ScenarioLegUpdate,
    ScenarioPayload,
    Snapshot,
    SnapshotProvenance,
    StationParams,
    advance_memory,
    evaluate,
    is_finite_num,
    ist_parts,
    parse_ist_iso,
)
from app.fixtures import load_scenario, load_scenarios

SCENARIO_ALIASES: dict[str, str] = {
    "fog-ndls": "fog-morning-ndls",
    "howrah": "tight-change-howrah",
}

PRESET_IDS: tuple[str, ...] = (
    "fog-morning-ndls",
    "tight-change-howrah",
    "last-train-home",
    "stale-feed",
    "both-legs-late",
)

PRESET_BLURBS: dict[str, str] = {
    "fog-morning-ndls": (
        "A fog-delayed first train into Delhi and 12002 leaving for Bhopal — "
        "SAFE, WATCH, AT_RISK, then MISSED."
    ),
    "tight-change-howrah": (
        "Same-island change at Howrah — until 12840's platform flips from 1 to 3 "
        "and the walk jumps from 3 to 7 minutes."
    ),
    "last-train-home": (
        "A late train into Delhi and the 00:05 last departure — midnight rollover "
        "and last-service escalation."
    ),
    "stale-feed": (
        "The feed goes silent for 11 minutes: raw AT_RISK is capped at WATCH, then "
        "AT_RISK is held until fresh evidence."
    ),
    "both-legs-late": (
        "Leg 1 is 18 min late, then leg 2 is 12 min late too — slack recovers and "
        "AT_RISK exits in two steps."
    ),
}


@dataclass
class ReplayTick:
    """One evaluated timeline tick (1-based seq, seconds since start, engine models)."""

    seq: int
    at_sec: float
    at: float
    decision: Decision
    snapshot: Snapshot
    memory: EvaluateMemory


@dataclass
class ScenarioReplay:
    scenario: Scenario
    start_at: float
    station: StationParams | None
    station_code: str | None
    change_station: str
    change_station_name: str
    ticks: list[ReplayTick]


def _load_scenario_models() -> list[Scenario]:
    scenarios = [Scenario.model_validate(raw) for raw in load_scenarios()]
    order = {scenario_id: index for index, scenario_id in enumerate(PRESET_IDS)}
    scenarios.sort(key=lambda sc: (order.get(sc.id, len(order)), sc.id))
    return scenarios


def resolve_scenario_id(id_or_alias: str) -> str | None:
    """Resolve a canonical scenario id or alias to the canonical id, or None."""
    if not isinstance(id_or_alias, str):
        return None
    raw = id_or_alias.strip()
    if not raw:
        return None
    key = raw.lower()
    if key in SCENARIO_ALIASES:
        canonical = SCENARIO_ALIASES[key]
        for scenario in _load_scenario_models():
            if scenario.id == canonical:
                return canonical
        return None
    for scenario in _load_scenario_models():
        if scenario.id.lower() == key:
            return scenario.id
    return None


def list_scenarios() -> list[Scenario]:
    """All scenario fixtures, presets first in ``PRESET_IDS`` order."""
    return _load_scenario_models()


def get_scenario(id_or_alias: str) -> Scenario:
    """Load one scenario by id or alias; raises ``UnknownScenario``."""
    canonical = resolve_scenario_id(id_or_alias)
    if canonical is None:
        raise UnknownScenario(str(id_or_alias))
    return Scenario.model_validate(load_scenario(canonical))


def _station_name(code: str | None) -> str:
    if not code:
        return ""
    upper = code.upper()
    record: dict[str, Any] | None = None
    try:
        from app.adapters import timetable as timetable_mod

        record = timetable_mod.station_record(upper)
    except (OSError, ValueError):  # pragma: no cover - fixture lookup is best effort
        record = None
    if record and record.get("name"):
        return str(record["name"])
    raw = fixtures_mod.station_by_code(upper)
    if raw and raw.get("name"):
        return str(raw["name"])
    return upper


def _parse_iso_or_none(value: str | None) -> float | None:
    return parse_ist_iso(value) if isinstance(value, str) else None


def _parse_candidate(candidate: ScenarioCandidateDef) -> NextCandidate:
    return NextCandidate(
        train_no=candidate.train_no,
        sched_dep=_parse_iso_or_none(candidate.sched_dep),
        exp_dep=_parse_iso_or_none(candidate.exp_dep),
        delay_min=candidate.delay_min,
        cancelled=candidate.cancelled is True,
        platform=candidate.platform,
        platform_tentative=candidate.platform_tentative is True,
        sigma_dep_sec=candidate.sigma_dep_sec,
    )


def _apply_leg_update(leg: LegSnapshot, upd: ScenarioLegUpdate, now: float) -> LegSnapshot:
    nxt = leg.model_copy(deep=True)
    present = upd.model_fields_set
    if "delay_min" in present:
        nxt.delay_min = upd.delay_min
    if "dep_delay_min" in present:
        nxt.dep_delay_min = upd.dep_delay_min
    if "type" in present:
        nxt.type = upd.type
    if "status" in present:
        nxt.status = upd.status
    if "platform" in present:
        if upd.platform is not None:
            nxt.platform = PlatformObservation(
                platform=upd.platform.platform,
                tentative=upd.platform.tentative is True,
            )
        else:
            nxt.platform = None
    if "sched_arr" in present:
        nxt.sched_arr = _parse_iso_or_none(upd.sched_arr)
    if "exp_arr" in present:
        nxt.exp_arr = _parse_iso_or_none(upd.exp_arr)
    if "sched_dep" in present:
        nxt.sched_dep = _parse_iso_or_none(upd.sched_dep)
    if "exp_dep" in present:
        nxt.exp_dep = _parse_iso_or_none(upd.exp_dep)
    if "sigma_arr_sec" in present:
        nxt.sigma_arr_sec = upd.sigma_arr_sec
    if "sigma_dep_sec" in present:
        nxt.sigma_dep_sec = upd.sigma_dep_sec
    if isinstance(upd.observed_at, str):
        nxt.observed_at = parse_ist_iso(upd.observed_at)
    if is_finite_num(upd.age_sec):
        nxt.observed_at = now - float(upd.age_sec)
    return nxt


def _run(sc: Scenario) -> ScenarioReplay:
    start_at = parse_ist_iso(sc.start_at)
    stale_after_sec = sc.stale_after_sec if is_finite_num(sc.stale_after_sec) else 600
    station: StationParams | None = (
        sc.station
        if sc.station is not None
        else (fixtures_mod.station_params(sc.station_code) if sc.station_code else None)
    )
    fog: FogObservation | None = sc.fog.model_copy() if sc.fog is not None else None
    next_services: list[NextCandidate] = [
        _parse_candidate(candidate) for candidate in (sc.next_services or [])
    ]

    leg1 = LegSnapshot(
        train_no=sc.legs.leg1.train_no,
        sched_arr=_parse_iso_or_none(sc.legs.leg1.sched_arr),
        exp_arr=_parse_iso_or_none(sc.legs.leg1.exp_arr),
        delay_min=None,
        platform=None,
        observed_at=None,
        source=sc.legs.leg1.source or "SIMULATED leg1",
    )
    leg2 = LegSnapshot(
        train_no=sc.legs.leg2.train_no,
        sched_dep=_parse_iso_or_none(sc.legs.leg2.sched_dep),
        exp_dep=_parse_iso_or_none(sc.legs.leg2.exp_dep),
        dep_delay_min=None,
        platform=None,
        observed_at=None,
        source=sc.legs.leg2.source or "SIMULATED leg2",
    )

    memory: EvaluateMemory | None = None
    next_seq: float = 0
    last_seq: float | None = None
    ticks: list[ReplayTick] = []

    for index, ev in enumerate(sc.timeline):
        now = start_at + ev.at_sec
        if ev.type == "feed":
            payload = ev.payload if ev.payload is not None else ScenarioPayload()
            if payload.leg1 is not None:
                leg1 = _apply_leg_update(leg1, payload.leg1, now)
            if payload.leg2 is not None:
                leg2 = _apply_leg_update(leg2, payload.leg2, now)
            if "fog" in payload.model_fields_set:
                fog = payload.fog.model_copy() if payload.fog is not None else None
            if (
                "next_services" in payload.model_fields_set
                and payload.next_services is not None
            ):
                next_services = [_parse_candidate(c) for c in payload.next_services]
            if is_finite_num(payload.evidence_seq):
                seq: float = float(payload.evidence_seq)  # type: ignore[arg-type]
                next_seq = max(next_seq, seq)
            else:
                next_seq += 1
                seq = next_seq
            last_seq = seq
        elif ev.type == "duplicate":
            seq = last_seq if last_seq is not None else 1
            last_seq = seq
        else:
            next_seq += 1
            seq = next_seq
            last_seq = seq

        observed_at = float(leg1.observed_at) if is_finite_num(leg1.observed_at) else None
        snapshot = Snapshot(
            v=1,
            scenario_id=sc.id,
            label=sc.label,
            evidence_seq=seq,
            observed_at=observed_at,
            leg1=leg1.model_copy(deep=True),
            leg2=leg2.model_copy(deep=True),
            station=station.model_copy(deep=True) if station is not None else None,
            fog=fog.model_copy() if fog is not None else None,
            next_services=[c.model_copy() for c in next_services],
            options=EngineOptions(stale_after_sec=stale_after_sec),
            provenance=SnapshotProvenance(
                sources=[sc.scenario_provenance.source],
                notes=[sc.scenario_provenance.status],
            ),
        )
        decision = evaluate(snapshot, now, memory)
        memory = advance_memory(memory, snapshot, decision)
        ticks.append(
            ReplayTick(
                seq=index + 1,
                at_sec=ev.at_sec,
                at=now,
                decision=decision,
                snapshot=snapshot,
                memory=memory,
            )
        )

    change_station = sc.legs.leg1.to_station or sc.legs.leg2.from_station or ""
    station_code = station.code if station is not None else sc.station_code
    return ScenarioReplay(
        scenario=sc,
        start_at=start_at,
        station=station,
        station_code=station_code,
        change_station=str(change_station).upper() if change_station else "",
        change_station_name=_station_name(change_station),
        ticks=ticks,
    )


def scenario_replay(id_or_alias: str) -> ScenarioReplay:
    """Run a scenario deterministically and return the full replay (engine models kept)."""
    return _run(get_scenario(id_or_alias))


def ist_date_str(epoch: float) -> str:
    parts = ist_parts(epoch)
    return f"{parts.year:04d}-{parts.month:02d}-{parts.day:02d}"


def ist_time_str(epoch: float) -> str:
    parts = ist_parts(epoch)
    return f"{parts.hour:02d}:{parts.minute:02d}"


def _leg_public(leg_def: ScenarioLegDef) -> dict[str, Any]:
    sched_arr = _parse_iso_or_none(leg_def.sched_arr)
    sched_dep = _parse_iso_or_none(leg_def.sched_dep)
    exp_arr = _parse_iso_or_none(leg_def.exp_arr)
    exp_dep = _parse_iso_or_none(leg_def.exp_dep)
    out: dict[str, Any] = {
        "trainNo": leg_def.train_no,
        "name": leg_def.name,
        "from": leg_def.from_station,
        "to": leg_def.to_station,
        "schedArr": sched_arr,
        "schedDep": sched_dep,
        "platform": None,
        "platformTentative": False,
    }
    if exp_arr is not None:
        out["expArr"] = exp_arr
    if exp_dep is not None:
        out["expDep"] = exp_dep
    if sched_arr is not None:
        out["arrivalDate"] = ist_date_str(sched_arr)
        out["arrivalTime"] = ist_time_str(sched_arr)
    if sched_dep is not None:
        out["departureDate"] = ist_date_str(sched_dep)
        out["departureTime"] = ist_time_str(sched_dep)
    return out


def scenario_legs_public(replay: ScenarioReplay) -> list[dict[str, Any]]:
    legs = replay.scenario.legs
    return [_leg_public(legs.leg1), _leg_public(legs.leg2)]


def replay_events_public(replay: ScenarioReplay) -> list[dict[str, Any]]:
    """Timeline events ``{seq, atSec, decision}`` (canonical Decision dicts)."""
    return [
        {
            "seq": tick.seq,
            "atSec": tick.at_sec,
            "decision": tick.decision.model_dump(by_alias=True, mode="json"),
        }
        for tick in replay.ticks
    ]


def run_scenario(id_or_alias: str) -> dict[str, Any]:
    """Run a scenario and return its public replay payload.

    ``ticks`` entries carry ``{seq, atSec, at, decision}`` where ``at`` is epoch
    seconds (``startAt + atSec``); ``decision`` is the canonical Decision dict.
    """
    replay = scenario_replay(id_or_alias)
    sc = replay.scenario
    return {
        "id": sc.id,
        "title": sc.title,
        "blurb": PRESET_BLURBS.get(sc.id, ""),
        "label": sc.label,
        "provenance": sc.scenario_provenance.model_dump(by_alias=True, mode="json"),
        "startsAt": sc.start_at,
        "startEpoch": replay.start_at,
        "stationCode": replay.station_code,
        "changeStation": replay.change_station,
        "changeStationName": replay.change_station_name,
        "legs": {"leg1": scenario_legs_public(replay)[0], "leg2": scenario_legs_public(replay)[1]},
        "ticks": [
            {
                "seq": tick.seq,
                "atSec": tick.at_sec,
                "at": tick.at,
                "decision": tick.decision.model_dump(by_alias=True, mode="json"),
            }
            for tick in replay.ticks
        ],
        "expectedStates": [exp.state for exp in sc.expected],
        "expected": [
            {"atSec": exp.at_sec, "state": exp.state, "note": exp.note} for exp in sc.expected
        ],
    }


def preset_summaries() -> list[dict[str, str]]:
    """The preset list for ``/api/meta``: ``[{id, title, blurb}]`` in preset order."""
    return [
        {"id": sc.id, "title": sc.title, "blurb": PRESET_BLURBS.get(sc.id, "")}
        for sc in _load_scenario_models()
    ]


__all__ = [
    "PRESET_BLURBS",
    "PRESET_IDS",
    "SCENARIO_ALIASES",
    "ReplayTick",
    "ScenarioReplay",
    "get_scenario",
    "list_scenarios",
    "preset_summaries",
    "replay_events_public",
    "resolve_scenario_id",
    "run_scenario",
    "scenario_legs_public",
    "scenario_replay",
]
