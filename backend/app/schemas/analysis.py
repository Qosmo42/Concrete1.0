from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    AnalysisCandidateCategory,
    AnalysisCandidateReviewStatus,
    TaskStatus,
)
from app.schemas.common import ReadModel, Sha256


def _aware(value: datetime | None) -> datetime | None:
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)


class AnalysisCandidatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    candidate_id: str = Field(min_length=1, max_length=255)
    title: str = Field(min_length=1, max_length=512)
    content: str = Field(min_length=1, max_length=8_000)
    owner: str | None = Field(default=None, max_length=255)
    due_at: datetime | None = None
    confidence: float = Field(ge=0, le=1)
    source_segment_ids: list[UUID] = Field(min_length=1, max_length=100)

    @field_validator("candidate_id", "title", "content")
    @classmethod
    def non_blank(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("field must not be blank")
        return normalized

    @field_validator("owner", mode="before")
    @classmethod
    def blank_owner_to_none(cls, value: object) -> object:
        if isinstance(value, str):
            normalized = value.strip()
            return normalized or None
        return value

    @field_validator("source_segment_ids")
    @classmethod
    def unique_sources(cls, value: list[UUID]) -> list[UUID]:
        return list(dict.fromkeys(value))


class AnalysisSummaryPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=512)
    overview: str = Field(min_length=1, max_length=20_000)
    key_points: list[AnalysisCandidatePayload] = Field(max_length=100)

    @field_validator("title", "overview")
    @classmethod
    def non_blank(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("field must not be blank")
        return normalized


class MeetingAnalysisPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: AnalysisSummaryPayload
    decisions: list[AnalysisCandidatePayload] = Field(max_length=100)
    action_items: list[AnalysisCandidatePayload] = Field(max_length=100)


class AnalysisCandidateRead(ReadModel):
    id: UUID
    candidate_id: UUID
    item_id: UUID
    vault_id: UUID
    analysis_id: UUID
    category: AnalysisCandidateCategory
    original_title: str
    original_content: str
    original_owner: str | None
    original_due_at: datetime | None
    title: str
    content: str
    text: str
    owner: str | None
    due_at: datetime | None
    confidence: float
    source_segment_ids: list[UUID]
    review_status: AnalysisCandidateReviewStatus
    reviewer_id: UUID | None
    reviewed_at: datetime | None
    version: int
    created_at: datetime
    updated_at: datetime

    @field_validator(
        "original_due_at",
        "due_at",
        "reviewed_at",
        "created_at",
        "updated_at",
    )
    @classmethod
    def restore_candidate_timezone(cls, value: datetime | None) -> datetime | None:
        return _aware(value)


class AnalysisCandidateEditPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)
    title: str | None = Field(default=None, max_length=512)
    content: str | None = Field(default=None, max_length=8_000)
    owner: str | None = Field(default=None, max_length=255)
    due_at: datetime | None = None

    @field_validator("title", "content")
    @classmethod
    def normalize_required_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if not normalized:
            raise ValueError("field must not be blank")
        return normalized

    @field_validator("owner", mode="before")
    @classmethod
    def normalize_optional_owner(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip() or None
        return value

    @model_validator(mode="after")
    def validate_edit_fields(self) -> AnalysisCandidateEditPayload:
        editable = {"title", "content", "owner", "due_at"}
        provided = editable & self.model_fields_set
        if not provided:
            raise ValueError("at least one editable field is required")
        for field_name in ("title", "content"):
            if field_name in provided and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} must not be null")
        return self


class AnalysisCandidateReviewPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)


class AnalysisCandidateMutationRead(AnalysisCandidateRead):
    idempotent_replay: bool = False


class AnalysisCandidateListItem(ReadModel):
    id: UUID
    meeting_id: UUID
    meeting_started_at: datetime
    category: AnalysisCandidateCategory
    title: str
    content: str
    owner: str | None
    due_at: datetime | None
    confidence: float
    review_status: AnalysisCandidateReviewStatus
    version: int
    source_segment_ids: list[UUID]
    updated_at: datetime

    @field_validator("meeting_started_at", "due_at", "updated_at")
    @classmethod
    def restore_list_timezone(cls, value: datetime | None) -> datetime | None:
        return _aware(value)


class AnalysisCandidateListRead(BaseModel):
    items: list[AnalysisCandidateListItem]
    next_cursor: str | None = None


class AnalysisCandidateBatchItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    candidate_id: UUID
    expected_version: int = Field(ge=1)


class AnalysisCandidateBatchPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[AnalysisCandidateBatchItem] = Field(min_length=1, max_length=50)

    @field_validator("items")
    @classmethod
    def unique_candidate_ids(
        cls,
        value: list[AnalysisCandidateBatchItem],
    ) -> list[AnalysisCandidateBatchItem]:
        if len({item.candidate_id for item in value}) != len(value):
            raise ValueError("candidate_id values must be unique")
        return value


class AnalysisCandidateBatchResult(BaseModel):
    candidate_id: UUID
    outcome: Literal["success", "conflict", "failed"]
    review_status: AnalysisCandidateReviewStatus | None = None
    version: int | None = None
    idempotent_replay: bool = False
    error_code: str | None = None
    message: str | None = None


class AnalysisCandidateBatchRead(BaseModel):
    items: list[AnalysisCandidateBatchResult]
    succeeded: int = Field(ge=0)
    conflicted: int = Field(ge=0)
    failed: int = Field(ge=0)


class AnalysisSummaryRead(ReadModel):
    title: str
    overview: str
    key_points: list[AnalysisCandidateRead]


class MeetingAnalysisRead(ReadModel):
    analysis_job_id: UUID
    job_id: UUID
    meeting_id: UUID
    audio_id: UUID
    status: TaskStatus
    transcript_hash: Sha256
    prompt_version: str
    model_provider: str
    model_name: str
    review_status: str | None
    summary: AnalysisSummaryRead | None
    title: str | None
    overall_summary: str | None
    key_points: list[AnalysisCandidateRead]
    decisions: list[AnalysisCandidateRead]
    decision_candidates: list[AnalysisCandidateRead]
    action_items: list[AnalysisCandidateRead]
    action_item_candidates: list[AnalysisCandidateRead]
    error_code: str | None
    error_message: str | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    updated_at: datetime

    @field_validator("created_at", "started_at", "finished_at", "updated_at")
    @classmethod
    def restore_timezone(cls, value: datetime | None) -> datetime | None:
        return _aware(value)


class AnalysisRetryPayload(BaseModel):
    reason: str = Field(default="user_requested", min_length=1, max_length=255)

    @field_validator("reason")
    @classmethod
    def normalize_reason(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("reason must not be blank")
        return normalized


class AnalysisRetryRead(MeetingAnalysisRead):
    idempotent_replay: bool
