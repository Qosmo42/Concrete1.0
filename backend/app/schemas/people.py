from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.enums import Classification
from app.schemas.common import ReadModel


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None


class PersonCreate(BaseModel):
    display_name: str = Field(min_length=1, max_length=255)
    organization: str | None = Field(default=None, max_length=255)
    title: str | None = Field(default=None, max_length=255)
    notes: str | None = Field(default=None, max_length=10_000)
    project_id: UUID | None = None
    classification: Classification | None = None

    @field_validator("display_name")
    @classmethod
    def normalize_display_name(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("display_name must not be blank")
        return normalized

    @field_validator("organization", "title", "notes")
    @classmethod
    def normalize_optional_text(cls, value: str | None) -> str | None:
        return _strip_optional(value)


class PersonPatch(BaseModel):
    expected_version: int = Field(ge=1)
    display_name: str | None = Field(default=None, min_length=1, max_length=255)
    organization: str | None = Field(default=None, max_length=255)
    title: str | None = Field(default=None, max_length=255)
    notes: str | None = Field(default=None, max_length=10_000)
    project_id: UUID | None = None
    classification: Classification | None = None

    @field_validator("display_name")
    @classmethod
    def normalize_display_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if not normalized:
            raise ValueError("display_name must not be blank")
        return normalized

    @field_validator("organization", "title", "notes")
    @classmethod
    def normalize_optional_text(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @model_validator(mode="after")
    def require_mutation(self) -> PersonPatch:
        if self.model_fields_set == {"expected_version"}:
            raise ValueError("at least one person field must be supplied")
        if "display_name" in self.model_fields_set and self.display_name is None:
            raise ValueError("display_name cannot be null")
        if "classification" in self.model_fields_set and self.classification is None:
            raise ValueError("classification cannot be null")
        return self


class PersonRead(ReadModel):
    id: UUID
    display_name: str
    organization: str | None
    title: str | None
    notes: str | None
    project_id: UUID | None
    classification: Classification
    row_version: int
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None

    @field_validator("created_at", "updated_at", "deleted_at")
    @classmethod
    def restore_timestamp_timezone(cls, value: datetime | None) -> datetime | None:
        if value is not None and value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value


class PersonListRead(BaseModel):
    items: list[PersonRead]
    next_cursor: str | None = None


class PersonAppearanceRead(BaseModel):
    meeting_id: UUID
    meeting_started_at: datetime
    speaker_label: str
    project_id: UUID | None
    classification: Classification
    accessible: Literal[True] = True
    segment_count: int = Field(ge=1)
    total_duration_ms: int = Field(ge=1)
    first_appeared_at_ms: int = Field(ge=0)
    last_appeared_at_ms: int = Field(gt=0)
    sample_segment_id: UUID


class PersonAppearanceListRead(BaseModel):
    items: list[PersonAppearanceRead]
    next_cursor: str | None = None


class PersonDetailRead(PersonRead):
    meeting_count: int = Field(ge=0)
    segment_count: int = Field(ge=0)
    first_appeared_at: datetime | None = None
    last_appeared_at: datetime | None = None
    recent_meetings: list[PersonAppearanceRead] = Field(default_factory=list)


class SpeakerSummaryRead(BaseModel):
    speaker_label: str
    person_id: UUID | None = None
    person_display_name: str | None = None
    identity_status: Literal["unconfirmed", "confirmed"]
    segment_count: int = Field(ge=1)
    total_duration_ms: int = Field(ge=1)
    first_appeared_at_ms: int = Field(ge=0)
    last_appeared_at_ms: int = Field(gt=0)
    sample_segment_id: UUID
    version: int = Field(ge=1)


class MeetingSpeakersRead(BaseModel):
    speaker_data_status: Literal["available", "unavailable"]
    items: list[SpeakerSummaryRead]


class SpeakerIdentityConfirm(BaseModel):
    person_id: UUID
    expected_version: int = Field(ge=1)


class SpeakerIdentityUnbind(BaseModel):
    expected_version: int = Field(ge=1)
