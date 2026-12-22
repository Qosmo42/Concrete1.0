"""add direct audio file storage records

Revision ID: 0002_direct_audio_uploads
Revises: 0001_initial_schema
Create Date: 2026-07-30
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0002_direct_audio_uploads"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "audio_files",
        sa.Column("meeting_id", sa.Uuid(), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("stored_filename", sa.String(length=255), nullable=False),
        sa.Column("storage_path", sa.String(length=1024), nullable=False),
        sa.Column("content_type", sa.String(length=128), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("transcription_task_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "row_version",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("1"),
        ),
        sa.CheckConstraint("size_bytes > 0", name="audio_file_size_positive"),
        sa.CheckConstraint(
            "size_bytes <= 524288000",
            name="audio_file_size_within_limit",
        ),
        sa.CheckConstraint(
            "content_type = 'audio/wav'",
            name="audio_file_content_type_wav",
        ),
        sa.ForeignKeyConstraint(
            ["meeting_id"],
            ["meetings.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["transcription_task_id"],
            ["processing_tasks.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "storage_path",
            name="uq_audio_files_storage_path",
        ),
        sa.UniqueConstraint(
            "transcription_task_id",
            name="uq_audio_files_transcription_task_id",
        ),
        sa.UniqueConstraint(
            "vault_id",
            "idempotency_key",
            name="uq_audio_files_vault_idempotency",
        ),
    )
    op.create_index(
        "ix_audio_files_vault_id",
        "audio_files",
        ["vault_id"],
    )
    op.create_index(
        "ix_audio_files_vault_meeting_created",
        "audio_files",
        ["vault_id", "meeting_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_table("audio_files")
