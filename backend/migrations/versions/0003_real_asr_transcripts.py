"""add real ASR job state and transcript storage

Revision ID: 0003_real_asr_transcripts
Revises: 0002_direct_audio_uploads
Create Date: 2026-07-31
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_real_asr_transcripts"
down_revision: str | None = "0002_direct_audio_uploads"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_D3_STATUSES = (
    "'queued', 'submitting', 'running', 'retrying', "
    "'succeeded', 'failed', 'cancelled'"
)
_D2_STATUSES = "'queued', 'running', 'succeeded', 'failed', 'cancelled'"


def _add_processing_task_columns(batch: object) -> None:
    batch.add_column(sa.Column("audio_id", sa.Uuid(), nullable=True))
    batch.add_column(
        sa.Column(
            "attempt_count",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        )
    )
    batch.add_column(sa.Column("next_retry_at", sa.DateTime(timezone=True)))
    batch.add_column(sa.Column("provider", sa.String(length=64)))
    batch.add_column(sa.Column("provider_job_id", sa.String(length=255)))
    batch.add_column(sa.Column("provider_status", sa.String(length=128)))
    batch.add_column(sa.Column("provider_request_id", sa.String(length=255)))
    batch.add_column(sa.Column("provider_duration_ms", sa.BigInteger()))
    batch.add_column(sa.Column("submitted_at", sa.DateTime(timezone=True)))


def _create_processing_task_constraints(batch: object) -> None:
    batch.create_check_constraint(
        "task_status",
        f"status IN ({_D3_STATUSES})",
    )
    batch.create_check_constraint(
        "active_task_has_lease",
        (
            "status NOT IN ('submitting', 'running') "
            "OR (lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)"
        ),
    )
    batch.create_check_constraint(
        "task_attempt_count_within_max",
        "attempt_count >= 0 AND attempt_count <= max_attempts",
    )
    batch.create_foreign_key(
        "fk_processing_tasks_audio_id_audio_files",
        "audio_files",
        ["audio_id"],
        ["id"],
        ondelete="RESTRICT",
    )


def upgrade() -> None:
    dialect_name = op.get_bind().dialect.name
    if dialect_name == "sqlite":
        with op.batch_alter_table(
            "processing_tasks",
            recreate="always",
        ) as batch:
            batch.drop_constraint(
                "running_task_has_lease",
                type_="check",
            )
            batch.drop_constraint(
                "task_status",
                type_="check",
            )
            batch.alter_column(
                "status",
                existing_type=sa.String(length=9),
                type_=sa.String(length=10),
                existing_nullable=False,
            )
            _add_processing_task_columns(batch)
            _create_processing_task_constraints(batch)
    else:
        op.drop_constraint(
            "running_task_has_lease",
            "processing_tasks",
            type_="check",
        )
        op.drop_constraint(
            "task_status",
            "processing_tasks",
            type_="check",
        )
        op.alter_column(
            "processing_tasks",
            "status",
            existing_type=sa.String(length=9),
            type_=sa.String(length=10),
            existing_nullable=False,
        )
        with op.batch_alter_table("processing_tasks") as batch:
            _add_processing_task_columns(batch)
            _create_processing_task_constraints(batch)

    op.execute("UPDATE processing_tasks SET attempt_count = attempt")
    op.execute(
        """
        UPDATE processing_tasks
        SET audio_id = (
            SELECT audio_files.id
            FROM audio_files
            WHERE audio_files.transcription_task_id = processing_tasks.id
        )
        WHERE task_type = 'transcribe'
        """
    )
    op.create_index(
        "ix_processing_tasks_transcription_claim",
        "processing_tasks",
        [
            "task_type",
            "status",
            "next_retry_at",
            "lease_expires_at",
            "created_at",
        ],
    )

    op.create_table(
        "transcripts",
        sa.Column("meeting_id", sa.Uuid(), nullable=False),
        sa.Column("audio_id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("full_text", sa.Text(), nullable=False),
        sa.Column("provider", sa.String(length=64), nullable=False),
        sa.Column("provider_request_id", sa.String(length=255), nullable=True),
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
        sa.CheckConstraint(
            "length(trim(full_text)) > 0",
            name="transcript_full_text_not_blank",
        ),
        sa.ForeignKeyConstraint(
            ["meeting_id"],
            ["meetings.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["audio_id"],
            ["audio_files.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["processing_tasks.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("job_id", name="uq_transcripts_job_id"),
    )
    op.create_index("ix_transcripts_vault_id", "transcripts", ["vault_id"])
    op.create_index(
        "ix_transcripts_vault_meeting",
        "transcripts",
        ["vault_id", "meeting_id", "created_at"],
    )

    op.create_table(
        "transcript_segments",
        sa.Column("transcript_id", sa.Uuid(), nullable=False),
        sa.Column("meeting_id", sa.Uuid(), nullable=False),
        sa.Column("audio_id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("sequence", sa.Integer(), nullable=False),
        sa.Column("start_ms", sa.BigInteger(), nullable=False),
        sa.Column("end_ms", sa.BigInteger(), nullable=False),
        sa.Column("speaker", sa.String(length=255), nullable=True),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.Column("provider", sa.String(length=64), nullable=False),
        sa.Column("provider_segment_id", sa.String(length=255), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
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
        sa.CheckConstraint(
            "sequence > 0",
            name="transcript_segment_sequence_positive",
        ),
        sa.CheckConstraint(
            "start_ms >= 0 AND end_ms > start_ms",
            name="transcript_segment_time_order",
        ),
        sa.CheckConstraint(
            "length(trim(text)) > 0",
            name="transcript_segment_text_not_blank",
        ),
        sa.CheckConstraint(
            "confidence IS NULL OR (confidence >= 0 AND confidence <= 1)",
            name="transcript_segment_confidence_range",
        ),
        sa.ForeignKeyConstraint(
            ["transcript_id"],
            ["transcripts.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["meeting_id"],
            ["meetings.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["audio_id"],
            ["audio_files.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["processing_tasks.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "job_id",
            "sequence",
            name="uq_transcript_segments_job_sequence",
        ),
        sa.UniqueConstraint(
            "job_id",
            "provider_segment_id",
            name="uq_transcript_segments_job_provider_segment",
        ),
    )
    op.create_index(
        "ix_transcript_segments_meeting_sequence",
        "transcript_segments",
        ["meeting_id", "sequence"],
    )

    op.create_table(
        "job_retry_requests",
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column("request_fingerprint", sa.String(length=64), nullable=False),
        sa.Column("reason", sa.String(length=255), nullable=False),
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
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["processing_tasks.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "vault_id",
            "idempotency_key",
            name="uq_job_retry_requests_vault_idempotency",
        ),
    )
    op.create_index(
        "ix_job_retry_requests_vault_id",
        "job_retry_requests",
        ["vault_id"],
    )
    op.create_index(
        "ix_job_retry_requests_job",
        "job_retry_requests",
        ["job_id", "created_at"],
    )
    op.create_table(
        "asr_call_logs",
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("operation", sa.String(length=16), nullable=False),
        sa.Column("provider", sa.String(length=64), nullable=False),
        sa.Column("provider_job_id", sa.String(length=255), nullable=True),
        sa.Column("request_id", sa.String(length=255), nullable=True),
        sa.Column("duration_ms", sa.BigInteger(), nullable=True),
        sa.Column("outcome", sa.String(length=16), nullable=False),
        sa.Column("error_code", sa.String(length=128), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "operation IN ('submit', 'status', 'result')",
            name="asr_call_operation",
        ),
        sa.CheckConstraint(
            "outcome IN ('success', 'failure')",
            name="asr_call_outcome",
        ),
        sa.CheckConstraint(
            "duration_ms IS NULL OR duration_ms >= 0",
            name="asr_call_duration_nonnegative",
        ),
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["processing_tasks.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_asr_call_logs_vault_id", "asr_call_logs", ["vault_id"])
    op.create_index(
        "ix_asr_call_logs_job_created",
        "asr_call_logs",
        ["job_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_table("asr_call_logs")
    op.drop_table("job_retry_requests")
    op.drop_table("transcript_segments")
    op.drop_table("transcripts")
    op.drop_index(
        "ix_processing_tasks_transcription_claim",
        table_name="processing_tasks",
    )
    op.execute(
        """
        UPDATE processing_tasks
        SET status = 'queued'
        WHERE status IN ('submitting', 'retrying')
        """
    )

    dialect_name = op.get_bind().dialect.name
    if dialect_name == "sqlite":
        with op.batch_alter_table(
            "processing_tasks",
            recreate="always",
        ) as batch:
            batch.drop_constraint(
                "fk_processing_tasks_audio_id_audio_files",
                type_="foreignkey",
            )
            batch.drop_constraint(
                "task_attempt_count_within_max",
                type_="check",
            )
            batch.drop_constraint(
                "active_task_has_lease",
                type_="check",
            )
            batch.drop_constraint(
                "task_status",
                type_="check",
            )
            for column_name in (
                "submitted_at",
                "provider_duration_ms",
                "provider_request_id",
                "provider_status",
                "provider_job_id",
                "provider",
                "next_retry_at",
                "attempt_count",
                "audio_id",
            ):
                batch.drop_column(column_name)
            batch.alter_column(
                "status",
                existing_type=sa.String(length=10),
                type_=sa.String(length=9),
                existing_nullable=False,
            )
            batch.create_check_constraint(
                "task_status",
                f"status IN ({_D2_STATUSES})",
            )
            batch.create_check_constraint(
                "running_task_has_lease",
                (
                    "status <> 'running' OR "
                    "(lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)"
                ),
            )
    else:
        op.drop_constraint(
            "fk_processing_tasks_audio_id_audio_files",
            "processing_tasks",
            type_="foreignkey",
        )
        op.drop_constraint(
            "task_attempt_count_within_max",
            "processing_tasks",
            type_="check",
        )
        op.drop_constraint(
            "active_task_has_lease",
            "processing_tasks",
            type_="check",
        )
        op.drop_constraint(
            "task_status",
            "processing_tasks",
            type_="check",
        )
        for column_name in (
            "submitted_at",
            "provider_duration_ms",
            "provider_request_id",
            "provider_status",
            "provider_job_id",
            "provider",
            "next_retry_at",
            "attempt_count",
            "audio_id",
        ):
            op.drop_column("processing_tasks", column_name)
        op.alter_column(
            "processing_tasks",
            "status",
            existing_type=sa.String(length=10),
            type_=sa.String(length=9),
            existing_nullable=False,
        )
        op.create_check_constraint(
            "task_status",
            "processing_tasks",
            f"status IN ({_D2_STATUSES})",
        )
        op.create_check_constraint(
            "running_task_has_lease",
            "processing_tasks",
            (
                "status <> 'running' OR "
                "(lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)"
            ),
        )
