from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import (
    Base,
    CreatedAtMixin,
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
)
from app.db.types import json_type
from app.models.enums import Classification, enum_type


class AuditEvent(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    CreatedAtMixin,
    Base,
):
    """Append-only audit metadata.

    Knowledge-bearing details are referenced as encrypted artifacts instead of
    being persisted in plaintext JSON.
    """

    __tablename__ = "audit_events"
    __table_args__ = (
        sa.CheckConstraint(
            ("details_ciphertext_ref IS NOT NULL OR details_ciphertext_sha256 IS NULL"),
            name="audit_details_hash_requires_ref",
        ),
        sa.Index("ix_audit_events_vault_occurred", "vault_id", "occurred_at"),
        sa.Index(
            "ix_audit_events_resource",
            "vault_id",
            "resource_type",
            "resource_id",
            "occurred_at",
        ),
        sa.Index("ix_audit_events_request_id", "request_id"),
    )

    event_type: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=False,
        server_default=sa.func.now(),
    )
    actor_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        nullable=True,
    )
    actor_type: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    resource_type: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    resource_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        nullable=True,
    )
    action: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    outcome: Mapped[str] = mapped_column(sa.String(32), nullable=False)
    classification: Mapped[Classification | None] = mapped_column(
        enum_type(Classification, name="classification"),
        nullable=True,
    )
    authorization_decision_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        nullable=True,
    )
    request_id: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    trace_id: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    event_metadata: Mapped[dict[str, Any]] = mapped_column(
        json_type(),
        nullable=False,
        default=dict,
        server_default=sa.text("'{}'"),
    )
    details_ciphertext_ref: Mapped[str | None] = mapped_column(
        sa.String(1024),
        nullable=True,
    )
    details_ciphertext_sha256: Mapped[str | None] = mapped_column(
        sa.String(64),
        nullable=True,
    )
    reversible: Mapped[bool] = mapped_column(
        sa.Boolean,
        nullable=False,
        default=False,
        server_default=sa.false(),
    )
    reversal_event_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("audit_events.id", ondelete="RESTRICT"),
        nullable=True,
    )
    retain_until: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
