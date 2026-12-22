from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, VaultScopedMixin, VersionedMixin
from app.db.types import json_type
from app.models.enums import (
    AuthorizationProfileStatus,
    Classification,
    ProviderPolicy,
    enum_type,
)


class ProjectAuthorizationProfile(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "project_authorization_profiles"
    __table_args__ = (
        sa.CheckConstraint("length(trim(name)) > 0", name="authorization_profile_name_not_blank"),
        sa.CheckConstraint("row_version > 0", name="authorization_profile_row_version_positive"),
        sa.Index(
            "ix_project_authorization_profiles_scope",
            "vault_id",
            "project_id",
            "status",
            "deleted_at",
        ),
        sa.Index(
            "ix_project_authorization_profiles_created",
            "vault_id",
            "created_at",
            "id",
        ),
    )

    project_id: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    name: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    status: Mapped[AuthorizationProfileStatus] = mapped_column(
        enum_type(
            AuthorizationProfileStatus,
            name="authorization_profile_status",
            length=8,
        ),
        nullable=False,
        default=AuthorizationProfileStatus.DRAFT,
        server_default=AuthorizationProfileStatus.DRAFT.value,
    )
    classification_max: Mapped[Classification] = mapped_column(
        enum_type(Classification, name="authorization_classification_max"),
        nullable=False,
    )
    allowed_object_types: Mapped[list[str]] = mapped_column(
        json_type(), nullable=False, default=list, server_default=sa.text("'[]'")
    )
    allowed_person_ids: Mapped[list[str]] = mapped_column(
        json_type(), nullable=False, default=list, server_default=sa.text("'[]'")
    )
    forbidden_topics: Mapped[list[str]] = mapped_column(
        json_type(), nullable=False, default=list, server_default=sa.text("'[]'")
    )
    allowed_provider_policy: Mapped[ProviderPolicy] = mapped_column(
        enum_type(
            ProviderPolicy,
            name="authorization_provider_policy",
            length=28,
        ),
        nullable=False,
        default=ProviderPolicy.PRIVATE_ONLY,
        server_default=ProviderPolicy.PRIVATE_ONLY.value,
    )
    require_citations: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=True, server_default=sa.true()
    )
    require_confirmation: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    created_by: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)


class AuthorizationDecision(UUIDPrimaryKeyMixin, VaultScopedMixin, TimestampMixin, Base):
    """Hashed, non-plaintext record of one authorization decision."""

    __tablename__ = "authorization_decisions"
    __table_args__ = (
        sa.Index(
            "ix_authorization_decisions_profile_created",
            "profile_id",
            "created_at",
        ),
    )

    profile_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("project_authorization_profiles.id", ondelete="RESTRICT"),
        nullable=False,
    )
    profile_version: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    question_hash: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    outcome: Mapped[str] = mapped_column(sa.String(32), nullable=False)
    reason_code: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    decision_metadata: Mapped[dict[str, Any]] = mapped_column(
        json_type(), nullable=False, default=dict, server_default=sa.text("'{}'")
    )
