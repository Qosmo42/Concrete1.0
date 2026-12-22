from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.enums import (
    ProviderPolicy,
    ResultKind,
    ResultStatus,
    TaskStatus,
    TaskType,
)
from app.schemas.common import OpaqueRef, ReadModel, Sha256, SourceCitation


class ProcessingTaskCreate(BaseModel):
    task_type: TaskType
    meeting_id: UUID | None = None
    input_upload_id: UUID | None = None
    input_artifact_ref: OpaqueRef | None = None
    input_snapshot_hash: Sha256 | None = None
    authorization_decision_id: UUID
    provider_policy: ProviderPolicy = ProviderPolicy.PRIVATE_ONLY
    operations: list[TaskType] = Field(default_factory=list, max_length=16)
    metadata: dict[str, Any] = Field(default_factory=dict)
    priority: int = Field(default=0, ge=-100, le=100)
    max_attempts: int = Field(default=3, ge=1, le=20)

    @model_validator(mode="after")
    def validate_input(self) -> ProcessingTaskCreate:
        if not any((self.meeting_id, self.input_upload_id, self.input_artifact_ref)):
            raise ValueError(
                "meeting_id, input_upload_id, or input_artifact_ref is required"
            )
        if self.input_artifact_ref and self.input_snapshot_hash is None:
            raise ValueError("input_snapshot_hash is required with input_artifact_ref")
        return self


class ProcessingTaskRead(ReadModel):
    id: UUID
    vault_id: UUID
    task_type: TaskType
    status: TaskStatus
    meeting_id: UUID | None
    audio_id: UUID | None
    input_upload_id: UUID | None
    input_artifact_ref: str | None
    input_snapshot_hash: str
    authorization_decision_id: UUID
    requested_by: UUID
    provider_policy: ProviderPolicy
    task_metadata: dict[str, Any]
    priority: int
    progress: int
    attempt: int
    attempt_count: int
    max_attempts: int
    available_at: datetime
    next_retry_at: datetime | None
    lease_owner: str | None
    lease_expires_at: datetime | None
    heartbeat_at: datetime | None
    started_at: datetime | None
    finished_at: datetime | None
    cancel_requested_at: datetime | None
    error_code: str | None
    error_message: str | None
    error_details: dict[str, Any]
    row_version: int
    created_at: datetime
    updated_at: datetime


class ProcessingTaskListItem(ReadModel):
    id: UUID
    task_type: TaskType
    status: TaskStatus
    progress: int
    meeting_id: UUID
    project_id: UUID | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    attempt_count: int
    max_attempts: int
    error_code: str | None
    error_summary: str | None
    can_retry: bool
    can_cancel: bool


class ProcessingTaskListRead(BaseModel):
    items: list[ProcessingTaskListItem]
    next_cursor: str | None = None


class TaskFailureRequest(BaseModel):
    error_code: str = Field(min_length=1, max_length=128)
    message: str = Field(min_length=1, max_length=1024)
    failed_step: str | None = Field(default=None, max_length=128)
    retryable: bool = False
    partial_side_effects: list[str] = Field(default_factory=list, max_length=64)
    recovery_hint: str | None = Field(default=None, max_length=512)


class TaskClaimRequest(BaseModel):
    lease_seconds: int = Field(default=300, ge=30, le=3600)


class ProcessingResultCreate(BaseModel):
    kind: ResultKind
    status: ResultStatus | None = None
    schema_version: str = Field(default="1.0", min_length=1, max_length=32)
    artifact_ref: OpaqueRef
    artifact_version_id: str | None = Field(default=None, max_length=255)
    ciphertext_sha256: Sha256
    artifact_size_bytes: int = Field(ge=0)
    encryption_algorithm: str = Field(
        default="XChaCha20-Poly1305",
        min_length=1,
        max_length=64,
    )
    source_citations: list[SourceCitation] = Field(default_factory=list, max_length=512)
    overall_confidence: float | None = Field(default=None, ge=0, le=1)
    requires_review: bool = True
    ai_generated_fields: list[str] = Field(default_factory=list, max_length=256)
    model_provider: str | None = Field(default=None, max_length=128)
    model_name: str | None = Field(default=None, max_length=255)
    prompt_version: str | None = Field(default=None, max_length=64)

    @model_validator(mode="after")
    def choose_initial_status(self) -> ProcessingResultCreate:
        if self.kind in {ResultKind.KNOWLEDGE_CANDIDATES, ResultKind.ANSWER}:
            if not self.requires_review:
                raise ValueError("knowledge candidates and answers require review")
        if (
            self.overall_confidence is not None
            and self.overall_confidence < 0.8
            and not self.requires_review
        ):
            raise ValueError("low-confidence results require review")
        if self.status is None:
            self.status = (
                ResultStatus.NEEDS_REVIEW
                if self.requires_review
                else ResultStatus.APPROVED
            )
        if self.requires_review and self.status == ResultStatus.APPROVED:
            raise ValueError("a review-required result cannot start as approved")
        if self.status in {ResultStatus.REJECTED, ResultStatus.SUPERSEDED}:
            raise ValueError("a new result cannot start rejected or superseded")
        return self


class ProcessingResultRead(ReadModel):
    id: UUID
    vault_id: UUID
    task_id: UUID
    kind: ResultKind
    status: ResultStatus
    schema_version: str
    artifact_ref: str
    artifact_version_id: str | None
    ciphertext_sha256: str
    artifact_size_bytes: int
    encryption_algorithm: str
    source_citations: list[dict[str, Any]]
    overall_confidence: float | None
    requires_review: bool
    ai_generated_fields: list[str]
    model_provider: str | None
    model_name: str | None
    prompt_version: str | None
    reviewed_at: datetime | None
    reviewed_by: UUID | None
    row_version: int
    created_at: datetime
    updated_at: datetime
