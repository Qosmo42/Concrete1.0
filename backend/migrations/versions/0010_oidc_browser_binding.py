"""Bind each OIDC transaction to the initiating browser."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0010_oidc_browser_binding"
down_revision: Union[str, None] = "0009_oidc_pkce_verifier"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "admin_auth_transactions",
        sa.Column("browser_binding_hash", sa.LargeBinary(length=32), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("admin_auth_transactions", "browser_binding_hash")
