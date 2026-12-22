from __future__ import annotations

from typing import TYPE_CHECKING
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import (
    Base,
    CreatedAtMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
)

if TYPE_CHECKING:
    from app.models.processing import ProcessingTask


class Transcript(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    Base,
):
    __tablename__ = "transcripts"
    __table_args__ = (
        sa.UniqueConstraint("job_id", name="uq_transcripts_job_id"),
        sa.Index(
            "ix_transcripts_vault_meeting",
            "vault_id",
            "meeting_id",
            "created_at",
        ),
        sa.CheckConstraint(
            "length(trim(full_text)) > 0",
            name="transcript_full_text_not_blank",
        ),
    )

    meeting_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meetings.id", ondelete="RESTRICT"),
        nullable=False,
    )
    audio_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("audio_files.id", ondelete="RESTRICT"),
        nullable=False,
    )
    job_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("processing_tasks.id", ondelete="RESTRICT"),
        nullable=False,
    )
    full_text: Mapped[str] = mapped_column(sa.Text, nullable=False)
    provider: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    provider_request_id: Mapped[str | None] = mapped_column(
        sa.String(255),
        nullable=True,
    )

    job: Mapped[ProcessingTask] = relationship()
    segments: Mapped[list[TranscriptSegment]] = relationship(
        back_populates="transcript",
        cascade="all, delete-orphan",
        order_by="TranscriptSegment.sequence",
        lazy="selectin",
    )


class TranscriptSegment(
    UUIDPrimaryKeyMixin,
    TimestampMixin,
    Base,
):
    __tablename__ = "transcript_segments"
    __table_args__ = (
        sa.UniqueConstraint(
            "job_id",
            "sequence",
            name="uq_transcript_segments_job_sequence",
        ),
        sa.UniqueConstraint(
            "job_id",
            "provider_segment_id",
            name="uq_transcript_segments_job_provider_segment",
        ),
        sa.CheckConstraint("sequence > 0", name="transcript_segment_sequence_positive"),
        sa.CheckConstraint(
            "start_ms >= 0 AND end_ms > start_ms",
            name="transcript_segment_time_order",
        ),
        sa.CheckConstraint(
            "length(trim(text)) > 0",
            name="transcript_segment_text_not_blank",
        ),
        sa.CheckConstraint(
            "confidence IS NULL OR (confidence >= 0 AND confidence <= 1)",
            name="transcript_segment_confidence_range",
        ),
        sa.Index(
            "ix_transcript_segments_meeting_sequence",
            "meeting_id",
            "sequence",
        ),
    )

    transcript_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("transcripts.id", ondelete="RESTRICT"),
        nullable=False,
    )
    meeting_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meetings.id", ondelete="RESTRICT"),
        nullable=False,
    )
    audio_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("audio_files.id", ondelete="RESTRICT"),
        nullable=False,
    )
    job_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("processing_tasks.id", ondelete="RESTRICT"),
        nullable=False,
    )
    sequence: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    start_ms: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    end_ms: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    speaker: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    text: Mapped[str] = mapped_column(sa.Text, nullable=False)
    confidence: Mapped[float | None] = mapped_column(sa.Float, nullable=True)
    provider: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    provider_segment_id: Mapped[str | None] = mapped_column(
        sa.String(255),
        nullable=True,
    )

    transcript: Mapped[Transcript] = relationship(back_populates="segments")


class JobRetryRequest(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    Base,
):
    __tablename__ = "job_retry_requests"
    __table_args__ = (
        sa.UniqueConstraint(
            "vault_id",
            "idempotency_key",
            name="uq_job_retry_requests_vault_idempotency",
        ),
        sa.Index("ix_job_retry_requests_job", "job_id", "created_at"),
    )

    job_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("processing_tasks.id", ondelete="RESTRICT"),
        nullable=False,
    )
    idempotency_key: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    request_fingerprint: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    reason: Mapped[str] = mapped_column(sa.String(255), nullable=False)


class AsrCallLog(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    CreatedAtMixin,
    Base,
):
    __tablename__ = "asr_call_logs"
    __table_args__ = (
        sa.CheckConstraint(
            "operation IN ('submit', 'status', 'result')",
            name="asr_call_operation",
        ),
        sa.CheckConstraint(
            "outcome IN ('success', 'failure')",
            name="asr_call_outcome",
        ),
        sa.CheckConstraint(
            "duration_ms IS NULL OR duration_ms >= 0",
            name="asr_call_duration_nonnegative",
        ),
        sa.Index("ix_asr_call_logs_job_created", "job_id", "created_at"),
    )

    job_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("processing_tasks.id", ondelete="RESTRICT"),
        nullable=False,
    )
    operation: Mapped[str] = mapped_column(sa.String(16), nullable=False)
    provider: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    provider_job_id: Mapped[str | None] = mapped_column(
        sa.String(255),
        nullable=True,
    )
    request_id: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(sa.BigInteger, nullable=True)
    outcome: Mapped[str] = mapped_column(sa.String(16), nullable=False)
    error_code: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
