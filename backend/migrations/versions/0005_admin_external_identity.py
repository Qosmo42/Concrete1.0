"""Bind administrator accounts to verified external identity subjects."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_admin_external_identity"
down_revision: Union[str, None] = "0004_admin_rbac"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("admin_users") as batch_op:
        batch_op.add_column(
            sa.Column("identity_provider", sa.String(length=255), nullable=True),
        )
        batch_op.add_column(
            sa.Column("subject_id", sa.String(length=255), nullable=True),
        )
        batch_op.create_unique_constraint(
            "uq_admin_external_identity",
            ["tenant_id", "identity_provider", "subject_id"],
        )


def downgrade() -> None:
    with op.batch_alter_table("admin_users") as batch_op:
        batch_op.drop_constraint("uq_admin_external_identity", type_="unique")
        batch_op.drop_column("subject_id")
        batch_op.drop_column("identity_provider")
