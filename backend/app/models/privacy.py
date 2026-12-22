from __future__ import annotations

from datetime import datetime
from typing import Any

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, VaultScopedMixin, VersionedMixin
from app.db.types import json_type
from app.models.enums import Classification, enum_type


class PrivacySettings(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "privacy_settings"
    __table_args__ = (
        sa.UniqueConstraint("vault_id", name="uq_privacy_settings_vault"),
        sa.CheckConstraint(
            "question_audio_retention_hours >= 0",
            name="privacy_question_retention_nonnegative",
        ),
        sa.CheckConstraint(
            "answer_audio_retention_hours >= 0",
            name="privacy_answer_retention_nonnegative",
        ),
        sa.CheckConstraint("row_version > 0", name="privacy_version_positive"),
    )

    default_meeting_classification: Mapped[Classification] = mapped_column(
        enum_type(Classification, name="privacy_default_meeting_classification"),
        nullable=False,
        default=Classification.L2,
        server_default=Classification.L2.value,
    )
    default_person_classification: Mapped[Classification] = mapped_column(
        enum_type(Classification, name="privacy_default_person_classification"),
        nullable=False,
        default=Classification.L2,
        server_default=Classification.L2.value,
    )
    question_audio_retention_hours: Mapped[int] = mapped_column(
        sa.Integer, nullable=False, default=24, server_default=sa.text("24")
    )
    answer_audio_retention_hours: Mapped[int] = mapped_column(
        sa.Integer, nullable=False, default=24, server_default=sa.text("24")
    )
    allow_third_party_asr: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    allow_third_party_model: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    allow_third_party_tts: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    allow_save_voice_answers: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    allow_export_l3: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    auto_cleanup_policy: Mapped[dict[str, Any]] = mapped_column(
        json_type(), nullable=False, default=dict, server_default=sa.text("'{}'")
    )


class PrivacyCleanupPreview(UUIDPrimaryKeyMixin, VaultScopedMixin, TimestampMixin, Base):
    __tablename__ = "privacy_cleanup_previews"
    __table_args__ = (
        sa.UniqueConstraint("token_hash", name="uq_privacy_cleanup_preview_token"),
        sa.Index(
            "ix_privacy_cleanup_previews_expiry",
            "vault_id",
            "expires_at",
            "used_at",
        ),
    )

    token_hash: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    settings_version: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    artifact_refs: Mapped[list[dict[str, Any]]] = mapped_column(
        json_type(), nullable=False, default=list, server_default=sa.text("'[]'")
    )
    question_audio_count: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    answer_audio_count: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    reclaimable_bytes: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
