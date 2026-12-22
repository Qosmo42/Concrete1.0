"""Shared pytest helpers: snapshot factory and scenario runner.

Mirrors ``tests/helpers.ts`` from the TypeScript engine, adapted to the
canonical Python models. Timeline ``at_sec`` is seconds elapsed since the
scenario's ``start_at`` (an IST ISO timestamp).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, fields, is_dataclass
from typing import Any

from pydantic import BaseModel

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
    ScenarioLegUpdate,
    ScenarioPayload,
    Snapshot,
    SnapshotProvenance,
    StationParams,
    advance_memory,
    evaluate,
    is_finite_num,
    ist_to_epoch,
    parse_ist_iso,
)
from app.fixtures import (
    fixtures_dir,
    load_platform_fixture,
    load_scenarios,
    scenarios_dir,
)
from app.fixtures import station_params as _station_params

FIXTURES_DIR = fixtures_dir()
SCENARIOS_DIR = scenarios_dir()

#: 2026-12-20 10:00:00 IST
T0 = ist_to_epoch(2026, 12, 20, 10, 0, 0)

_UNSET = object()


def platform_fixture_data() -> dict[str, Any]:
    return load_platform_fixture()


def fixture_stations() -> list[StationParams]:
    from app.fixtures import platform_fixture_stations

    return platform_fixture_stations()


def station_by_code(code: str) -> StationParams | None:
    return _station_params(code)


def load_scenario_files() -> list[Scenario]:
    return [Scenario.model_validate(raw) for raw in load_scenarios()]


def parse_iso_or_none(value: str | None) -> float | None:
    return parse_ist_iso(value) if isinstance(value, str) else None


def parse_candidate(candidate: ScenarioCandidateDef) -> NextCandidate:
    return NextCandidate(
        train_no=candidate.train_no,
        sched_dep=parse_iso_or_none(candidate.sched_dep),
        exp_dep=parse_iso_or_none(candidate.exp_dep),
        delay_min=candidate.delay_min,
        cancelled=candidate.cancelled is True,
        platform=candidate.platform,
        platform_tentative=candidate.platform_tentative is True,
        sigma_dep_sec=candidate.sigma_dep_sec,
    )


def apply_leg_update(leg: LegSnapshot, upd: ScenarioLegUpdate, now: float) -> LegSnapshot:
    nxt = leg.model_copy(deep=True)
    fields = upd.model_fields_set
    if "delay_min" in fields:
        nxt.delay_min = upd.delay_min
    if "dep_delay_min" in fields:
        nxt.dep_delay_min = upd.dep_delay_min
    if "type" in fields:
        nxt.type = upd.type
    if "status" in fields:
        nxt.status = upd.status
    if "platform" in fields:
        if upd.platform is not None:
            nxt.platform = PlatformObservation(
                platform=upd.platform.platform,
                tentative=upd.platform.tentative is True,
            )
        else:
            nxt.platform = None
    if "sched_arr" in fields:
        nxt.sched_arr = parse_iso_or_none(upd.sched_arr)
    if "exp_arr" in fields:
        nxt.exp_arr = parse_iso_or_none(upd.exp_arr)
    if "sched_dep" in fields:
        nxt.sched_dep = parse_iso_or_none(upd.sched_dep)
    if "exp_dep" in fields:
        nxt.exp_dep = parse_iso_or_none(upd.exp_dep)
    if "sigma_arr_sec" in fields:
        nxt.sigma_arr_sec = upd.sigma_arr_sec
    if "sigma_dep_sec" in fields:
        nxt.sigma_dep_sec = upd.sigma_dep_sec
    if isinstance(upd.observed_at, str):
        nxt.observed_at = parse_ist_iso(upd.observed_at)
    if is_finite_num(upd.age_sec):
        nxt.observed_at = now - float(upd.age_sec)
    return nxt


@dataclass
class ScenarioTickResult:
    at_sec: float
    now: float
    decision: Decision
    memory: EvaluateMemory
    snapshot: Snapshot


@dataclass
class ScenarioRun:
    scenario: Scenario
    ticks: list[ScenarioTickResult]
    by_at_sec: dict[float, ScenarioTickResult]


def run_scenario(sc: Scenario) -> ScenarioRun:
    start_at = parse_ist_iso(sc.start_at)
    stale_after_sec = sc.stale_after_sec if is_finite_num(sc.stale_after_sec) else 600
    station: StationParams | None = (
        sc.station
        if sc.station is not None
        else (station_by_code(sc.station_code) if sc.station_code else None)
    )
    fog: FogObservation | None = sc.fog.model_copy() if sc.fog is not None else None
    next_services: list[NextCandidate] = [parse_candidate(c) for c in (sc.next_services or [])]

    leg1 = LegSnapshot(
        train_no=sc.legs.leg1.train_no,
        sched_arr=parse_iso_or_none(sc.legs.leg1.sched_arr),
        exp_arr=parse_iso_or_none(sc.legs.leg1.exp_arr),
        delay_min=None,
        platform=None,
        observed_at=None,
        source=sc.legs.leg1.source or "SIMULATED leg1",
    )
    leg2 = LegSnapshot(
        train_no=sc.legs.leg2.train_no,
        sched_dep=parse_iso_or_none(sc.legs.leg2.sched_dep),
        exp_dep=parse_iso_or_none(sc.legs.leg2.exp_dep),
        dep_delay_min=None,
        platform=None,
        observed_at=None,
        source=sc.legs.leg2.source or "SIMULATED leg2",
    )

    memory: EvaluateMemory | None = None
    next_seq: float = 0
    last_seq: float | None = None
    ticks: list[ScenarioTickResult] = []

    for ev in sc.timeline:
        now = start_at + ev.at_sec
        if ev.type == "feed":
            payload = ev.payload if ev.payload is not None else ScenarioPayload()
            if payload.leg1 is not None:
                leg1 = apply_leg_update(leg1, payload.leg1, now)
            if payload.leg2 is not None:
                leg2 = apply_leg_update(leg2, payload.leg2, now)
            if "fog" in payload.model_fields_set:
                fog = payload.fog.model_copy() if payload.fog is not None else None
            if (
                "next_services" in payload.model_fields_set
                and payload.next_services is not None
            ):
                next_services = [parse_candidate(c) for c in payload.next_services]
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

        observed_at = (
            float(leg1.observed_at) if is_finite_num(leg1.observed_at) else None
        )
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
            ScenarioTickResult(
                at_sec=ev.at_sec,
                now=now,
                decision=decision,
                memory=memory,
                snapshot=snapshot,
            )
        )

    by_at_sec = {tick.at_sec: tick for tick in ticks}
    return ScenarioRun(scenario=sc, ticks=ticks, by_at_sec=by_at_sec)


def make_snapshot(
    *,
    now: float | None = None,
    sched_arr: float | None = None,
    delay_min: Any = _UNSET,
    arr_est: Any = _UNSET,
    sched_dep: float | None = None,
    dep_delay_min: float | None = None,
    dep_est: Any = _UNSET,
    observed_age_sec: Any = _UNSET,
    sigma_arr_sec: float | None = None,
    sigma_dep_sec: float | None = None,
    leg1_platform: Any = _UNSET,
    leg2_platform: Any = _UNSET,
    station: Any = _UNSET,
    station_code: str | None = "NDLS",
    fog: Any = None,
    next_services: Any = None,
    leg1_type: Any = _UNSET,
    leg2_type: Any = _UNSET,
    evidence_seq: float | None = 1,
    label: str = "SIMULATED",
    stale_after_sec: float | None = 600,
    leg1_status: str | None = None,
    leg2_status: str | None = None,
    leg2_train_no: str = "10002",
) -> Snapshot:
    """Snapshot factory for unit tests.

    Defaults: 10:00 IST, leg1 arrives now, leg2 departs in 30 min, NDLS,
    PF 1 -> PF 3, observation 30 s old, evidence seq 1.
    """
    now_value = T0 if now is None else now
    sched_arr_value = now_value if sched_arr is None else sched_arr
    delay_value = 0 if delay_min is _UNSET else delay_min
    sched_dep_value = now_value + 1800 if sched_dep is None else sched_dep
    if station is not _UNSET:
        station_value = station
    elif station_code is None:
        station_value = None
    else:
        station_value = station_by_code(station_code)
    age_sec = 30 if observed_age_sec is _UNSET else observed_age_sec

    leg1 = LegSnapshot(
        train_no="10001",
        sched_arr=sched_arr_value,
        delay_min=delay_value,
        platform=PlatformObservation(platform=1)
        if leg1_platform is _UNSET
        else leg1_platform,
        observed_at=None if age_sec is None else now_value - age_sec,
        sigma_arr_sec=sigma_arr_sec,
        status=leg1_status,
        source="test-leg1",
    )
    if arr_est is not _UNSET:
        leg1.exp_arr = arr_est
    if leg1_type is not _UNSET:
        leg1.type = leg1_type

    leg2 = LegSnapshot(
        train_no=leg2_train_no,
        sched_dep=sched_dep_value,
        dep_delay_min=dep_delay_min,
        platform=PlatformObservation(platform=3)
        if leg2_platform is _UNSET
        else leg2_platform,
        sigma_dep_sec=sigma_dep_sec,
        status=leg2_status,
        source="test-leg2",
    )
    if dep_est is not _UNSET:
        leg2.exp_dep = dep_est
    if leg2_type is not _UNSET:
        leg2.type = leg2_type

    return Snapshot(
        v=1,
        label=label,  # type: ignore[arg-type]
        evidence_seq=evidence_seq,
        observed_at=leg1.observed_at if is_finite_num(leg1.observed_at) else None,
        leg1=leg1,
        leg2=leg2,
        station=station_value,
        fog=fog,
        next_services=next_services if next_services is not None else [],
        options=EngineOptions(
            stale_after_sec=600 if stale_after_sec is None else stale_after_sec
        ),
    )


def observed_leg2_platform(
    platform: PlatformObservation | dict[str, Any] | None,
) -> int | float | None:
    """Observed (non-tentative) leg-2 platform for explain number checks."""
    if platform is None:
        return None
    if isinstance(platform, dict):
        if platform.get("tentative") is True:
            return None
        value = platform.get("platform")
    else:
        if platform.tentative is True:
            return None
        value = platform.platform
    return value if is_finite_num(value) and value > 0 else None


def non_finite_paths(value: Any, path: str = "$") -> list[str]:
    """Recursively find any non-finite number in a Pydantic model / dataclass / JSON-like value."""
    if isinstance(value, BaseModel):
        return non_finite_paths(value.model_dump(by_alias=True), path)
    if is_dataclass(value) and not isinstance(value, type):
        return non_finite_paths(
            {field.name: getattr(value, field.name) for field in fields(value)}, path
        )
    if isinstance(value, bool) or value is None or isinstance(value, str):
        return []
    if isinstance(value, (int, float)):
        return [] if math.isfinite(value) else [path]
    if isinstance(value, (list, tuple)):
        out: list[str] = []
        for index, item in enumerate(value):
            out.extend(non_finite_paths(item, f"{path}[{index}]"))
        return out
    if isinstance(value, dict):
        out = []
        for key, item in value.items():
            out.extend(non_finite_paths(item, f"{path}.{key}"))
        return out
    return []


__all__ = [
    "FIXTURES_DIR",
    "SCENARIOS_DIR",
    "T0",
    "ScenarioRun",
    "ScenarioTickResult",
    "fixture_stations",
    "load_scenario_files",
    "make_snapshot",
    "non_finite_paths",
    "observed_leg2_platform",
    "platform_fixture_data",
    "run_scenario",
    "station_by_code",
]
