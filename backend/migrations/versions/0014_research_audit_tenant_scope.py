"""Add tenant scope to research experiment audit events.

Historical rows remain NULL and are intentionally excluded from tenant-scoped
administrator views because their original tenant cannot be inferred safely.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0014_research_audit_tenant_scope"
down_revision: Union[str, None] = "0013_ai_research_experiment_audit"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table(
        "ai_research_experiment_audit", recreate="always"
    ) as batch_op:
        batch_op.add_column(
            sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=True)
        )
        batch_op.create_foreign_key(
            "fk_ai_research_experiment_audit_tenant",
            "tenants",
            ["tenant_id"],
            ["id"],
        )
    op.create_index(
        "ix_ai_research_experiment_audit_tenant_created",
        "ai_research_experiment_audit",
        ["tenant_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_ai_research_experiment_audit_tenant_created",
        table_name="ai_research_experiment_audit",
    )
    with op.batch_alter_table(
        "ai_research_experiment_audit", recreate="always"
    ) as batch_op:
        batch_op.drop_constraint(
            "fk_ai_research_experiment_audit_tenant",
            type_="foreignkey",
        )
        batch_op.drop_column("tenant_id")
