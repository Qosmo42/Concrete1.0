from __future__ import annotations

from typing import TYPE_CHECKING
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import (
    Base,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    VersionedMixin,
)

if TYPE_CHECKING:
    from app.models.meeting import Meeting


class AudioFile(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "audio_files"
    __table_args__ = (
        sa.UniqueConstraint(
            "vault_id",
            "idempotency_key",
            name="uq_audio_files_vault_idempotency",
        ),
        sa.UniqueConstraint(
            "storage_path",
            name="uq_audio_files_storage_path",
        ),
        sa.CheckConstraint("size_bytes > 0", name="audio_file_size_positive"),
        sa.CheckConstraint(
            "size_bytes <= 524288000",
            name="audio_file_size_within_limit",
        ),
        sa.CheckConstraint(
            "content_type = 'audio/wav'",
            name="audio_file_content_type_wav",
        ),
        sa.Index(
            "ix_audio_files_vault_meeting_created",
            "vault_id",
            "meeting_id",
            "created_at",
        ),
    )

    meeting_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meetings.id", ondelete="RESTRICT"),
        nullable=False,
    )
    original_filename: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    stored_filename: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    storage_path: Mapped[str] = mapped_column(sa.String(1024), nullable=False)
    content_type: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    size_bytes: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    duration_ms: Mapped[int | None] = mapped_column(sa.BigInteger, nullable=True)
    sha256: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    created_by: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    transcription_task_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("processing_tasks.id", ondelete="RESTRICT"),
        nullable=False,
        unique=True,
    )

    meeting: Mapped[Meeting] = relationship(back_populates="audio_files")
