"""Add tenant-scoped administrator sessions with hashed bearer secrets."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006_admin_sessions"
down_revision: Union[str, None] = "0005_admin_external_identity"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "admin_sessions",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("admin_user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("token_hash", sa.LargeBinary(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("idle_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name="fk_admin_sessions_tenant_id"
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "admin_user_id"],
            ["admin_users.tenant_id", "admin_users.id"],
            name="fk_admin_session_user_same_tenant",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash", name="uq_admin_session_token_hash"),
    )
    op.create_index(
        "ix_admin_session_tenant_user_active",
        "admin_sessions",
        ["tenant_id", "admin_user_id", "revoked_at"],
    )
    op.create_index(
        "ix_admin_session_expiry",
        "admin_sessions",
        ["expires_at", "idle_expires_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_admin_session_expiry", table_name="admin_sessions")
    op.drop_index("ix_admin_session_tenant_user_active", table_name="admin_sessions")
    op.drop_table("admin_sessions")
