from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from pydantic import field_validator

from app.models.enums import TaskStatus, TaskType
from app.schemas.common import ReadModel


class AudioFileRead(ReadModel):
    id: UUID
    meeting_id: UUID
    original_filename: str
    content_type: str
    size_bytes: int
    duration_ms: int | None
    sha256: str
    created_at: datetime

    @field_validator("created_at")
    @classmethod
    def restore_created_at_timezone(cls, value: datetime) -> datetime:
        return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


class TranscriptionTaskRead(ReadModel):
    id: UUID
    task_type: TaskType
    status: TaskStatus


class AudioUploadRead(ReadModel):
    audio: AudioFileRead
    transcription_task: TranscriptionTaskRead
    idempotent_replay: bool
