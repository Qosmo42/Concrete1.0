"""Typed messages passed between the lead agent and its helpers.

Every hand-off in the system is one of these pydantic models, so a plan, a
draft or a review can be logged, validated and replayed without guessing at
its shape.
"""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class Priority(str, Enum):
    MUST = "must"
    SHOULD = "should"


class Stance(str, Enum):
    """What a writer claims about one requirement."""

    COMPLY = "comply"
    PARTIAL = "partial"
    NON_COMPLY = "non_comply"
    NO_EVIDENCE = "no_evidence"


class ComplianceStatus(str, Enum):
    """Final status per requirement in the compliance matrix."""

    COMPLY = "comply"
    PARTIAL = "partial"
    NON_COMPLY = "non_comply"
    NO_EVIDENCE = "no_evidence"

    @property
    def label(self) -> str:
        return {
            "comply": "Comply",
            "partial": "Partial",
            "non_comply": "Does not comply",
            "no_evidence": "No evidence (SME review)",
        }[self.value]


# --------------------------------------------------------------------------- RFP


class Requirement(BaseModel):
    id: str
    section_id: str
    text: str
    priority: Priority


class RfpSection(BaseModel):
    id: str
    number: str | None = None
    title: str
    body: str = ""
    requirements: list[Requirement] = Field(default_factory=list)


class RfpDocument(BaseModel):
    title: str
    source_path: str
    sections: list[RfpSection]

    @property
    def requirements(self) -> list[Requirement]:
        return [r for s in self.sections for r in s.requirements]

    @property
    def answerable_sections(self) -> list[RfpSection]:
        return [s for s in self.sections if s.requirements]


# --------------------------------------------------------------------- knowledge


class Chunk(BaseModel):
    id: str
    doc_id: str
    doc_title: str
    heading: str
    text: str
    source_path: str
    source_type: Literal["product", "security", "past_response", "other"]
    authority: int = Field(description="2 = authoritative, 1 = may be stale")


class Evidence(BaseModel):
    chunk_id: str
    score: float
    text: str
    doc_title: str
    source_type: str
    authority: int


# ------------------------------------------------------------- lead -> writer


class ReviewIssueKind(str, Enum):
    UNCITED = "uncited"
    UNKNOWN_CITATION = "unknown_citation"
    UNSUPPORTED = "unsupported"
    MISSING_REQUIREMENT = "missing_requirement"
    UNCOVERED = "uncovered"
    INCONSISTENT = "inconsistent"
    WRITER_FAILED = "writer_failed"


class ReviewIssue(BaseModel):
    kind: ReviewIssueKind
    section_id: str
    requirement_id: str | None = None
    statement: str | None = None
    chunk_id: str | None = None
    message: str


class SectionTask(BaseModel):
    """The lead's instruction to one writer for one RFP section."""

    task_id: str
    section_id: str
    section_title: str
    requirements: list[Requirement]
    queries: dict[str, list[str]] = Field(
        default_factory=dict, description="requirement id -> search queries"
    )
    guidance: str = ""
    revision: int = 0
    feedback: list[ReviewIssue] = Field(default_factory=list)
    excluded_chunks: list[str] = Field(default_factory=list)
    section_index: int = 0


class Plan(BaseModel):
    rfp_title: str
    tasks: list[SectionTask]
    fallback: bool = False


# ------------------------------------------------------------- writer -> lead


class Statement(BaseModel):
    text: str
    citations: list[str] = Field(default_factory=list)


class RequirementAnswer(BaseModel):
    requirement_id: str
    stance: Stance
    statements: list[Statement] = Field(default_factory=list)


class DraftPayload(BaseModel):
    """Schema the LLM must return for a section draft."""

    answers: list[RequirementAnswer]


class SectionDraft(BaseModel):
    task_id: str
    section_id: str
    revision: int
    writer: str
    answers: list[RequirementAnswer] = Field(default_factory=list)
    evidence: list[Evidence] = Field(default_factory=list)
    status: Literal["ok", "failed"] = "ok"
    error: str | None = None

    def answer_for(self, requirement_id: str) -> RequirementAnswer | None:
        for a in self.answers:
            if a.requirement_id == requirement_id:
                return a
        return None


class SectionReview(BaseModel):
    section_id: str
    revision: int
    issues: list[ReviewIssue] = Field(default_factory=list)

    @property
    def passed(self) -> bool:
        return not self.issues


# ---------------------------------------------------------------------- output


class ComplianceRow(BaseModel):
    requirement_id: str
    section_id: str
    priority: Priority
    requirement: str
    status: ComplianceStatus
    citations: list[str] = Field(default_factory=list)
    note: str = ""


class FinalAnswer(BaseModel):
    requirement: Requirement
    status: ComplianceStatus
    statements: list[Statement]


class FinalSection(BaseModel):
    section_id: str
    title: str
    answers: list[FinalAnswer]


class ExecutiveSummary(BaseModel):
    overview: str
    highlights: list[Statement] = Field(default_factory=list)


class SummaryPayload(BaseModel):
    highlights: list[Statement]


class SourceRef(BaseModel):
    number: int
    chunk_id: str
    doc_title: str
    heading: str
    source_path: str
    source_type: str


class RoundStats(BaseModel):
    round: int
    sections_reviewed: list[str]
    issues_by_kind: dict[str, int]
    sent_back: list[str]


class FinalResponse(BaseModel):
    run_id: str
    rfp_title: str
    rfp_path: str
    provider: str
    model: str
    executive_summary: ExecutiveSummary
    sections: list[FinalSection]
    matrix: list[ComplianceRow]
    sources: list[SourceRef]
    open_items: list[str]
    rounds: list[RoundStats]


class RunResult(BaseModel):
    """Everything a run produced, including intermediate drafts for evaluation."""

    response: FinalResponse
    first_drafts: list[SectionDraft]
    final_drafts: list[SectionDraft]
    reviews: list[list[SectionReview]]
