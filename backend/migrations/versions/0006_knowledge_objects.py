"""Add formal knowledge objects and their indexing lifecycle.

Revision ID: 0006_knowledge_objects
Revises: 0005_analysis_candidates
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0006_knowledge_objects"
down_revision: str | None = "0005_analysis_candidates"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_JSON = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "knowledge_objects",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column("meeting_id", sa.Uuid(), nullable=False),
        sa.Column("analysis_id", sa.Uuid(), nullable=False),
        sa.Column("source_candidate_id", sa.Uuid(), nullable=False),
        sa.Column("object_type", sa.String(length=32), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=True),
        sa.Column("classification", sa.String(length=2), nullable=False),
        sa.Column("title", sa.String(length=512), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=True),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("source_segment_ids", _JSON, nullable=False),
        sa.Column("source_candidate_version", sa.Integer(), nullable=False),
        sa.Column("row_version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column(
            "index_status",
            sa.String(length=16),
            server_default="pending",
            nullable=False,
        ),
        sa.Column("index_task_id", sa.Uuid(), nullable=True),
        sa.Column("embedding_model", sa.String(length=255), nullable=True),
        sa.Column("index_error_code", sa.String(length=128), nullable=True),
        sa.Column("indexed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "object_type IN ('key_point', 'decision', 'action_item')",
            name=op.f("ck_knowledge_objects_knowledge_object_type"),
        ),
        sa.CheckConstraint(
            "classification IN ('L0', 'L1', 'L2', 'L3')",
            name=op.f("ck_knowledge_objects_knowledge_object_classification"),
        ),
        sa.CheckConstraint(
            "index_status IN ('pending', 'queued', 'indexing', 'indexed', 'failed')",
            name=op.f("ck_knowledge_objects_knowledge_index_status"),
        ),
        sa.CheckConstraint(
            "length(trim(title)) > 0",
            name=op.f("ck_knowledge_objects_knowledge_object_title_not_blank"),
        ),
        sa.CheckConstraint(
            "length(trim(content)) > 0",
            name=op.f("ck_knowledge_objects_knowledge_object_content_not_blank"),
        ),
        sa.CheckConstraint(
            "source_candidate_version > 0",
            name=op.f("ck_knowledge_objects_knowledge_object_source_candidate_version_positive"),
        ),
        sa.CheckConstraint(
            "row_version > 0",
            name=op.f("ck_knowledge_objects_knowledge_object_row_version_positive"),
        ),
        sa.ForeignKeyConstraint(
            ["meeting_id"],
            ["meetings.id"],
            name=op.f("fk_knowledge_objects_meeting_id_meetings"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["analysis_id"],
            ["meeting_analyses.id"],
            name=op.f("fk_knowledge_objects_analysis_id_meeting_analyses"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["source_candidate_id"],
            ["analysis_candidates.id"],
            name=op.f("fk_knowledge_objects_source_candidate_id_analysis_candidates"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["index_task_id"],
            ["processing_tasks.id"],
            name=op.f("fk_knowledge_objects_index_task_id_processing_tasks"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_knowledge_objects")),
        sa.UniqueConstraint(
            "source_candidate_id",
            name=op.f("uq_knowledge_objects_source_candidate_id"),
        ),
    )
    op.create_index(
        op.f("ix_knowledge_objects_vault_id"),
        "knowledge_objects",
        ["vault_id"],
        unique=False,
    )
    op.create_index(
        "ix_knowledge_objects_vault_meeting_created",
        "knowledge_objects",
        ["vault_id", "meeting_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_knowledge_objects_scope",
        "knowledge_objects",
        ["vault_id", "project_id", "classification", "index_status"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_knowledge_objects_scope", table_name="knowledge_objects")
    op.drop_index(
        "ix_knowledge_objects_vault_meeting_created",
        table_name="knowledge_objects",
    )
    op.drop_index(
        op.f("ix_knowledge_objects_vault_id"),
        table_name="knowledge_objects",
    )
    op.drop_table("knowledge_objects")
