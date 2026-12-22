"""Add D13 governance: relationships, authorization cards, privacy and exports.

Revision ID: 0012_d13_governance
Revises: 0011_voice_qa
Create Date: 2026-08-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012_d13_governance"
down_revision: str | None = "0011_voice_qa"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "project_authorization_profiles",
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("description", sa.String(length=2000), nullable=True),
        sa.Column("classification_max", sa.String(length=2), nullable=False),
        sa.Column(
            "knowledge_type_whitelist", sa.JSON(), nullable=False, server_default=sa.text("'[]'")
        ),
        sa.Column("person_whitelist", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("prohibited_topics", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("provider_policy", sa.String(length=28), nullable=False),
        sa.Column("require_citations", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column(
            "require_manual_confirmation", sa.Boolean(), nullable=False, server_default=sa.true()
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column("policy_metadata", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("row_version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.CheckConstraint(
            "length(trim(name)) > 0", name="project_authorization_profile_name_not_blank"
        ),
        sa.CheckConstraint(
            "row_version > 0", name="project_authorization_profile_row_version_positive"
        ),
        sa.CheckConstraint(
            "classification_max IN ('L0', 'L1', 'L2', 'L3')", name="profile_classification_max"
        ),
        sa.CheckConstraint(
            "provider_policy IN ('private_only', 'allow_approved_third_party')",
            name="profile_provider_policy",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_project_authorization_profiles_scope",
        "project_authorization_profiles",
        ["vault_id", "project_id", "is_active", "deleted_at"],
    )

    op.create_table(
        "person_relationships",
        sa.Column("source_person_id", sa.Uuid(), nullable=False),
        sa.Column("target_person_id", sa.Uuid(), nullable=False),
        sa.Column("relationship_type", sa.String(length=64), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("classification", sa.String(length=2), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="needs_review"),
        sa.Column("description", sa.String(length=1000), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("reviewed_by", sa.Uuid(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("row_version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.CheckConstraint(
            "source_person_id <> target_person_id", name="person_relationship_distinct_people"
        ),
        sa.CheckConstraint(
            "length(trim(relationship_type)) > 0", name="person_relationship_type_not_blank"
        ),
        sa.CheckConstraint("row_version > 0", name="person_relationship_row_version_positive"),
        sa.CheckConstraint(
            "classification IN ('L0', 'L1', 'L2', 'L3')", name="relationship_classification"
        ),
        sa.CheckConstraint(
            "status IN ('needs_review', 'confirmed', 'rejected')", name="relationship_status"
        ),
        sa.ForeignKeyConstraint(["source_person_id"], ["people.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["target_person_id"], ["people.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_person_relationships_scope",
        "person_relationships",
        ["vault_id", "project_id", "classification", "status", "deleted_at"],
    )
    op.create_index(
        "ix_person_relationships_source",
        "person_relationships",
        ["vault_id", "source_person_id", "created_at"],
    )
    op.create_index(
        "ix_person_relationships_target",
        "person_relationships",
        ["vault_id", "target_person_id", "created_at"],
    )

    op.create_table(
        "relationship_evidence",
        sa.Column("relationship_id", sa.Uuid(), nullable=False),
        sa.Column("meeting_id", sa.Uuid(), nullable=False),
        sa.Column("segment_id", sa.Uuid(), nullable=False),
        sa.Column("start_ms", sa.BigInteger(), nullable=False),
        sa.Column("end_ms", sa.BigInteger(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.ForeignKeyConstraint(
            ["relationship_id"], ["person_relationships.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(["meeting_id"], ["meetings.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["segment_id"], ["transcript_segments.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "relationship_id", "segment_id", name="uq_relationship_evidence_relationship_segment"
        ),
    )
    op.create_index(
        "ix_relationship_evidence_relationship",
        "relationship_evidence",
        ["relationship_id", "created_at"],
    )
    op.create_index(
        "ix_relationship_evidence_meeting", "relationship_evidence", ["vault_id", "meeting_id"]
    )

    op.create_table(
        "privacy_settings",
        sa.Column("default_meeting_classification", sa.String(length=2), nullable=False),
        sa.Column("default_person_classification", sa.String(length=2), nullable=False),
        sa.Column(
            "third_party_asr_enabled", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
        sa.Column(
            "third_party_model_enabled", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
        sa.Column(
            "third_party_tts_enabled", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
        sa.Column(
            "question_audio_retention_hours", sa.Integer(), nullable=False, server_default="24"
        ),
        sa.Column(
            "answer_audio_retention_hours", sa.Integer(), nullable=False, server_default="24"
        ),
        sa.Column("auto_cleanup_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("l3_export_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("row_version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.UniqueConstraint("vault_id", name="uq_privacy_settings_vault"),
        sa.CheckConstraint(
            "question_audio_retention_hours >= 1", name="privacy_question_retention_positive"
        ),
        sa.CheckConstraint(
            "answer_audio_retention_hours >= 1", name="privacy_answer_retention_positive"
        ),
        sa.CheckConstraint("row_version > 0", name="privacy_settings_row_version_positive"),
        sa.CheckConstraint(
            "default_meeting_classification IN ('L0', 'L1', 'L2', 'L3')",
            name="privacy_default_meeting_classification",
        ),
        sa.CheckConstraint(
            "default_person_classification IN ('L0', 'L1', 'L2', 'L3')",
            name="privacy_default_person_classification",
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "encrypted_backups",
        sa.Column("storage_ref", sa.String(length=512), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("scope", sa.String(length=64), nullable=False, server_default="configuration"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="ready"),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_restore_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rollback_status", sa.String(length=32), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("vault_id", "storage_ref", name="uq_encrypted_backup_storage_ref"),
        sa.CheckConstraint("length(sha256) = 64", name="encrypted_backup_sha256_length"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_encrypted_backups_vault_created", "encrypted_backups", ["vault_id", "created_at"]
    )

    op.create_table(
        "secure_exports",
        sa.Column("project_id", sa.Uuid(), nullable=True),
        sa.Column("request_summary", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="queued"),
        sa.Column("include_audio", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("format", sa.String(length=16), nullable=False),
        sa.Column("storage_ref", sa.String(length=512), nullable=True),
        sa.Column("sha256", sa.String(length=64), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=True),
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
        sa.Column("row_version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.CheckConstraint("row_version > 0", name="secure_export_row_version_positive"),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')",
            name="secure_export_status",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_secure_exports_vault_status", "secure_exports", ["vault_id", "status", "created_at"]
    )

    op.add_column(
        "voice_qa_sessions",
        sa.Column("answer_mode", sa.String(length=16), nullable=False, server_default="personal"),
    )
    op.add_column(
        "voice_qa_sessions",
        sa.Column("authorization_profile_id", sa.Uuid(), nullable=True),
    )
    if op.get_bind().dialect.name != "sqlite":
        op.create_foreign_key(
            "fk_voice_qa_sessions_auth_profile",
            "voice_qa_sessions",
            "project_authorization_profiles",
            ["authorization_profile_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        op.create_check_constraint(
            "voice_qa_session_answer_mode",
            "voice_qa_sessions",
            "answer_mode IN ('personal', 'external')",
        )


def downgrade() -> None:
    if op.get_bind().dialect.name != "sqlite":
        op.drop_constraint("voice_qa_session_answer_mode", "voice_qa_sessions", type_="check")
        op.drop_constraint(
            "fk_voice_qa_sessions_auth_profile",
            "voice_qa_sessions",
            type_="foreignkey",
        )
    op.drop_column("voice_qa_sessions", "authorization_profile_id")
    op.drop_column("voice_qa_sessions", "answer_mode")
    op.drop_table("secure_exports")
    op.drop_table("encrypted_backups")
    op.drop_table("privacy_settings")
    op.drop_table("relationship_evidence")
    op.drop_table("person_relationships")
    op.drop_table("project_authorization_profiles")
