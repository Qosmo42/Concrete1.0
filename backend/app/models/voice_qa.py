from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, VaultScopedMixin
from app.db.types import json_type
from app.models.enums import (
    Classification,
    ProviderPolicy,
    VoiceQaSessionStatus,
    VoiceQaTurnStatus,
    enum_type,
)

if TYPE_CHECKING:
    from app.models.processing import ProcessingTask


class VoiceQaSession(UUIDPrimaryKeyMixin, VaultScopedMixin, TimestampMixin, Base):
    __tablename__ = "voice_qa_sessions"
    __table_args__ = (
        sa.Index("ix_voice_qa_sessions_scope", "vault_id", "project_id", "meeting_id"),
        sa.Index("ix_voice_qa_sessions_actor_created", "created_by", "created_at"),
    )

    project_id: Mapped[UUID | None] = mapped_column(sa.Uuid(as_uuid=True), nullable=True)
    meeting_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meetings.id", ondelete="RESTRICT"),
        nullable=True,
    )
    created_by: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    status: Mapped[VoiceQaSessionStatus] = mapped_column(
        enum_type(VoiceQaSessionStatus, name="voice_qa_session_status"),
        nullable=False,
        default=VoiceQaSessionStatus.ACTIVE,
        server_default=VoiceQaSessionStatus.ACTIVE.value,
    )
    provider_policy: Mapped[ProviderPolicy] = mapped_column(
        enum_type(ProviderPolicy, name="provider_policy"),
        nullable=False,
    )
    classification_max: Mapped[Classification] = mapped_column(
        enum_type(Classification, name="classification"),
        nullable=False,
    )
    external_mode: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    authorization_profile_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("project_authorization_profiles.id", ondelete="RESTRICT"),
        nullable=True,
    )
    authorization_profile_version: Mapped[int | None] = mapped_column(sa.Integer, nullable=True)
    requires_confirmation: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    ended_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)

    turns: Mapped[list[VoiceQaTurn]] = relationship(
        back_populates="voice_session",
        order_by="VoiceQaTurn.sequence",
        lazy="selectin",
    )


class VoiceQaTurn(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "voice_qa_turns"
    __table_args__ = (
        sa.UniqueConstraint("session_id", "sequence", name="uq_voice_qa_turn_session_sequence"),
        sa.UniqueConstraint(
            "session_id", "idempotency_key", name="uq_voice_qa_turn_session_idempotency"
        ),
        sa.CheckConstraint("sequence > 0", name="voice_qa_turn_sequence_positive"),
        sa.CheckConstraint(
            "question_duration_ms > 0 AND question_duration_ms <= 60000",
            name="voice_qa_question_duration_range",
        ),
        sa.CheckConstraint(
            "length(question_audio_sha256) = 64", name="voice_qa_question_audio_sha256"
        ),
        sa.CheckConstraint(
            "answer_audio_sha256 IS NULL OR length(answer_audio_sha256) = 64",
            name="voice_qa_answer_audio_sha256",
        ),
        sa.Index("ix_voice_qa_turns_session_created", "session_id", "created_at"),
        sa.Index("ix_voice_qa_turns_status_created", "status", "created_at"),
    )

    session_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("voice_qa_sessions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    sequence: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    status: Mapped[VoiceQaTurnStatus] = mapped_column(
        enum_type(VoiceQaTurnStatus, name="voice_qa_turn_status"),
        nullable=False,
        default=VoiceQaTurnStatus.RECORDED,
        server_default=VoiceQaTurnStatus.RECORDED.value,
    )
    idempotency_key: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    client_version: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    question_audio_ref: Mapped[str] = mapped_column(sa.String(1024), nullable=False)
    question_audio_sha256: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    question_duration_ms: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    question_text_sha256: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    asr_completed_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True), nullable=True
    )
    asr_provider: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    asr_model: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    asr_provider_job_id: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    asr_request_id: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    qa_mode: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    citation_count: Mapped[int] = mapped_column(
        sa.Integer, nullable=False, default=0, server_default=sa.text("0")
    )
    citation_refs: Mapped[list[dict[str, Any]]] = mapped_column(
        json_type(), nullable=False, default=list, server_default=sa.text("'[]'")
    )
    recent_context_refs: Mapped[list[dict[str, Any]]] = mapped_column(
        json_type(), nullable=False, default=list, server_default=sa.text("'[]'")
    )
    answer_text_sha256: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    answer_text_ref: Mapped[str | None] = mapped_column(sa.String(1024), nullable=True)
    no_reliable_knowledge: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    qa_completed_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True), nullable=True
    )
    answer_audio_ref: Mapped[str | None] = mapped_column(sa.String(1024), nullable=True)
    answer_audio_sha256: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    answer_duration_ms: Mapped[int | None] = mapped_column(sa.BigInteger, nullable=True)
    answer_content_type: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    tts_provider: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    tts_model: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    tts_voice: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    tts_request_id: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    error_code: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    retryable: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    requires_confirmation: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    processing_task_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("processing_tasks.id", ondelete="RESTRICT"),
        nullable=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)

    voice_session: Mapped[VoiceQaSession] = relationship(back_populates="turns")
    processing_task: Mapped[ProcessingTask | None] = relationship()
