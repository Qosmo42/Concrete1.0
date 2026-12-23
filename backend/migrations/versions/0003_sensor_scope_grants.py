"""Add explicit sensor asset and event-family grants."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_sensor_scope_grants"
down_revision: Union[str, None] = "0002_sensor_credentials"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sensor_asset_grants",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("sensor_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("asset_ref", sa.String(length=64), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.ForeignKeyConstraint(
            ["tenant_id", "sensor_id"],
            ["sensors.tenant_id", "sensors.id"],
            name="fk_asset_grant_sensor_same_tenant",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "asset_ref"],
            ["assets.tenant_id", "assets.asset_ref"],
            name="fk_asset_grant_asset_same_tenant",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "sensor_id", "asset_ref", name="uq_sensor_asset_grant"),
    )
    op.create_table(
        "sensor_event_family_grants",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("tenant_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("sensor_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("event_family", sa.String(length=48), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.ForeignKeyConstraint(
            ["tenant_id", "sensor_id"],
            ["sensors.tenant_id", "sensors.id"],
            name="fk_event_family_grant_sensor_same_tenant",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenant_id", "sensor_id", "event_family", name="uq_sensor_event_family_grant"),
    )


def downgrade() -> None:
    op.drop_table("sensor_event_family_grants")
    op.drop_table("sensor_asset_grants")
