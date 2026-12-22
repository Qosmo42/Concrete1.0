"""Add encrypted export task metadata.

Revision ID: 0013_secure_exports
Revises: 0012_feature_freeze
Create Date: 2026-08-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013_secure_exports"
down_revision: str | None = "0012_feature_freeze"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "export_records",
        sa.Column("scope_type", sa.String(length=16), nullable=False),
        sa.Column("export_format", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="building"),
        sa.Column("scope_payload", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("item_counts", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column(
            "classification_counts", sa.JSON(), nullable=False, server_default=sa.text("'{}'")
        ),
        sa.Column("risk_codes", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("classification_max", sa.String(length=2), nullable=False),
        sa.Column("include_audio", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("contains_l3", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("encrypted", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column("request_fingerprint", sa.String(length=64), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=True),
        sa.Column("storage_ref", sa.String(length=1024), nullable=True),
        sa.Column("package_sha256", sa.String(length=64), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=True),
        sa.Column("attempt_count", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("error_code", sa.String(length=128), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint(
            "scope_type IN ('meeting', 'project', 'person', 'knowledge', 'time_range')",
            name="export_scope_type",
        ),
        sa.CheckConstraint("export_format IN ('json', 'markdown', 'csv')", name="export_format"),
        sa.CheckConstraint(
            "status IN ('building', 'ready', 'failed', 'deleted')", name="export_status"
        ),
        sa.CheckConstraint(
            "classification_max IN ('L0', 'L1', 'L2', 'L3')",
            name="export_classification_max",
        ),
        sa.CheckConstraint("attempt_count > 0", name="export_attempt_count_positive"),
        sa.CheckConstraint(
            "package_sha256 IS NULL OR length(package_sha256) = 64",
            name="export_package_sha256",
        ),
        sa.CheckConstraint("size_bytes IS NULL OR size_bytes > 0", name="export_size_positive"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "vault_id", "idempotency_key", name="uq_export_records_vault_idempotency"
        ),
    )
    op.create_index("ix_export_records_vault_id", "export_records", ["vault_id"])
    op.create_index(
        "ix_export_records_vault_created", "export_records", ["vault_id", "created_at", "id"]
    )
    op.create_index(
        "ix_export_records_scope",
        "export_records",
        ["vault_id", "scope_type", "status", "deleted_at"],
    )


def downgrade() -> None:
    op.drop_table("export_records")
