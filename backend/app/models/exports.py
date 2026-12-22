from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, VaultScopedMixin
from app.db.types import json_type
from app.models.enums import (
    Classification,
    ExportFormat,
    ExportScopeType,
    ExportStatus,
    enum_type,
)


class ExportRecord(UUIDPrimaryKeyMixin, VaultScopedMixin, TimestampMixin, Base):
    """Metadata for an encrypted export package; content remains on controlled storage."""

    __tablename__ = "export_records"
    __table_args__ = (
        sa.UniqueConstraint(
            "vault_id", "idempotency_key", name="uq_export_records_vault_idempotency"
        ),
        sa.CheckConstraint("attempt_count > 0", name="export_attempt_count_positive"),
        sa.CheckConstraint(
            "package_sha256 IS NULL OR length(package_sha256) = 64",
            name="export_package_sha256",
        ),
        sa.CheckConstraint("size_bytes IS NULL OR size_bytes > 0", name="export_size_positive"),
        sa.Index("ix_export_records_vault_created", "vault_id", "created_at", "id"),
        sa.Index("ix_export_records_scope", "vault_id", "scope_type", "status", "deleted_at"),
    )

    scope_type: Mapped[ExportScopeType] = mapped_column(
        enum_type(ExportScopeType, name="export_scope_type", length=16), nullable=False
    )
    export_format: Mapped[ExportFormat] = mapped_column(
        enum_type(ExportFormat, name="export_format", length=16), nullable=False
    )
    status: Mapped[ExportStatus] = mapped_column(
        enum_type(ExportStatus, name="export_status", length=16),
        nullable=False,
        default=ExportStatus.BUILDING,
        server_default=ExportStatus.BUILDING.value,
    )
    scope_payload: Mapped[dict[str, Any]] = mapped_column(
        json_type(), nullable=False, default=dict, server_default=sa.text("'{}'")
    )
    item_counts: Mapped[dict[str, int]] = mapped_column(
        json_type(), nullable=False, default=dict, server_default=sa.text("'{}'")
    )
    classification_counts: Mapped[dict[str, int]] = mapped_column(
        json_type(), nullable=False, default=dict, server_default=sa.text("'{}'")
    )
    risk_codes: Mapped[list[str]] = mapped_column(
        json_type(), nullable=False, default=list, server_default=sa.text("'[]'")
    )
    classification_max: Mapped[Classification] = mapped_column(
        enum_type(Classification, name="export_classification_max"), nullable=False
    )
    include_audio: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    contains_l3: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    encrypted: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=True, server_default=sa.true()
    )
    idempotency_key: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    request_fingerprint: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    filename: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    storage_ref: Mapped[str | None] = mapped_column(sa.String(1024), nullable=True)
    package_sha256: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    size_bytes: Mapped[int | None] = mapped_column(sa.BigInteger, nullable=True)
    attempt_count: Mapped[int] = mapped_column(
        sa.Integer, nullable=False, default=1, server_default=sa.text("1")
    )
    error_code: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    created_by: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True))
