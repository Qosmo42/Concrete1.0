from __future__ import annotations

import hashlib
from datetime import UTC, datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.models.enums import TaskStatus, TaskType
from app.models.processing import ProcessingTask
from app.models.transcription import TranscriptSegment
from app.schemas.common import ReadModel


def _aware(value: datetime | None) -> datetime | None:
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)


class JobRead(ReadModel):
    id: UUID
    job_id: UUID
    job_type: TaskType
    meeting_id: UUID
    audio_id: UUID
    status: TaskStatus
    attempt_count: int
    max_attempts: int
    next_retry_at: datetime | None
    error_code: str | None
    error_message: str | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    updated_at: datetime

    @field_validator(
        "next_retry_at",
        "created_at",
        "started_at",
        "finished_at",
        "updated_at",
    )
    @classmethod
    def restore_timezone(cls, value: datetime | None) -> datetime | None:
        return _aware(value)

    @classmethod
    def from_task(cls, task: ProcessingTask) -> JobRead:
        if task.meeting_id is None or task.audio_id is None:
            raise ValueError("transcription job is missing meeting/audio association")
        return cls(
            id=task.id,
            job_id=task.id,
            job_type=task.task_type,
            meeting_id=task.meeting_id,
            audio_id=task.audio_id,
            status=task.status,
            attempt_count=task.attempt_count,
            max_attempts=task.max_attempts,
            next_retry_at=task.next_retry_at,
            error_code=task.error_code,
            error_message=task.error_message,
            created_at=task.created_at,
            started_at=task.started_at,
            finished_at=task.finished_at,
            updated_at=task.updated_at,
        )


class JobEnvelope(ReadModel):
    job: JobRead


class JobRetryRequest(BaseModel):
    reason: str = Field(default="user_requested", min_length=1, max_length=255)


class JobRetryRead(ReadModel):
    job: JobRead
    idempotent_replay: bool


class TranscriptSegmentRead(ReadModel):
    segment_id: UUID
    meeting_id: UUID
    audio_id: UUID
    job_id: UUID
    sequence: int
    start_ms: int
    end_ms: int
    speaker: str | None
    text: str
    confidence: float | None
    source_content_hash: str

    @classmethod
    def from_segment(cls, segment: TranscriptSegment) -> TranscriptSegmentRead:
        return cls(
            segment_id=segment.id,
            meeting_id=segment.meeting_id,
            audio_id=segment.audio_id,
            job_id=segment.job_id,
            sequence=segment.sequence,
            start_ms=segment.start_ms,
            end_ms=segment.end_ms,
            speaker=segment.speaker,
            text=segment.text,
            confidence=segment.confidence,
            source_content_hash=hashlib.sha256(segment.text.encode("utf-8")).hexdigest(),
        )


class TranscriptRead(ReadModel):
    meeting_id: UUID
    audio_id: UUID | None
    job_id: UUID | None
    status: TaskStatus | None
    full_text: str | None
    segments: list[TranscriptSegmentRead]
    error_code: str | None = None
    error_message: str | None = None
