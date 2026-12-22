"""Frozen shapes for the Fog Mode risk engine (Decision JSON v1).

All timestamps are epoch **seconds** (UTC). Durations are seconds unless a name
ends in ``_min`` / ``Min`` / ``_sec``. Adapters and API routes convert IST
wall-clock input (``+05:30``) to epoch seconds before building a snapshot.

Why Pydantic v2:
- Output models (``Decision`` and everything nested inside it) use camelCase
  aliases, ``populate_by_name=True`` and ``serialize_by_alias=True`` so FastAPI
  can return ``evaluate(...)`` directly as the canonical Decision JSON.
- Optional ``platform`` / ``platformTentative`` fields are dropped from the
  serialised output when unknown (never cached, never invented); ``Reason``
  drops ``severity`` when it is not set.
- Input models accept both camelCase aliases (JSON / DynamoDB) and snake_case
  Python field names. Extra keys are ignored so fixture rows (which carry
  provenance metadata) can be validated directly.
- No ``confidence`` field exists anywhere in the model tree.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_serializer
from pydantic.alias_generators import to_camel

DecisionState = Literal["SAFE", "WATCH", "AT_RISK", "MISSED", "UNKNOWN"]
ActiveState = Literal["SAFE", "WATCH", "AT_RISK"]
StepFree = Literal["y", "n", "u"]
ProvenanceBasis = Literal["measured", "inferred", "guessed"]
DataLabel = Literal["LIVE", "REPLAY", "SIMULATED"]
LegStatus = Literal[
    "running",
    "cancelled",
    "diverted",
    "short-terminated",
    "rescheduled",
    "unknown",
]
NextServiceStatus = Literal["catchable", "cant_make_it"]
FogReason = Literal["OK", "NO_FOG_DATA", "AIRPORT_NOT_IN_PRIOR", "OUTSIDE_FOG_SEASON"]


class InputModel(BaseModel):
    """Base for engine inputs: camelCase aliases, snake_case attributes, lenient extras."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="ignore",
    )


class OutputModel(BaseModel):
    """Base for Decision JSON models: camelCase serialisation, no unknown keys."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
        serialize_by_alias=True,
    )


# ---------------------------------------------------------------------------
# Input-side shapes (fixtures, adapters, routes -> Snapshot)
# ---------------------------------------------------------------------------


class PlatformObservation(InputModel):
    """A platform observation from the feed.

    ``platform`` is ignored for planning when ``tentative`` is true (the
    ``PF 5*`` marker): a tentative number is never cached, trusted or shown as
    an observed platform. ``platform=None`` means unknown.
    """

    platform: int | float | None = None
    tentative: bool = False
    observed_at: float | None = None


class PlatformChangeParams(InputModel):
    """Subset of station parameters needed by the platform-change formula."""

    platforms: int | float | None = None
    footbridges: int | float | None = None
    step_free: StepFree | str | None = None


class StationParams(InputModel):
    """Station platform-change parameters (fixture ``platform-change.json``).

    ``chg`` is the typical (median) minutes to change platforms and
    ``p90_min`` the 90th percentile. ``islands`` lists platform numbers that
    share an island (e.g. ``[[1, 2], [3, 4]]``).
    """

    code: str
    name: str | None = None
    platforms: int | float
    footbridges: int | float | None = None
    step_free: StepFree | str | None = None
    chg: float
    p90_min: float | None = None
    islands: list[list[int | float]] | None = None


class TripLeg(InputModel):
    """A planned trip leg as entered or resolved from the timetable.

    Timestamps are epoch seconds; ``departure_date`` / ``time`` strings from
    the trip form are converted by the API layer. ``LegSnapshot.from_parts``
    merges this planned leg with a ``FeedObservation`` into the flat leg shape
    consumed by ``evaluate``.
    """

    train_no: str
    name: str | None = None
    from_station: str | None = Field(default=None, alias="from")
    to_station: str | None = Field(default=None, alias="to")
    date: str | None = None
    sched_arr: float | None = None
    sched_dep: float | None = None
    platform: int | float | None = None
    platform_tentative: bool = False
    source: str | None = None


class FeedObservation(InputModel):
    """A raw live-feed observation for one leg (replay / RailRadar adapter output).

    Shape mirrors a DynamoDB ``FEED#<trainNo>#<startDate>`` item:
    ``{source, observedAt, delayMin, platform, tentative, type, flags, ttl}``
    plus optional explicit expected times. ``delayMin = 0`` is evidence;
    ``None`` is unknown.
    """

    train_no: str | None = None
    source: str | None = None
    observed_at: float | None = None
    delay_min: float | None = None
    dep_delay_min: float | None = None
    exp_arr: float | None = None
    exp_dep: float | None = None
    platform: int | float | None = None
    platform_tentative: bool = False
    type: Literal["observed", "scheduled"] | None = None
    status: str | None = None
    sigma_arr_sec: float | None = None
    sigma_dep_sec: float | None = None
    flags: list[str] = Field(default_factory=list)
    start_date: str | None = None
    ttl: int | None = None

    def to_platform_observation(self) -> PlatformObservation:
        """Build the engine's platform observation (never caches the number)."""
        return PlatformObservation(
            platform=self.platform,
            tentative=self.platform_tentative,
            observed_at=self.observed_at,
        )


class LegSnapshot(InputModel):
    """Flat leg shape consumed by ``evaluate`` (mirrors the TS ``LegSnapshot``).

    Combines the timetable baseline (``sched_arr`` / ``sched_dep``) with the
    latest estimate (``exp_arr`` / ``exp_dep`` or schedule + delay) and the
    observation metadata (platform, ``observed_at``, ``type``, sigmas).
    """

    train_no: str | None = None
    sched_arr: float | None = None
    sched_dep: float | None = None
    exp_arr: float | None = None
    exp_dep: float | None = None
    #: Arrival delay in minutes at the change station (leg 1). 0 is evidence, None is unknown.
    delay_min: float | None = None
    #: Departure delay in minutes (leg 2).
    dep_delay_min: float | None = None
    platform: PlatformObservation | None = None
    #: When this leg's estimate was last updated (epoch seconds).
    observed_at: float | None = None
    type: Literal["observed", "scheduled"] | None = None
    status: LegStatus | str | None = None
    #: Explicit sigma overrides (seconds). Falls back to per-type defaults.
    sigma_arr_sec: float | None = None
    sigma_dep_sec: float | None = None
    source: str | None = None

    @classmethod
    def from_parts(
        cls,
        leg: TripLeg | None = None,
        obs: FeedObservation | None = None,
    ) -> LegSnapshot:
        """Merge a planned ``TripLeg`` with an optional ``FeedObservation``."""
        data: dict[str, Any] = {}
        if leg is not None:
            data["train_no"] = leg.train_no
            data["sched_arr"] = leg.sched_arr
            data["sched_dep"] = leg.sched_dep
            if leg.source is not None:
                data["source"] = leg.source
            if leg.platform is not None or leg.platform_tentative:
                data["platform"] = PlatformObservation(
                    platform=leg.platform, tentative=leg.platform_tentative
                )
        if obs is not None:
            for name in (
                "train_no",
                "source",
                "observed_at",
                "delay_min",
                "dep_delay_min",
                "exp_arr",
                "exp_dep",
                "type",
                "status",
                "sigma_arr_sec",
                "sigma_dep_sec",
            ):
                value = getattr(obs, name)
                if value is not None:
                    data[name] = value
            if obs.platform is not None or obs.platform_tentative or obs.observed_at is not None:
                data["platform"] = obs.to_platform_observation()
        return cls.model_validate(data)


class FogObservation(InputModel):
    """Fog observation for the airport METAR proxy code (VIDP/VILK/VEPT/VIAR)."""

    airport: str | None = None
    visibility_m: float | None = None
    temp_c: float | None = None
    dew_point_c: float | None = None
    observed_at: float | None = None
    source: str | None = None


class NextCandidate(InputModel):
    """A later service candidate for ``nextService`` / ``alternatives``."""

    train_no: str
    sched_dep: float | None = None
    #: Explicit expected departure (epoch seconds); overrides sched_dep + delay_min.
    exp_dep: float | None = None
    delay_min: float | None = None
    cancelled: bool = False
    sigma_dep_sec: float | None = None
    platform: int | float | None = None
    platform_tentative: bool = False
    source: str | None = None


class EngineOptions(InputModel):
    """Per-snapshot threshold overrides (defaults match docs/PLAN.md)."""

    #: Feed age above which the snapshot counts as stale (default 600 s = 10 min).
    stale_after_sec: float | None = None
    #: Last-service escalation threshold on pMake (default 0.55).
    last_service_threshold: float | None = None


class SnapshotProvenance(InputModel):
    """Extra provenance supplied by the caller (scenario metadata, notes)."""

    sources: list[ProvenanceSource | str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class Snapshot(InputModel):
    """Complete input to ``evaluate(snapshot, now, memory)``.

    ``leg1`` arrives at the change station; ``leg2`` departs from it.
    ``now`` is always injected separately (the engine never reads a clock).
    """

    v: int | None = 1
    trip_id: str | None = None
    scenario_id: str | None = None
    label: DataLabel | None = None
    #: Monotonic evidence sequence; duplicate or older values return the previous decision.
    evidence_seq: int | float | None = None
    #: Snapshot-level observation time (falls back to leg1.observed_at).
    observed_at: float | None = None
    leg1: LegSnapshot = Field(default_factory=LegSnapshot)
    leg2: LegSnapshot = Field(default_factory=LegSnapshot)
    station: StationParams | None = None
    fog: FogObservation | None = None
    next_services: list[NextCandidate | None] | None = None
    options: EngineOptions | None = None
    provenance: SnapshotProvenance | None = None

    @field_validator("leg1", "leg2", mode="before")
    @classmethod
    def _none_leg_is_empty(cls, value: Any) -> Any:
        return {} if value is None else value


class WalkInput(InputModel):
    """Input to ``platform_walk``."""

    leg1_platform: PlatformObservation | None = None
    leg2_platform: PlatformObservation | None = None
    station: StationParams | None = None
    fog_risk: float = 0.0


class FogAssessmentInput(InputModel):
    """Input to ``assess_fog`` (month key + IST hour, no wall-clock read)."""

    airport: str | None = None
    month_key: str
    hour: float
    visibility_m: float | None = None
    temp_c: float | None = None
    dew_point_c: float | None = None


class NextServiceOptions(InputModel):
    """Inputs to ``rank_next_services``."""

    arr_est: float
    walk_sec: float
    #: Effective leg-1 arrival sigma (already includes staleness).
    sigma_arr_sec: float
    sigma_walk_sec: float
    now: float
    exclude_train_no: str | None = None
    threshold: float | None = None
    limit: int | float | None = None


class ExplainContext(InputModel):
    """Optional overrides for ``build_explain`` / ``check_explain_numbers``.

    ``platform`` is the observed leg-2 platform (unknown/tentative/omitted ->
    no platform clause). ``now`` is only used for the MISSED margin; evaluate
    injects it explicitly.
    """

    platform: int | float | None = None
    stale_limit_sec: float | None = None
    fog_earlier_threshold: float | None = None
    catch_threshold: float | None = None
    now: float | None = None


class EvaluateMemory(InputModel):
    """Persisted per-trip memory (DynamoDB ``TRIP#<id>/MEM`` in later slices).

    Aliased as ``Memory`` for parity with the TypeScript engine.
    """

    state: DecisionState | None = None
    #: Highest applied evidence_seq.
    evidence_seq: int | float | None = None
    last_observed_at: float | None = None
    stale_streak: int | float | None = None
    last_alert_at: float | None = None
    last_alert_state: DecisionState | None = None
    cooldown_until: float | None = None
    next_check_at: float | None = None
    #: Last decision, returned verbatim for duplicate or out-of-order deliveries.
    last_decision: Decision | None = None


# ---------------------------------------------------------------------------
# Scenario fixture shapes (fixtures/scenarios/*.json)
# ---------------------------------------------------------------------------


class ScenarioLegDef(InputModel):
    """Static leg definition inside a scenario fixture (IST ISO strings)."""

    train_no: str
    name: str | None = None
    from_station: str | None = Field(default=None, alias="from")
    to_station: str | None = Field(default=None, alias="to")
    sched_arr: str | None = None
    sched_dep: str | None = None
    exp_arr: str | None = None
    exp_dep: str | None = None
    source: str | None = None


class ScenarioLegs(InputModel):
    """The two planned legs of a scenario."""

    leg1: ScenarioLegDef
    leg2: ScenarioLegDef


class ScenarioPlatformUpdate(InputModel):
    """Platform update inside a scenario timeline feed event."""

    platform: int | float | None = None
    tentative: bool | None = None


class ScenarioLegUpdate(InputModel):
    """One leg's field update in a scenario feed event (IST ISO for timestamps)."""

    delay_min: float | None = None
    dep_delay_min: float | None = None
    type: Literal["observed", "scheduled"] | None = None
    status: str | None = None
    platform: ScenarioPlatformUpdate | None = None
    age_sec: float | None = None
    observed_at: str | None = None
    sched_arr: str | None = None
    sched_dep: str | None = None
    exp_arr: str | None = None
    exp_dep: str | None = None
    sigma_arr_sec: float | None = None
    sigma_dep_sec: float | None = None


class ScenarioCandidateDef(InputModel):
    """A later-service candidate defined in a scenario (IST ISO timestamps)."""

    train_no: str
    sched_dep: str | None = None
    exp_dep: str | None = None
    delay_min: float | None = None
    cancelled: bool = False
    platform: int | float | None = None
    platform_tentative: bool = False
    sigma_dep_sec: float | None = None


class ScenarioPayload(InputModel):
    """Payload of a ``feed`` timeline event."""

    leg1: ScenarioLegUpdate | None = None
    leg2: ScenarioLegUpdate | None = None
    fog: FogObservation | None = None
    next_services: list[ScenarioCandidateDef] | None = None
    evidence_seq: int | float | None = None


class ScenarioStep(InputModel):
    """One step of a scenario timeline. ``at_sec`` is seconds since ``start_at``."""

    at_sec: float
    type: Literal["tick", "feed", "duplicate"]
    payload: ScenarioPayload | None = None


class ScenarioExpected(InputModel):
    """Expected state at the tick matching ``at_sec``."""

    at_sec: float
    state: DecisionState
    note: str | None = None


class ScenarioProvenance(InputModel):
    """Fixture provenance block (``_provenance`` / ``provenance``)."""

    source: str
    licence: str
    status: str
    date: str
    ground_truth: bool | None = None
    notes: list[str] = Field(default_factory=list)


class Scenario(InputModel):
    """A replay / simulated scenario fixture."""

    id: str
    title: str
    label: DataLabel
    scenario_provenance: ScenarioProvenance = Field(alias="_provenance")
    provenance: ScenarioProvenance | None = None
    start_at: str
    stale_after_sec: float | None = None
    station_code: str | None = None
    station: StationParams | None = None
    legs: ScenarioLegs
    fog: FogObservation | None = None
    next_services: list[ScenarioCandidateDef] | None = None
    timeline: list[ScenarioStep]
    expected: list[ScenarioExpected]


# ---------------------------------------------------------------------------
# Output-side shapes (canonical Decision JSON)
# ---------------------------------------------------------------------------


class DecisionParts(OutputModel):
    """Arithmetic components behind the decision (all seconds unless noted)."""

    #: Expected arrival of leg 1 at the change station (epoch seconds).
    arr_est: float
    #: Expected departure of leg 2, never earlier than ``now`` (epoch seconds).
    dep_est: float
    #: Transfer walk in seconds (fog-stretched platform change + fog buffer).
    #: Excludes the 120 s boarding buffer.
    walk: float
    #: Effective arrival uncertainty: sigma_stale when stale, otherwise base sigma.
    sigma_arr: float
    sigma_walk: float
    sigma_dep: float
    #: Age of the leg-1 observation at evaluation time (seconds).
    stale_sec: float
    #: fogRisk in [0, 1].
    fog: float


class Reason(OutputModel):
    """A rule that fired. ``severity`` is optional and omitted when unset."""

    rule_id: str
    text: str
    severity: str | None = None

    @model_serializer(mode="wrap")
    def _drop_unset_severity(self, handler: Any) -> dict[str, Any]:
        data = handler(self)
        if data.get("severity") is None:
            data.pop("severity", None)
        return data


class ExplainRecord(OutputModel):
    """Audit strip entry: rule id, signed margin and number-checked sentence."""

    rule_id: str
    #: Rule-specific signed margin (probability units, seconds, or minutes).
    margin: float
    sentence: str


class ExplainViolation(OutputModel):
    """A numeric token in an explain sentence that is not an engine output."""

    rule_id: str
    token: str
    sentence: str


class ProvenanceSource(OutputModel):
    """One source behind the decision: name, observation time, age, basis."""

    name: str
    #: ISO-8601 UTC timestamp string (or epoch seconds / None when unknown).
    at: str | float | None = None
    age_sec: float = 0.0
    basis: ProvenanceBasis


class Provenance(OutputModel):
    """Decision provenance: data label + sources with basis labels."""

    label: DataLabel
    sources: list[ProvenanceSource]


class _CandidateBase(OutputModel):
    """Shared next-service fields; unknown platform fields are omitted on serialisation."""

    train_no: str
    dep: float
    p_make: float

    @model_serializer(mode="wrap")
    def _drop_unknown_platform(self, handler: Any) -> dict[str, Any]:
        data = handler(self)
        for key in ("platform", "platformTentative", "platform_tentative"):
            if key in data and data[key] is None:
                data.pop(key)
        return data


class NextServiceInfo(_CandidateBase):
    """Earliest catchable service (canonical ``nextService``, no ``status`` field)."""

    buffer_min: float
    platform: int | None = None
    platform_tentative: bool | None = None


class Alternative(_CandidateBase):
    """A later candidate with a catchability badge (canonical ``alternatives`` item)."""

    status: NextServiceStatus
    buffer_min: float
    platform: int | None = None
    platform_tentative: bool | None = None


class Decision(OutputModel):
    """Canonical Decision JSON v1. No ``confidence`` field anywhere."""

    v: Literal[1] = 1
    state: DecisionState
    p_make: float
    p_low: float
    slack_sec: float
    sigma_sec: float
    parts: DecisionParts
    reasons: list[Reason]
    next_service: NextServiceInfo | None
    alternatives: list[Alternative]
    next_check_at: float
    explain: list[ExplainRecord]
    provenance: Provenance


# TypeScript-compatible aliases (documented in one place for Slice 2 readers).
Memory = EvaluateMemory
NextServiceCandidate = NextCandidate
TripSnapshot = Snapshot
FogSnapshot = FogObservation

# Resolve the two forward references (ProvenanceSource, Decision) now that all
# models exist, so any import order works.
SnapshotProvenance.model_rebuild()
EvaluateMemory.model_rebuild()

__all__ = [
    "ActiveState",
    "Alternative",
    "DataLabel",
    "Decision",
    "DecisionParts",
    "DecisionState",
    "EngineOptions",
    "EvaluateMemory",
    "ExplainContext",
    "ExplainRecord",
    "ExplainViolation",
    "FeedObservation",
    "FogAssessmentInput",
    "FogObservation",
    "FogReason",
    "FogSnapshot",
    "InputModel",
    "LegSnapshot",
    "LegStatus",
    "Memory",
    "NextCandidate",
    "NextServiceCandidate",
    "NextServiceInfo",
    "NextServiceOptions",
    "NextServiceStatus",
    "OutputModel",
    "PlatformChangeParams",
    "PlatformObservation",
    "Provenance",
    "ProvenanceBasis",
    "ProvenanceSource",
    "Reason",
    "Scenario",
    "ScenarioCandidateDef",
    "ScenarioExpected",
    "ScenarioLegDef",
    "ScenarioLegUpdate",
    "ScenarioLegs",
    "ScenarioPayload",
    "ScenarioPlatformUpdate",
    "ScenarioProvenance",
    "ScenarioStep",
    "Snapshot",
    "SnapshotProvenance",
    "StationParams",
    "StepFree",
    "TripLeg",
    "TripSnapshot",
    "WalkInput",
]
