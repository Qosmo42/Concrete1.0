"""Initial tenant-scoped persistence schema."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "tenants",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_table(
        "sensors",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "id", name="uq_sensor_tenant_id"),
    )
    op.create_table(
        "assets",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("asset_ref", sa.String(length=64), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "asset_ref", name="uq_asset_tenant_ref"),
        sa.UniqueConstraint("tenant_id", "id", name="uq_asset_tenant_id"),
    )
    op.create_table(
        "security_events",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("sensor_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("asset_ref", sa.String(length=64), nullable=False),
        sa.Column("external_event_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("event_family", sa.String(length=48), nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("change_observed", sa.Boolean(), nullable=False),
        sa.Column("trusted_baseline_available", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.ForeignKeyConstraint(["tenant_id", "sensor_id"], ["sensors.tenant_id", "sensors.id"], name="fk_event_sensor_same_tenant"),
        sa.ForeignKeyConstraint(["tenant_id", "asset_ref"], ["assets.tenant_id", "assets.asset_ref"], name="fk_event_asset_same_tenant"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "external_event_id", name="uq_event_tenant_external_id"),
    )
    op.create_index("ix_event_tenant_observed", "security_events", ["tenant_id", "observed_at"], unique=False)
    op.create_table(
        "audit_records",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("sensor_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("actor_type", sa.String(length=24), nullable=False),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("target_ref", sa.String(length=96), nullable=False),
        sa.Column("outcome", sa.String(length=24), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("metadata_safe", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.ForeignKeyConstraint(["tenant_id", "sensor_id"], ["sensors.tenant_id", "sensors.id"], name="fk_audit_sensor_same_tenant"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_audit_tenant_created", "audit_records", ["tenant_id", "created_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_audit_tenant_created", table_name="audit_records")
    op.drop_table("audit_records")
    op.drop_index("ix_event_tenant_observed", table_name="security_events")
    op.drop_table("security_events")
    op.drop_table("assets")
    op.drop_table("sensors")
    op.drop_table("tenants")
