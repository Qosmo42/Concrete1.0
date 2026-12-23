"""Add encrypted PKCE verifier storage to OIDC transactions."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0009_oidc_pkce_verifier"
down_revision: Union[str, None] = "0008_admin_oidc_transactions"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "admin_auth_transactions",
        sa.Column("pkce_verifier_ciphertext", sa.LargeBinary(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("admin_auth_transactions", "pkce_verifier_ciphertext")
