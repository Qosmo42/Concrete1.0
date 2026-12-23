"""Add session-bound CSRF token digests."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007_admin_session_csrf"
down_revision: Union[str, None] = "0006_admin_sessions"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "admin_sessions",
        sa.Column("csrf_token_hash", sa.LargeBinary(length=32), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("admin_sessions", "csrf_token_hash")
