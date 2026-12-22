"""Output models mirror the published CSV contract while allowing JSON arrays."""
from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field

class Plan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    case_id: str
    allocations_json: list[dict[str, Any]] = Field(default_factory=list)
    unallocated_budget_usd: float
    decision_metrics_json: list[dict[str, Any]] = Field(default_factory=list)
    creative_recommendations_json: list[dict[str, Any]] = Field(default_factory=list)
    comparisons_json: list[dict[str, Any]] = Field(default_factory=list)
    evidence_refs_json: list[dict[str, Any]] = Field(default_factory=list)
    rationale: str
    deviation_reason: str | None = None

class CreativeJudgement(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ad_variant_id: str
    element: str
    proposed_change: str
    reference: str
    reason: str

class ComparisonJudgement(BaseModel):
    model_config = ConfigDict(extra="forbid")
    comparison_id: str | None
    status: Literal["analyzed", "proposed", "insufficient_evidence"]
    metric: str | None
    guardrail_metric: str | None
    arms: list[str]
    varied: list[str]
    held_fixed: list[str]
    causal_claim_allowed: bool
    finding: str | None
    decision_rule: str | None
    hypothesis: str | None
    minimum_sample_per_arm: int | None
    stopping_rule: str | None
    deadline: str | None
    estimated_cost_usd: float | None

class PlacementProposal(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ad_variant_id: str
    scope_id: str

class PlannerJudgement(BaseModel):
    """LLM-owned fields only; allocation, metrics, and citations are code-owned."""
    model_config = ConfigDict(extra="forbid")
    creative_recommendations_json: list[CreativeJudgement]
    comparisons_json: list[ComparisonJudgement]
    rationale: str
    deviation_reason: str | None
    deviation_evidence_refs: list[str] = Field(default_factory=list)
    proposed_deviation_placements: list[PlacementProposal] = Field(default_factory=list)

OUTPUT_COLUMNS = ["case_id", "allocations_json", "unallocated_budget_usd", "decision_metrics_json", "creative_recommendations_json", "comparisons_json", "evidence_refs_json", "rationale"]
