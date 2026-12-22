from __future__ import annotations

from datetime import datetime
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
from app.models.enums import AssetKind, UploadStatus, enum_type

if TYPE_CHECKING:
    from app.models.meeting import Meeting
    from app.models.processing import ProcessingTask


class UploadSession(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "upload_sessions"
    __table_args__ = (
        sa.UniqueConstraint(
            "vault_id",
            "idempotency_key",
            name="uq_upload_sessions_vault_idempotency",
        ),
        sa.CheckConstraint(
            "expected_part_count > 0",
            name="upload_expected_part_count_positive",
        ),
        sa.CheckConstraint(
            "expected_size_bytes >= 0",
            name="upload_expected_size_nonnegative",
        ),
        sa.CheckConstraint(
            (
                "status <> 'frozen' OR "
                "(manifest_sha256 IS NOT NULL AND object_version_id IS NOT NULL "
                "AND frozen_at IS NOT NULL)"
            ),
            name="frozen_upload_has_manifest_and_version",
        ),
        sa.Index("ix_upload_sessions_meeting_status", "meeting_id", "status"),
        sa.Index("ix_upload_sessions_vault_status", "vault_id", "status"),
    )

    meeting_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meetings.id", ondelete="RESTRICT"),
        nullable=False,
    )
    asset_kind: Mapped[AssetKind] = mapped_column(
        enum_type(AssetKind, name="asset_kind"),
        nullable=False,
    )
    status: Mapped[UploadStatus] = mapped_column(
        enum_type(UploadStatus, name="upload_status"),
        nullable=False,
        default=UploadStatus.OPEN,
        server_default=UploadStatus.OPEN.value,
    )
    expected_part_count: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    expected_size_bytes: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    expected_ciphertext_sha256: Mapped[str] = mapped_column(
        sa.String(64),
        nullable=False,
    )
    object_key: Mapped[str] = mapped_column(sa.String(1024), nullable=False)
    object_version_id: Mapped[str | None] = mapped_column(
        sa.String(255),
        nullable=True,
    )
    manifest_sha256: Mapped[str | None] = mapped_column(
        sa.String(64),
        nullable=True,
    )
    idempotency_key: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    created_by: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    frozen_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )

    meeting: Mapped[Meeting] = relationship(back_populates="uploads")
    parts: Mapped[list[UploadPart]] = relationship(
        back_populates="upload_session",
        lazy="selectin",
    )
    processing_tasks: Mapped[list[ProcessingTask]] = relationship(
        back_populates="input_upload",
        lazy="selectin",
    )


class UploadPart(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    Base,
):
    __tablename__ = "upload_parts"
    __table_args__ = (
        sa.UniqueConstraint(
            "upload_id",
            "part_number",
            name="uq_upload_parts_upload_part_number",
        ),
        sa.CheckConstraint("part_number > 0", name="upload_part_number_positive"),
        sa.CheckConstraint("size_bytes >= 0", name="upload_part_size_nonnegative"),
        sa.Index("ix_upload_parts_vault_upload", "vault_id", "upload_id"),
    )

    upload_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("upload_sessions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    part_number: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    size_bytes: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    sha256: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    etag: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=False,
        server_default=sa.func.now(),
    )

    upload_session: Mapped[UploadSession] = relationship(back_populates="parts")
