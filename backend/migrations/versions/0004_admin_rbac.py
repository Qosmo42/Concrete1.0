"""Add tenant-scoped administrator identities and RBAC grants."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_admin_rbac"
down_revision: Union[str, None] = "0003_sensor_scope_grants"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "admin_users",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("email_normalized", sa.String(length=254), nullable=False),
        sa.Column("display_name", sa.String(length=120), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "id", name="uq_admin_user_tenant_id"),
        sa.UniqueConstraint("tenant_id", "email_normalized", name="uq_admin_user_tenant_email"),
    )
    op.create_table(
        "admin_permission_grants",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("admin_user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("permission", sa.String(length=64), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.ForeignKeyConstraint(
            ["tenant_id", "admin_user_id"],
            ["admin_users.tenant_id", "admin_users.id"],
            name="fk_admin_permission_user_same_tenant",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "tenant_id", "admin_user_id", "permission",
            name="uq_admin_permission_grant",
        ),
    )
    op.add_column(
        "audit_records",
        sa.Column("admin_user_id", sa.Uuid(as_uuid=True), nullable=True),
    )
    with op.batch_alter_table("audit_records") as batch_op:
        batch_op.create_foreign_key(
            "fk_audit_admin_same_tenant",
            "admin_users",
            ["tenant_id", "admin_user_id"],
            ["tenant_id", "id"],
        )


def downgrade() -> None:
    with op.batch_alter_table("audit_records") as batch_op:
        batch_op.drop_constraint("fk_audit_admin_same_tenant", type_="foreignkey")
        batch_op.drop_column("admin_user_id")
    op.drop_table("admin_permission_grants")
    op.drop_table("admin_users")
