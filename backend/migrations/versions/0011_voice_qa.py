"""Add privacy-preserving voice QA sessions and turns.

Revision ID: 0011_voice_qa
Revises: 0010_dev_local_auth
Create Date: 2026-08-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011_voice_qa"
down_revision: str | None = "0010_dev_local_auth"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TASK_TYPES_D13 = (
    "'transcribe', 'diarize', 'summarize', 'extract_knowledge', "
    "'embed', 'compile_meeting', 'qa', 'voice_qa'"
)
_TASK_TYPES_D12 = (
    "'transcribe', 'diarize', 'summarize', 'extract_knowledge', "
    "'embed', 'compile_meeting', 'qa'"
)


def _replace_task_type_constraint(values: str) -> None:
    dialect = op.get_bind().dialect.name
    if dialect == "sqlite":
        with op.batch_alter_table("processing_tasks", recreate="always") as batch:
            batch.drop_constraint("task_type", type_="check")
            batch.create_check_constraint("task_type", f"task_type IN ({values})")
    else:
        op.drop_constraint("task_type", "processing_tasks", type_="check")
        op.create_check_constraint(
            "task_type", "processing_tasks", f"task_type IN ({values})"
        )


def upgrade() -> None:
    _replace_task_type_constraint(_TASK_TYPES_D13)
    op.create_table(
        "voice_qa_sessions",
        sa.Column("project_id", sa.Uuid(), nullable=True),
        sa.Column("meeting_id", sa.Uuid(), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(length=6), nullable=False, server_default="active"),
        sa.Column("provider_policy", sa.String(length=28), nullable=False),
        sa.Column("classification_max", sa.String(length=2), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("status IN ('active', 'ended')", name="voice_qa_session_status"),
        sa.CheckConstraint(
            "provider_policy IN ('private_only', 'allow_approved_third_party')",
            name="provider_policy",
        ),
        sa.CheckConstraint(
            "classification_max IN ('L0', 'L1', 'L2', 'L3')",
            name="classification",
        ),
        sa.ForeignKeyConstraint(["meeting_id"], ["meetings.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_voice_qa_sessions_vault_id", "voice_qa_sessions", ["vault_id"])
    op.create_index(
        "ix_voice_qa_sessions_scope",
        "voice_qa_sessions",
        ["vault_id", "project_id", "meeting_id"],
    )
    op.create_index(
        "ix_voice_qa_sessions_actor_created",
        "voice_qa_sessions",
        ["created_by", "created_at"],
    )

    op.create_table(
        "voice_qa_turns",
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("sequence", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False, server_default="recorded"),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column("client_version", sa.String(length=64), nullable=False),
        sa.Column("question_audio_ref", sa.String(length=1024), nullable=False),
        sa.Column("question_audio_sha256", sa.String(length=64), nullable=False),
        sa.Column("question_duration_ms", sa.BigInteger(), nullable=False),
        sa.Column("question_text_sha256", sa.String(length=64), nullable=True),
        sa.Column("asr_completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("asr_provider", sa.String(length=64), nullable=True),
        sa.Column("asr_model", sa.String(length=128), nullable=True),
        sa.Column("asr_provider_job_id", sa.String(length=255), nullable=True),
        sa.Column("asr_request_id", sa.String(length=64), nullable=True),
        sa.Column("qa_mode", sa.String(length=64), nullable=True),
        sa.Column("citation_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("citation_refs", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("recent_context_refs", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("answer_text_sha256", sa.String(length=64), nullable=True),
        sa.Column("qa_completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("answer_audio_ref", sa.String(length=1024), nullable=True),
        sa.Column("answer_audio_sha256", sa.String(length=64), nullable=True),
        sa.Column("answer_duration_ms", sa.BigInteger(), nullable=True),
        sa.Column("answer_content_type", sa.String(length=64), nullable=True),
        sa.Column("tts_provider", sa.String(length=64), nullable=True),
        sa.Column("tts_model", sa.String(length=128), nullable=True),
        sa.Column("tts_voice", sa.String(length=128), nullable=True),
        sa.Column("tts_request_id", sa.String(length=64), nullable=True),
        sa.Column("error_code", sa.String(length=128), nullable=True),
        sa.Column("retryable", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("processing_task_id", sa.Uuid(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint(
            "status IN ('recorded', 'transcribing', 'searching', 'answering', "
            "'synthesizing', 'succeeded', 'failed', 'cancelled')",
            name="voice_qa_turn_status",
        ),
        sa.CheckConstraint("sequence > 0", name="voice_qa_turn_sequence_positive"),
        sa.CheckConstraint(
            "question_duration_ms > 0 AND question_duration_ms <= 60000",
            name="voice_qa_question_duration_range",
        ),
        sa.CheckConstraint("length(question_audio_sha256) = 64", name="voice_qa_question_audio_sha256"),
        sa.CheckConstraint(
            "answer_audio_sha256 IS NULL OR length(answer_audio_sha256) = 64",
            name="voice_qa_answer_audio_sha256",
        ),
        sa.ForeignKeyConstraint(["session_id"], ["voice_qa_sessions.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["processing_task_id"], ["processing_tasks.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("session_id", "sequence", name="uq_voice_qa_turn_session_sequence"),
        sa.UniqueConstraint(
            "session_id", "idempotency_key", name="uq_voice_qa_turn_session_idempotency"
        ),
    )
    op.create_index(
        "ix_voice_qa_turns_session_created", "voice_qa_turns", ["session_id", "created_at"]
    )
    op.create_index(
        "ix_voice_qa_turns_status_created", "voice_qa_turns", ["status", "created_at"]
    )


def downgrade() -> None:
    op.drop_table("voice_qa_turns")
    op.drop_table("voice_qa_sessions")
    _replace_task_type_constraint(_TASK_TYPES_D12)
