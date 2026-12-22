from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.enums import (
    CaptureState,
    Classification,
    IngestStatus,
    SyncState,
    TaskStatus,
    TaskType,
)
from app.schemas.meeting import LatestTaskStatus


class DashboardMeeting(BaseModel):
    id: UUID
    meeting_id: UUID
    started_at: datetime
    ended_at: datetime | None
    capture_state: CaptureState
    sync_state: SyncState
    ingest_status: IngestStatus
    classification: Classification
    audio_count: int = Field(ge=0)
    latest_task: LatestTaskStatus | None = None
    pending_review_count: int = Field(ge=0)
    knowledge_count: int = Field(ge=0)


class DashboardTask(BaseModel):
    task_id: UUID
    meeting_id: UUID
    task_type: TaskType
    status: TaskStatus
    progress: int
    created_at: datetime
    finished_at: datetime | None
    error_code: str | None = None
    error_summary: str | None = None


class DashboardAlert(BaseModel):
    type: str
    count: int = Field(ge=1)
    severity: Literal["info", "warning", "error"]
    target_page: str
    filters: dict[str, Any] = Field(default_factory=dict)


class DashboardReminder(BaseModel):
    key: str
    count: int = Field(ge=1)
    target: str


class DashboardRead(BaseModel):
    # Compatibility fields consumed by the current desktop dashboard.
    recording_status: Literal["idle", "recording"]
    pending_reviews: int = Field(ge=0)
    formal_knowledge_count: int = Field(ge=0)
    pending_index: int = Field(ge=0)
    index_failed: int = Field(ge=0)
    transcription_failed: int = Field(ge=0)
    analysis_failed: int = Field(ge=0)
    failed_tasks: int = Field(ge=0)
    has_active_tasks: bool
    reminders: list[DashboardReminder]

    # Detailed counters retained for existing API clients and diagnostics.
    meeting_count: int = Field(ge=0)
    recent_meetings: list[DashboardMeeting]
    recording_meeting_count: int = Field(ge=0)
    processing_meeting_count: int = Field(ge=0)
    failed_meeting_count: int = Field(ge=0)
    pending_candidate_count: int = Field(ge=0)
    approved_candidate_count: int = Field(ge=0)
    knowledge_object_count: int = Field(ge=0)
    waiting_index_count: int = Field(ge=0)
    indexing_count: int = Field(ge=0)
    index_failed_count: int = Field(ge=0)
    recent_failed_tasks: list[DashboardTask]
    recent_succeeded_tasks: list[DashboardTask]
    requires_user_action: bool
    alerts: list[DashboardAlert]
