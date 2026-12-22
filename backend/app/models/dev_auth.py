from __future__ import annotations

from datetime import datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, CreatedAtMixin, UUIDPrimaryKeyMixin


class DevUser(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "dev_users"
    __table_args__ = (
        sa.CheckConstraint("length(trim(username)) >= 3", name="dev_user_username_length"),
        sa.CheckConstraint("failed_attempts >= 0", name="dev_user_failed_attempts_nonnegative"),
        sa.CheckConstraint(
            "role IN ('owner', 'project_member')",
            name="dev_user_role_supported",
        ),
    )

    username: Mapped[str] = mapped_column(sa.String(128), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(sa.String(512), nullable=False)
    role: Mapped[str] = mapped_column(sa.String(32), nullable=False)
    enabled: Mapped[bool] = mapped_column(
        sa.Boolean,
        nullable=False,
        default=True,
        server_default=sa.true(),
    )
    failed_attempts: Mapped[int] = mapped_column(
        sa.Integer,
        nullable=False,
        default=0,
        server_default=sa.text("0"),
    )
    locked_until: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    last_login_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )


class DevSession(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "dev_sessions"
    __table_args__ = (
        sa.CheckConstraint("length(token_hash) = 64", name="dev_session_token_hash_sha256"),
        sa.Index("ix_dev_sessions_user_expires", "user_id", "expires_at"),
    )

    user_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("dev_users.id", ondelete="CASCADE"),
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(sa.String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
