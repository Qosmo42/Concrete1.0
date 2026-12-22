from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.enums import (
    CaptureState,
    Classification,
    IngestStatus,
    SourceType,
    SyncState,
    TaskStatus,
    TaskType,
)
from app.schemas.audio import AudioFileRead
from app.schemas.common import ReadModel


class ParticipantRef(BaseModel):
    speaker_label: str = Field(
        min_length=3,
        max_length=128,
        pattern=r"^(speaker|unknown)_[A-Za-z0-9-]+$",
        description="匿名说话人标签，不得写人物姓名。",
    )
    person_id: UUID | None = None
    confirmed_by_owner: bool = False


class MeetingCreate(BaseModel):
    project_id: UUID | None = None
    source_type: SourceType = SourceType.MEETING
    started_at: datetime
    ended_at: datetime | None = None
    source_timezone: str = Field(min_length=1, max_length=64)
    classification: Classification | None = None
    capture_device_id: str = Field(min_length=1, max_length=255)
    client_version: str = Field(min_length=1, max_length=64)
    participants: list[ParticipantRef] = Field(default_factory=list, max_length=256)

    @model_validator(mode="after")
    def validate_times_and_timezone(self) -> MeetingCreate:
        if self.started_at.tzinfo is None:
            raise ValueError("started_at must include a timezone offset")
        if self.ended_at is not None:
            if self.ended_at.tzinfo is None:
                raise ValueError("ended_at must include a timezone offset")
            if self.ended_at < self.started_at:
                raise ValueError("ended_at must not be earlier than started_at")
        try:
            ZoneInfo(self.source_timezone)
        except ZoneInfoNotFoundError as exc:
            raise ValueError("source_timezone must be a valid IANA timezone") from exc
        return self


class MeetingSeal(BaseModel):
    ended_at: datetime

    @field_validator("ended_at")
    @classmethod
    def validate_ended_at_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            raise ValueError("ended_at must include a timezone offset")
        return value


class MeetingRead(ReadModel):
    id: UUID
    vault_id: UUID
    project_id: UUID | None
    source_type: SourceType
    started_at: datetime
    ended_at: datetime | None
    source_timezone: str
    classification: Classification
    capture_device_id: str
    client_version: str
    participant_refs: list[dict[str, Any]]
    capture_state: CaptureState
    sync_state: SyncState
    ingest_status: IngestStatus
    audio_files: list[AudioFileRead] = Field(default_factory=list)
    row_version: int
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def restore_source_timezone(self) -> MeetingRead:
        source_zone = ZoneInfo(self.source_timezone)
        if self.started_at.tzinfo is None:
            self.started_at = self.started_at.replace(tzinfo=source_zone)
        if self.ended_at is not None and self.ended_at.tzinfo is None:
            self.ended_at = self.ended_at.replace(tzinfo=source_zone)
        if self.created_at.tzinfo is None:
            self.created_at = self.created_at.replace(tzinfo=UTC)
        if self.updated_at.tzinfo is None:
            self.updated_at = self.updated_at.replace(tzinfo=UTC)
        return self


class LatestTaskStatus(ReadModel):
    task_id: UUID
    task_type: TaskType
    status: TaskStatus
    progress: int


class MeetingListItem(ReadModel):
    id: UUID
    project_id: UUID | None
    source_type: SourceType
    started_at: datetime
    ended_at: datetime | None
    source_timezone: str
    classification: Classification
    capture_state: CaptureState
    sync_state: SyncState
    ingest_status: IngestStatus
    display_status: str
    audio_count: int = Field(ge=0)
    latest_task: LatestTaskStatus | None = None
    requires_review: bool
    row_version: int
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def restore_list_timezones(self) -> MeetingListItem:
        source_zone = ZoneInfo(self.source_timezone)
        if self.started_at.tzinfo is None:
            self.started_at = self.started_at.replace(tzinfo=source_zone)
        if self.ended_at is not None and self.ended_at.tzinfo is None:
            self.ended_at = self.ended_at.replace(tzinfo=source_zone)
        if self.created_at.tzinfo is None:
            self.created_at = self.created_at.replace(tzinfo=UTC)
        if self.updated_at.tzinfo is None:
            self.updated_at = self.updated_at.replace(tzinfo=UTC)
        return self


class MeetingListRead(BaseModel):
    items: list[MeetingListItem]
    next_cursor: str | None = None


class MeetingStatusRead(BaseModel):
    meeting_id: UUID
    capture_state: CaptureState
    sync_state: SyncState
    ingest_status: IngestStatus
    display_status: str
    latest_task: LatestTaskStatus | None = None
    requires_review: bool
    row_version: int
    updated_at: datetime
