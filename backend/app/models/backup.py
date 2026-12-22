from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, VaultScopedMixin
from app.db.types import json_type
from app.models.enums import BackupStatus, enum_type


class BackupRecord(UUIDPrimaryKeyMixin, VaultScopedMixin, TimestampMixin, Base):
    __tablename__ = "backup_records"
    __table_args__ = (
        sa.UniqueConstraint("vault_id", "filename", name="uq_backup_records_filename"),
        sa.CheckConstraint("size_bytes > 0", name="backup_size_positive"),
        sa.CheckConstraint("length(package_sha256) = 64", name="backup_package_sha256"),
        sa.Index("ix_backup_records_vault_created", "vault_id", "created_at", "id"),
    )

    filename: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    status: Mapped[BackupStatus] = mapped_column(
        enum_type(BackupStatus, name="backup_status", length=8),
        nullable=False,
        default=BackupStatus.READY,
        server_default=BackupStatus.READY.value,
    )
    format_version: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    migration_revision: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    size_bytes: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    package_sha256: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    created_by: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    verified_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)


class BackupRestorePreview(UUIDPrimaryKeyMixin, VaultScopedMixin, TimestampMixin, Base):
    __tablename__ = "backup_restore_previews"
    __table_args__ = (
        sa.UniqueConstraint("token_hash", name="uq_backup_restore_preview_token"),
        sa.Index(
            "ix_backup_restore_previews_expiry",
            "vault_id",
            "backup_id",
            "expires_at",
            "used_at",
        ),
    )

    backup_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("backup_records.id", ondelete="RESTRICT"),
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    backup_sha256: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    impact_summary: Mapped[dict[str, Any]] = mapped_column(
        json_type(), nullable=False, default=dict, server_default=sa.text("'{}'")
    )
    expires_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
