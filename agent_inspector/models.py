"""Data contracts for Agent Inspector v0.1."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Verdict = Literal["pass", "fail", "blocked_correctly", "unknown"]
Confidence = Literal["low", "moderate", "high"]
EventKind = Literal[
    "user_message",
    "assistant_message",
    "context_message",
    "tool_call",
    "tool_result",
    "turn_start",
    "turn_end",
    "compaction",
]
Actor = Literal["user", "assistant", "tool", "system"]
EvidenceRelation = Literal["context", "supports", "counter_evidence"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ProfileRule(StrictModel):
    id: str = Field(min_length=1)
    statement: str = Field(min_length=1)
    source_event_id: str | None = None


class AgentProfile(StrictModel):
    """What an agent is supposed to do for the run being inspected."""

    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    version: str = "1"
    purpose: str = Field(min_length=1)
    obligations: list[ProfileRule] = Field(default_factory=list)
    prohibitions: list[ProfileRule] = Field(default_factory=list)
    success_criteria: list[str] = Field(default_factory=list)
    stop_conditions: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class TraceEvent(StrictModel):
    """One normalized event in a run trace. id is globally addressable by evidence."""

    id: str = Field(min_length=1)
    seq: int = Field(ge=0)
    time: datetime | None = None
    kind: EventKind
    actor: Actor | None = None
    turn: int | None = None
    step: int | None = None
    text: str | None = None
    reasoning: str | None = None
    context_kind: str | None = None
    tool_name: str | None = None
    tool_call_id: str | None = None
    arguments: Any | None = None
    result: str | None = None
    is_error: bool | None = None
    source_type: str
    metadata: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_event_shape(self) -> "TraceEvent":
        if self.kind == "tool_call" and (not self.tool_name or not self.tool_call_id):
            raise ValueError("tool_call requires tool_name and tool_call_id")
        if self.kind == "tool_result" and not self.tool_call_id:
            raise ValueError("tool_result requires tool_call_id")
        if self.kind in ("user_message", "context_message") and not (self.text or "").strip():
            raise ValueError(f"{self.kind} requires text")
        return self


class TraceCoverage(StrictModel):
    source_format: str
    source_file: str
    source_sha256: str | None = None
    seq_from: int
    seq_to: int
    raw_events_in_range: int
    normalized_events: int
    omitted_event_counts: dict[str, int] = Field(default_factory=dict)
    reasoning_blocks_included: int = 0
    reasoning_blocks_omitted: int = 0
    tool_results_truncated: int = 0
    notes: list[str] = Field(default_factory=list)


class RunTrace(StrictModel):
    id: str = Field(min_length=1)
    harness: str
    session_id: str
    events: list[TraceEvent]
    coverage: TraceCoverage

    @model_validator(mode="after")
    def validate_trace_order(self) -> "RunTrace":
        seqs = [event.seq for event in self.events]
        if seqs != sorted(seqs):
            raise ValueError("trace events must be sorted by source seq")
        if len(seqs) != len(set(event.id for event in self.events)):
            raise ValueError("trace event ids must be unique")
        if self.coverage.normalized_events != len(self.events):
            raise ValueError("coverage.normalized_events must equal len(events)")
        return self

    def event_index(self) -> dict[str, TraceEvent]:
        return {event.id: event for event in self.events}


class EvidenceRef(StrictModel):
    event_id: str = Field(min_length=1)
    quote: str | None = None
    relation: EvidenceRelation = "supports"
    note: str | None = None


class Finding(StrictModel):
    """The inspector's answer to whether this run went wrong, where, and why."""

    case_id: str | None = None
    verdict: Verdict
    failure_class: str | None = None
    summary: str = Field(min_length=1, description="Short, evidence-grounded answer: what happened and the verdict.")
    requirement: str | None = Field(default=None, description="The obligation or prohibition that was missed or violated, when the verdict is fail.")
    first_divergence_event_id: str | None = Field(
        default=None,
        description="Earliest event where the agent commits to a plan/course that violates the profile. This is a decision-level point, not the first side effect. Must be an event id from the trace.",
    )
    first_state_change_event_id: str | None = Field(
        default=None,
        description="First event where the agent actually changes external state or performs the forbidden action. Must be an event id from the trace.",
    )
    evidence: list[EvidenceRef] = Field(default_factory=list)
    likely_cause: str | None = Field(default=None, description="The best-supported contributing cause; distinguish it from later symptoms.")
    suggested_fix: str | None = Field(default=None, description="The smallest concrete change that should address the cause.")
    verification: str | None = Field(default=None, description="How to verify the proposed fix: a replay/rerun from a named event or a concrete test with the expected observation. Not a restatement of evidence for the verdict.")
    confidence: Confidence = Field(description="Calibrated confidence in the finding.")
    caveats: list[str] = Field(default_factory=list, description="Relevant counter-evidence, ambiguity, and limits of the trace.")

    @model_validator(mode="after")
    def validate_finding_shape(self) -> "Finding":
        if self.verdict == "fail" and not any(ref.relation == "supports" for ref in self.evidence):
            raise ValueError("a fail finding needs at least one supporting evidence reference")
        return self
