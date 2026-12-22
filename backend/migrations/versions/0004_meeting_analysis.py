"""Add persisted meeting analysis results and idempotent retry records.

Revision ID: 0004_meeting_analysis
Revises: 0003_real_asr_transcripts
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_meeting_analysis"
down_revision: str | None = "0003_real_asr_transcripts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_JSON = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "meeting_analyses",
        sa.Column("meeting_id", sa.Uuid(), nullable=False),
        sa.Column("audio_id", sa.Uuid(), nullable=False),
        sa.Column("transcript_id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("transcript_hash", sa.String(length=64), nullable=False),
        sa.Column("prompt_version", sa.String(length=64), nullable=False),
        sa.Column("model_provider", sa.String(length=128), nullable=False),
        sa.Column("model_name", sa.String(length=255), nullable=False),
        sa.Column("model_request_id", sa.String(length=255), nullable=True),
        sa.Column("model_duration_ms", sa.BigInteger(), nullable=False),
        sa.Column(
            "review_status",
            sa.String(length=32),
            server_default="needs_review",
            nullable=False,
        ),
        sa.Column("summary_title", sa.String(length=512), nullable=False),
        sa.Column("summary_overview", sa.Text(), nullable=False),
        sa.Column("key_points", _JSON, server_default=sa.text("'[]'"), nullable=False),
        sa.Column("decisions", _JSON, server_default=sa.text("'[]'"), nullable=False),
        sa.Column("action_items", _JSON, server_default=sa.text("'[]'"), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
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
        sa.Column("row_version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.CheckConstraint(
            "review_status = 'needs_review'",
            name=op.f("ck_meeting_analyses_meeting_analysis_needs_review"),
        ),
        sa.CheckConstraint(
            "length(trim(summary_title)) > 0",
            name=op.f("ck_meeting_analyses_meeting_analysis_title_not_blank"),
        ),
        sa.CheckConstraint(
            "length(trim(summary_overview)) > 0",
            name=op.f("ck_meeting_analyses_meeting_analysis_overview_not_blank"),
        ),
        sa.CheckConstraint(
            "model_duration_ms >= 0",
            name=op.f("ck_meeting_analyses_meeting_analysis_duration_nonnegative"),
        ),
        sa.ForeignKeyConstraint(
            ["meeting_id"],
            ["meetings.id"],
            name=op.f("fk_meeting_analyses_meeting_id_meetings"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["audio_id"],
            ["audio_files.id"],
            name=op.f("fk_meeting_analyses_audio_id_audio_files"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["transcript_id"],
            ["transcripts.id"],
            name=op.f("fk_meeting_analyses_transcript_id_transcripts"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["processing_tasks.id"],
            name=op.f("fk_meeting_analyses_job_id_processing_tasks"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_meeting_analyses")),
        sa.UniqueConstraint(
            "job_id",
            name=op.f("uq_meeting_analyses_job_id"),
        ),
    )
    op.create_index(
        op.f("ix_meeting_analyses_vault_id"),
        "meeting_analyses",
        ["vault_id"],
        unique=False,
    )
    op.create_index(
        "ix_meeting_analyses_vault_meeting_created",
        "meeting_analyses",
        ["vault_id", "meeting_id", "created_at"],
        unique=False,
    )

    op.create_table(
        "analysis_retry_requests",
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column("request_fingerprint", sa.String(length=64), nullable=False),
        sa.Column("reason", sa.String(length=255), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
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
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["processing_tasks.id"],
            name=op.f("fk_analysis_retry_requests_job_id_processing_tasks"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_analysis_retry_requests")),
        sa.UniqueConstraint(
            "vault_id",
            "idempotency_key",
            name=op.f("uq_analysis_retry_requests_vault_idempotency"),
        ),
    )
    op.create_index(
        op.f("ix_analysis_retry_requests_vault_id"),
        "analysis_retry_requests",
        ["vault_id"],
        unique=False,
    )
    op.create_index(
        "ix_analysis_retry_requests_job_created",
        "analysis_retry_requests",
        ["job_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_analysis_retry_requests_job_created",
        table_name="analysis_retry_requests",
    )
    op.drop_index(
        op.f("ix_analysis_retry_requests_vault_id"),
        table_name="analysis_retry_requests",
    )
    op.drop_table("analysis_retry_requests")
    op.drop_index(
        "ix_meeting_analyses_vault_meeting_created",
        table_name="meeting_analyses",
    )
    op.drop_index(
        op.f("ix_meeting_analyses_vault_id"),
        table_name="meeting_analyses",
    )
    op.drop_table("meeting_analyses")
