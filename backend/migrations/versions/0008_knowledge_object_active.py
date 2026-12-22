"""Track whether a formal knowledge object is active.

Revision ID: 0008_knowledge_object_active
Revises: 0007_audio_duration_meeting_list
Create Date: 2026-08-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008_knowledge_object_active"
down_revision: str | None = "0007_audio_duration_meeting_list"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "knowledge_objects",
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.create_index(
        "ix_knowledge_objects_vault_active",
        "knowledge_objects",
        ["vault_id", "is_active", "updated_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_knowledge_objects_vault_active", table_name="knowledge_objects")
    op.drop_column("knowledge_objects", "is_active")
