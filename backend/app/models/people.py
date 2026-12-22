from __future__ import annotations

from datetime import datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import (
    Base,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    VersionedMixin,
)
from app.models.enums import Classification, enum_type


class Person(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "people"
    __table_args__ = (
        sa.CheckConstraint(
            "length(trim(display_name)) > 0",
            name="person_display_name_not_blank",
        ),
        sa.CheckConstraint("row_version > 0", name="person_row_version_positive"),
        sa.Index(
            "ix_people_scope",
            "vault_id",
            "project_id",
            "classification",
            "deleted_at",
        ),
        sa.Index("ix_people_vault_created", "vault_id", "created_at", "id"),
        sa.Index("ix_people_vault_organization", "vault_id", "organization"),
    )

    display_name: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    organization: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    title: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    notes: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    classification: Mapped[Classification] = mapped_column(
        enum_type(Classification, name="classification"),
        nullable=False,
    )
    project_id: Mapped[UUID | None] = mapped_column(sa.Uuid(as_uuid=True), nullable=True)
    created_by: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )


class SpeakerIdentityBinding(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    Base,
):
    __tablename__ = "speaker_identity_bindings"
    __table_args__ = (
        sa.UniqueConstraint(
            "meeting_id",
            "speaker_label",
            name="uq_speaker_identity_meeting_label",
        ),
        sa.CheckConstraint(
            "length(trim(speaker_label)) > 0",
            name="speaker_identity_label_not_blank",
        ),
        sa.CheckConstraint("version > 0", name="speaker_identity_version_positive"),
        sa.Index(
            "ix_speaker_identity_person_meeting",
            "person_id",
            "meeting_id",
        ),
        sa.Index(
            "ix_speaker_identity_vault_meeting",
            "vault_id",
            "meeting_id",
        ),
    )

    meeting_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meetings.id", ondelete="RESTRICT"),
        nullable=False,
    )
    speaker_label: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    # NULL represents an explicitly unbound speaker while retaining the version
    # required for traceable optimistic concurrency on a later confirmation.
    person_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("people.id", ondelete="RESTRICT"),
        nullable=True,
    )
    version: Mapped[int] = mapped_column(
        sa.Integer,
        nullable=False,
        default=1,
        server_default=sa.text("1"),
    )
    confirmed_by: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        nullable=True,
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
