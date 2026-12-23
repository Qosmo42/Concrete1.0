"""Store the OIDC nonce encrypted for Authlib's verified ID-token validation."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0011_oidc_nonce_ciphertext"
down_revision: Union[str, None] = "0010_oidc_browser_binding"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "admin_auth_transactions",
        sa.Column("nonce_ciphertext", sa.LargeBinary(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("admin_auth_transactions", "nonce_ciphertext")
