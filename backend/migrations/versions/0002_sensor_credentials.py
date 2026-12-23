"""Add tenant-scoped sensor credential verifiers."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_sensor_credentials"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sensor_credentials",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("sensor_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.Column("secret_salt", sa.LargeBinary(length=16), nullable=False),
        sa.Column("secret_hash", sa.LargeBinary(length=32), nullable=False),
        sa.Column("hash_iterations", sa.Integer(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.ForeignKeyConstraint(
            ["tenant_id", "sensor_id"],
            ["sensors.tenant_id", "sensors.id"],
            name="fk_credential_sensor_same_tenant",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_credential_tenant_sensor_active",
        "sensor_credentials",
        ["tenant_id", "sensor_id", "active"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_credential_tenant_sensor_active", table_name="sensor_credentials")
    op.drop_table("sensor_credentials")
