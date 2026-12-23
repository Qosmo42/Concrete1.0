"""Create short-lived administrator OIDC transactions."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0008_admin_oidc_transactions"
down_revision: Union[str, None] = "0007_admin_session_csrf"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "admin_auth_transactions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("state_hash", sa.LargeBinary(length=32), nullable=False),
        sa.Column("nonce_hash", sa.LargeBinary(length=32), nullable=False),
        sa.Column("pkce_challenge", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], name="fk_admin_auth_transaction_tenant"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("state_hash", name="uq_admin_auth_transaction_state_hash"),
    )
    op.create_index(
        "ix_admin_auth_transaction_expiry",
        "admin_auth_transactions",
        ["expires_at", "consumed_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_admin_auth_transaction_expiry", table_name="admin_auth_transactions")
    op.drop_table("admin_auth_transactions")
