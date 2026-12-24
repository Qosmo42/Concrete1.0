"""Structured Pydantic schemas for CrewAI tasks and service outputs."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class ClassificationOutput(BaseModel):
    """Structured intent classification produced by HR Request Classifier."""

    category: Literal["policy", "data", "mixed", "unsupported"]
    needs_policy_rag: bool = False
    needs_hr_data: bool = False
    requested_operation: str = Field(default="general_hr")
    policy_ids: list[str] = Field(default_factory=list)
    rationale: str = Field(default="")


class HandbookCitation(BaseModel):
    """Verified handbook citation metadata from retrieved RAG evidence."""

    document_id: str
    document_title: str
    document_version: str
    effective_date: str
    chapter_number: str
    chapter_title: str
    section_title: str
    policy_id: str
    page_number: int
    pdf_page_index: int
    printed_page_number: int | None = None
    source_file: str
    access_tier: Literal["ALL", "MGR", "HR"]
    excerpt: str = ""


class PolicyResearchOutput(BaseModel):
    """Structured output produced by HR Policy Researcher."""

    summary: str
    evidence_found: bool = False
    citations: list[HandbookCitation] = Field(default_factory=list)
    insufficient_evidence_reason: str = ""


class DatabaseSourceCitation(BaseModel):
    """Structured citation describing an authorized database query."""

    kind: Literal["database"] = "database"
    source: str = "Deccan HR sample database (snapshot 2026-12-07)"
    tables: list[str]
    scope: str
    record_period: list[str] = Field(default_factory=list)
    record_count: int = 0


class DataAnalysisOutput(BaseModel):
    """Structured output produced by HR Data Analyst."""

    summary: str
    sources: list[DatabaseSourceCitation] = Field(default_factory=list)
    queried_tables: list[str] = Field(default_factory=list)
    data_available: bool = True
    unavailable_reason: str = ""


class CoordinatedResponseOutput(BaseModel):
    """Structured synthesis produced by HR Response Coordinator."""

    answer: str
    policy_section: str = ""
    data_section: str = ""
    handbook_citations: list[HandbookCitation] = Field(default_factory=list)
    database_sources: list[DatabaseSourceCitation] = Field(default_factory=list)
    uncertainty_notes: list[str] = Field(default_factory=list)


class ValidatedResponseOutput(BaseModel):
    """Final validation verdict produced by HR Response Validator."""

    approved: bool
    final_answer: str
    handbook_citations: list[HandbookCitation] = Field(default_factory=list)
    database_sources: list[DatabaseSourceCitation] = Field(default_factory=list)
    validation_errors: list[str] = Field(default_factory=list)


class AssistantResponse(BaseModel):
    """Predictable response returned by AssistantService to API/UI callers."""

    allowed: bool
    decision: Literal["allowed", "blocked", "refused", "unsupported", "error"]
    category: str
    answer: str
    sources: list[dict[str, Any]] = Field(default_factory=list)
    validation_errors: list[str] = Field(default_factory=list)
