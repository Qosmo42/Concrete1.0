"""Create the initial knowledge-vault metadata schema.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-07-29
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _enum(*values: str, name: str) -> sa.Enum:
    return sa.Enum(
        *values,
        name=name,
        native_enum=False,
        create_constraint=True,
    )


def upgrade() -> None:
    dialect_name = op.get_bind().dialect.name
    if dialect_name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    json_type: sa.types.TypeEngine = (
        postgresql.JSONB() if dialect_name == "postgresql" else sa.JSON()
    )
    embedding_type: sa.types.TypeEngine = (
        Vector(1536) if dialect_name == "postgresql" else sa.JSON()
    )

    op.create_table(
        "meetings",
        sa.Column("project_id", sa.Uuid(), nullable=True),
        sa.Column(
            "source_type",
            _enum(
                "meeting",
                "dinner",
                "visit",
                "manual_note",
                name="source_type",
            ),
            nullable=False,
            server_default=sa.text("'meeting'"),
        ),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("source_timezone", sa.String(length=64), nullable=False),
        sa.Column(
            "classification",
            _enum("L0", "L1", "L2", "L3", name="classification"),
            nullable=False,
            server_default=sa.text("'L2'"),
        ),
        sa.Column("capture_device_id", sa.String(length=255), nullable=False),
        sa.Column("client_version", sa.String(length=64), nullable=False),
        sa.Column(
            "participant_refs",
            json_type,
            nullable=False,
            server_default=sa.text("'[]'"),
        ),
        sa.Column(
            "capture_state",
            _enum("idle", "recording", "paused", "sealed", name="capture_state"),
            nullable=False,
            server_default=sa.text("'idle'"),
        ),
        sa.Column(
            "sync_state",
            _enum(
                "pending",
                "uploading",
                "frozen",
                "sync_failed",
                name="sync_state",
            ),
            nullable=False,
            server_default=sa.text("'pending'"),
        ),
        sa.Column(
            "ingest_status",
            _enum(
                "captured",
                "queued",
                "compiled",
                "needs_review",
                "archived",
                name="ingest_status",
            ),
            nullable=False,
            server_default=sa.text("'captured'"),
        ),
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
        sa.CheckConstraint(
            "ended_at IS NULL OR ended_at >= started_at",
            name="meeting_time_order",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_meetings_vault_id", "meetings", ["vault_id"])
    op.create_index(
        "ix_meetings_vault_project_ingest",
        "meetings",
        ["vault_id", "project_id", "ingest_status"],
    )
    op.create_index(
        "ix_meetings_vault_started_at",
        "meetings",
        ["vault_id", "started_at"],
    )

    op.create_table(
        "upload_sessions",
        sa.Column("meeting_id", sa.Uuid(), nullable=False),
        sa.Column(
            "asset_kind",
            _enum("audio", "attachment", "document", name="asset_kind"),
            nullable=False,
        ),
        sa.Column(
            "status",
            _enum("open", "frozen", "aborted", name="upload_status"),
            nullable=False,
            server_default=sa.text("'open'"),
        ),
        sa.Column("expected_part_count", sa.Integer(), nullable=False),
        sa.Column("expected_size_bytes", sa.BigInteger(), nullable=False),
        sa.Column(
            "expected_ciphertext_sha256",
            sa.String(length=64),
            nullable=False,
        ),
        sa.Column("object_key", sa.String(length=1024), nullable=False),
        sa.Column("object_version_id", sa.String(length=255), nullable=True),
        sa.Column("manifest_sha256", sa.String(length=64), nullable=True),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("frozen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.CheckConstraint(
            "expected_part_count > 0",
            name="upload_expected_part_count_positive",
        ),
        sa.CheckConstraint(
            "expected_size_bytes >= 0",
            name="upload_expected_size_nonnegative",
        ),
        sa.CheckConstraint(
            (
                "status <> 'frozen' OR "
                "(manifest_sha256 IS NOT NULL AND object_version_id IS NOT NULL "
                "AND frozen_at IS NOT NULL)"
            ),
            name="frozen_upload_has_manifest_and_version",
        ),
        sa.ForeignKeyConstraint(
            ["meeting_id"],
            ["meetings.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "vault_id",
            "idempotency_key",
            name="uq_upload_sessions_vault_idempotency",
        ),
    )
    op.create_index(
        "ix_upload_sessions_meeting_status",
        "upload_sessions",
        ["meeting_id", "status"],
    )
    op.create_index(
        "ix_upload_sessions_vault_id",
        "upload_sessions",
        ["vault_id"],
    )
    op.create_index(
        "ix_upload_sessions_vault_status",
        "upload_sessions",
        ["vault_id", "status"],
    )

    op.create_table(
        "upload_parts",
        sa.Column("upload_id", sa.Uuid(), nullable=False),
        sa.Column("part_number", sa.Integer(), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("etag", sa.String(length=255), nullable=False),
        sa.Column(
            "uploaded_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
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
        sa.CheckConstraint("part_number > 0", name="upload_part_number_positive"),
        sa.CheckConstraint("size_bytes >= 0", name="upload_part_size_nonnegative"),
        sa.ForeignKeyConstraint(
            ["upload_id"],
            ["upload_sessions.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "upload_id",
            "part_number",
            name="uq_upload_parts_upload_part_number",
        ),
    )
    op.create_index("ix_upload_parts_vault_id", "upload_parts", ["vault_id"])
    op.create_index(
        "ix_upload_parts_vault_upload",
        "upload_parts",
        ["vault_id", "upload_id"],
    )
    if dialect_name == "postgresql":
        op.execute(
            """
            CREATE FUNCTION prevent_frozen_upload_part_mutation()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            DECLARE
                target_upload_id uuid;
            BEGIN
                IF TG_OP = 'DELETE' THEN
                    target_upload_id := OLD.upload_id;
                ELSE
                    target_upload_id := NEW.upload_id;
                END IF;
                IF EXISTS (
                    SELECT 1
                    FROM upload_sessions
                    WHERE id = target_upload_id AND status = 'frozen'
                ) THEN
                    RAISE EXCEPTION 'frozen upload parts are immutable'
                        USING ERRCODE = '55000';
                END IF;
                IF TG_OP = 'DELETE' THEN
                    RETURN OLD;
                END IF;
                RETURN NEW;
            END;
            $$
            """
        )
        op.execute(
            """
            CREATE TRIGGER trg_prevent_frozen_upload_part_mutation
            BEFORE INSERT OR UPDATE OR DELETE ON upload_parts
            FOR EACH ROW EXECUTE FUNCTION prevent_frozen_upload_part_mutation()
            """
        )
        op.execute(
            """
            CREATE FUNCTION prevent_frozen_upload_manifest_mutation()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            BEGIN
                IF OLD.status = 'frozen' AND (
                    NEW.status IS DISTINCT FROM OLD.status OR
                    NEW.expected_part_count IS DISTINCT FROM OLD.expected_part_count OR
                    NEW.expected_size_bytes IS DISTINCT FROM OLD.expected_size_bytes OR
                    NEW.expected_ciphertext_sha256
                        IS DISTINCT FROM OLD.expected_ciphertext_sha256 OR
                    NEW.object_key IS DISTINCT FROM OLD.object_key OR
                    NEW.object_version_id IS DISTINCT FROM OLD.object_version_id OR
                    NEW.manifest_sha256 IS DISTINCT FROM OLD.manifest_sha256 OR
                    NEW.frozen_at IS DISTINCT FROM OLD.frozen_at
                ) THEN
                    RAISE EXCEPTION 'frozen upload manifest is immutable'
                        USING ERRCODE = '55000';
                END IF;
                RETURN NEW;
            END;
            $$
            """
        )
        op.execute(
            """
            CREATE TRIGGER trg_prevent_frozen_upload_manifest_mutation
            BEFORE UPDATE ON upload_sessions
            FOR EACH ROW EXECUTE FUNCTION prevent_frozen_upload_manifest_mutation()
            """
        )

    op.create_table(
        "processing_tasks",
        sa.Column(
            "task_type",
            _enum(
                "transcribe",
                "diarize",
                "summarize",
                "extract_knowledge",
                "embed",
                "compile_meeting",
                "qa",
                name="task_type",
            ),
            nullable=False,
        ),
        sa.Column(
            "status",
            _enum(
                "queued",
                "running",
                "succeeded",
                "failed",
                "cancelled",
                name="task_status",
            ),
            nullable=False,
            server_default=sa.text("'queued'"),
        ),
        sa.Column("meeting_id", sa.Uuid(), nullable=True),
        sa.Column("input_upload_id", sa.Uuid(), nullable=True),
        sa.Column("input_artifact_ref", sa.String(length=1024), nullable=True),
        sa.Column("input_snapshot_hash", sa.String(length=64), nullable=False),
        sa.Column("authorization_decision_id", sa.Uuid(), nullable=False),
        sa.Column("requested_by", sa.Uuid(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column(
            "provider_policy",
            _enum(
                "private_only",
                "allow_approved_third_party",
                name="provider_policy",
            ),
            nullable=False,
            server_default=sa.text("'private_only'"),
        ),
        sa.Column(
            "task_metadata",
            json_type,
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
        sa.Column("callback_ref", sa.String(length=255), nullable=True),
        sa.Column("trace_id", sa.String(length=128), nullable=True),
        sa.Column(
            "priority",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "progress",
            sa.SmallInteger(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "attempt",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "max_attempts",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("3"),
        ),
        sa.Column(
            "available_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("lease_owner", sa.String(length=128), nullable=True),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("heartbeat_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "cancel_requested_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
        sa.Column("error_code", sa.String(length=128), nullable=True),
        sa.Column("error_message", sa.String(length=1024), nullable=True),
        sa.Column(
            "error_details",
            json_type,
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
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
        sa.CheckConstraint(
            "progress >= 0 AND progress <= 100",
            name="task_progress_range",
        ),
        sa.CheckConstraint("attempt >= 0", name="task_attempt_nonnegative"),
        sa.CheckConstraint("max_attempts > 0", name="task_max_attempts_positive"),
        sa.CheckConstraint(
            "attempt <= max_attempts",
            name="task_attempt_within_max",
        ),
        sa.CheckConstraint(
            (
                "meeting_id IS NOT NULL OR input_upload_id IS NOT NULL "
                "OR input_artifact_ref IS NOT NULL"
            ),
            name="task_has_input_reference",
        ),
        sa.CheckConstraint(
            ("status <> 'running' OR (lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)"),
            name="running_task_has_lease",
        ),
        sa.ForeignKeyConstraint(
            ["input_upload_id"],
            ["upload_sessions.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["meeting_id"],
            ["meetings.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "vault_id",
            "idempotency_key",
            name="uq_processing_tasks_vault_idempotency",
        ),
    )
    op.create_index(
        "ix_processing_tasks_claim",
        "processing_tasks",
        ["status", "available_at", "priority", "created_at"],
    )
    op.create_index(
        "ix_processing_tasks_vault_id",
        "processing_tasks",
        ["vault_id"],
    )
    op.create_index(
        "ix_processing_tasks_vault_meeting",
        "processing_tasks",
        ["vault_id", "meeting_id", "created_at"],
    )

    op.create_table(
        "processing_results",
        sa.Column("task_id", sa.Uuid(), nullable=False),
        sa.Column(
            "kind",
            _enum(
                "transcript",
                "diarization",
                "summary",
                "knowledge_candidates",
                "embedding_index",
                "answer",
                name="result_kind",
            ),
            nullable=False,
        ),
        sa.Column(
            "status",
            _enum(
                "candidate",
                "needs_review",
                "approved",
                "rejected",
                "superseded",
                name="result_status",
            ),
            nullable=False,
            server_default=sa.text("'candidate'"),
        ),
        sa.Column(
            "schema_version",
            sa.String(length=32),
            nullable=False,
            server_default=sa.text("'1.0'"),
        ),
        sa.Column("artifact_ref", sa.String(length=1024), nullable=False),
        sa.Column("artifact_version_id", sa.String(length=255), nullable=True),
        sa.Column("ciphertext_sha256", sa.String(length=64), nullable=False),
        sa.Column("artifact_size_bytes", sa.BigInteger(), nullable=False),
        sa.Column(
            "encryption_algorithm",
            sa.String(length=64),
            nullable=False,
            server_default=sa.text("'XChaCha20-Poly1305'"),
        ),
        sa.Column(
            "source_citations",
            json_type,
            nullable=False,
            server_default=sa.text("'[]'"),
        ),
        sa.Column("overall_confidence", sa.Float(), nullable=True),
        sa.Column(
            "requires_review",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column(
            "ai_generated_fields",
            json_type,
            nullable=False,
            server_default=sa.text("'[]'"),
        ),
        sa.Column("model_provider", sa.String(length=128), nullable=True),
        sa.Column("model_name", sa.String(length=255), nullable=True),
        sa.Column("prompt_version", sa.String(length=64), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_by", sa.Uuid(), nullable=True),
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
        sa.CheckConstraint(
            ("overall_confidence IS NULL OR (overall_confidence >= 0 AND overall_confidence <= 1)"),
            name="result_confidence_range",
        ),
        sa.CheckConstraint(
            "artifact_size_bytes >= 0",
            name="result_artifact_size_nonnegative",
        ),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["processing_tasks.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "task_id",
            "kind",
            "ciphertext_sha256",
            name="uq_processing_results_task_kind_hash",
        ),
    )
    op.create_index(
        "ix_processing_results_vault_id",
        "processing_results",
        ["vault_id"],
    )
    op.create_index(
        "ix_processing_results_vault_task_status",
        "processing_results",
        ["vault_id", "task_id", "status"],
    )

    op.create_table(
        "knowledge_chunk_indexes",
        sa.Column("object_id", sa.Uuid(), nullable=False),
        sa.Column("object_version", sa.Integer(), nullable=False),
        sa.Column("chunk_index", sa.Integer(), nullable=False),
        sa.Column("object_type", sa.String(length=64), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=True),
        sa.Column(
            "classification",
            _enum("L0", "L1", "L2", "L3", name="classification"),
            nullable=False,
        ),
        sa.Column("source_ref", sa.String(length=1024), nullable=False),
        sa.Column(
            "source_locator",
            json_type,
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
        sa.Column("source_content_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "encrypted_content_ref",
            sa.String(length=1024),
            nullable=False,
        ),
        sa.Column(
            "encrypted_content_version_id",
            sa.String(length=255),
            nullable=True,
        ),
        sa.Column("embedding", embedding_type, nullable=True),
        sa.Column("embedding_model", sa.String(length=255), nullable=True),
        sa.Column(
            "embedding_dimensions",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("1536"),
        ),
        sa.Column(
            "index_metadata",
            json_type,
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
        sa.Column(
            "valid_from",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("valid_to", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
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
        sa.CheckConstraint(
            "object_version > 0",
            name="knowledge_chunk_object_version_positive",
        ),
        sa.CheckConstraint(
            "chunk_index >= 0",
            name="knowledge_chunk_index_nonnegative",
        ),
        sa.CheckConstraint(
            "embedding_dimensions > 0",
            name="knowledge_chunk_embedding_dimensions_positive",
        ),
        sa.CheckConstraint(
            "valid_to IS NULL OR valid_to > valid_from",
            name="knowledge_chunk_validity_order",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "vault_id",
            "object_id",
            "object_version",
            "chunk_index",
            name="uq_knowledge_chunk_object_version_chunk",
        ),
    )
    op.create_index(
        "ix_knowledge_chunk_indexes_vault_id",
        "knowledge_chunk_indexes",
        ["vault_id"],
    )
    op.create_index(
        "ix_knowledge_chunk_indexes_object",
        "knowledge_chunk_indexes",
        ["vault_id", "object_id", "object_version"],
    )
    op.create_index(
        "ix_knowledge_chunk_indexes_scope",
        "knowledge_chunk_indexes",
        ["vault_id", "project_id", "classification", "is_active"],
    )
    if dialect_name == "postgresql":
        op.execute(
            "CREATE INDEX ix_knowledge_chunk_indexes_embedding_hnsw "
            "ON knowledge_chunk_indexes USING hnsw "
            "(embedding vector_cosine_ops)"
        )

    op.create_table(
        "audit_events",
        sa.Column("event_type", sa.String(length=128), nullable=False),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("actor_type", sa.String(length=64), nullable=False),
        sa.Column("resource_type", sa.String(length=64), nullable=False),
        sa.Column("resource_id", sa.Uuid(), nullable=True),
        sa.Column("action", sa.String(length=128), nullable=False),
        sa.Column("outcome", sa.String(length=32), nullable=False),
        sa.Column(
            "classification",
            _enum("L0", "L1", "L2", "L3", name="classification"),
            nullable=True,
        ),
        sa.Column("authorization_decision_id", sa.Uuid(), nullable=True),
        sa.Column("request_id", sa.String(length=128), nullable=True),
        sa.Column("trace_id", sa.String(length=128), nullable=True),
        sa.Column(
            "event_metadata",
            json_type,
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
        sa.Column(
            "details_ciphertext_ref",
            sa.String(length=1024),
            nullable=True,
        ),
        sa.Column(
            "details_ciphertext_sha256",
            sa.String(length=64),
            nullable=True,
        ),
        sa.Column(
            "reversible",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("reversal_event_id", sa.Uuid(), nullable=True),
        sa.Column("retain_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            ("details_ciphertext_ref IS NOT NULL OR details_ciphertext_sha256 IS NULL"),
            name="audit_details_hash_requires_ref",
        ),
        sa.ForeignKeyConstraint(
            ["reversal_event_id"],
            ["audit_events.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_audit_events_request_id",
        "audit_events",
        ["request_id"],
    )
    op.create_index(
        "ix_audit_events_resource",
        "audit_events",
        ["vault_id", "resource_type", "resource_id", "occurred_at"],
    )
    op.create_index(
        "ix_audit_events_vault_id",
        "audit_events",
        ["vault_id"],
    )
    op.create_index(
        "ix_audit_events_vault_occurred",
        "audit_events",
        ["vault_id", "occurred_at"],
    )


def downgrade() -> None:
    dialect_name = op.get_bind().dialect.name
    if dialect_name == "postgresql":
        op.execute(
            "DROP TRIGGER IF EXISTS trg_prevent_frozen_upload_manifest_mutation "
            "ON upload_sessions"
        )
        op.execute(
            "DROP FUNCTION IF EXISTS prevent_frozen_upload_manifest_mutation()"
        )
        op.execute(
            "DROP TRIGGER IF EXISTS trg_prevent_frozen_upload_part_mutation "
            "ON upload_parts"
        )
        op.execute(
            "DROP FUNCTION IF EXISTS prevent_frozen_upload_part_mutation()"
        )
    op.drop_table("audit_events")
    op.drop_table("knowledge_chunk_indexes")
    op.drop_table("processing_results")
    op.drop_table("processing_tasks")
    op.drop_table("upload_parts")
    op.drop_table("upload_sessions")
    op.drop_table("meetings")
    # The vector extension may be shared by other schemas; leave it installed.
