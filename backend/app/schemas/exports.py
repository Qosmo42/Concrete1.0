from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator

from app.models.enums import Classification, ExportFormat, ExportScopeType, ExportStatus
from app.schemas.common import ReadModel


class ExportScope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scope_type: ExportScopeType
    meeting_id: UUID | None = None
    project_id: UUID | None = None
    person_id: UUID | None = None
    knowledge_object_ids: list[UUID] = Field(default_factory=list, max_length=1000)
    started_at: datetime | None = None
    ended_at: datetime | None = None

    @model_validator(mode="after")
    def validate_scope(self) -> ExportScope:
        populated = {
            "meeting": self.meeting_id is not None,
            "project": self.project_id is not None,
            "person": self.person_id is not None,
            "knowledge": bool(self.knowledge_object_ids),
            "time_range": self.started_at is not None and self.ended_at is not None,
        }
        if not populated[self.scope_type.value] or sum(populated.values()) != 1:
            raise ValueError("scope fields must match scope_type exactly")
        if self.scope_type == ExportScopeType.TIME_RANGE:
            assert self.started_at is not None and self.ended_at is not None
            if self.started_at.tzinfo is None or self.ended_at.tzinfo is None:
                raise ValueError("time range values must include a timezone")
            if self.ended_at <= self.started_at:
                raise ValueError("ended_at must be later than started_at")
        return self


class ExportPreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scope: ExportScope
    include_audio: bool = False


class ExportCreateRequest(ExportPreviewRequest):
    export_format: ExportFormat
    password: SecretStr = Field(min_length=12, max_length=1024)
    confirm_l3: bool = False


class ExportPreviewRead(BaseModel):
    scope_type: ExportScopeType
    item_counts: dict[str, int]
    classification_counts: dict[str, int]
    classification_max: Classification
    sensitive_risks: list[str]
    contains_l3: bool
    l3_export_allowed: bool
    requires_l3_confirmation: bool


class ExportRead(ReadModel):
    id: UUID
    scope_type: ExportScopeType
    export_format: ExportFormat
    status: ExportStatus
    item_counts: dict[str, int]
    classification_counts: dict[str, int]
    classification_max: Classification
    sensitive_risks: list[str]
    include_audio: bool
    contains_l3: bool
    encrypted: bool
    filename: str | None
    package_sha256: str | None
    size_bytes: int | None
    attempt_count: int
    error_code: str | None
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None
    idempotent_replay: bool = False


class ExportListRead(BaseModel):
    items: list[ExportRead]
    next_cursor: str | None = None


class ExportDeleteRead(BaseModel):
    id: UUID
    status: ExportStatus
    deleted_at: datetime
