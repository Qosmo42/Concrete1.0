"""Add relationships, authorization profiles, privacy settings, and encrypted backups.

Revision ID: 0012_feature_freeze
Revises: 0012_d13_governance
Create Date: 2026-08-14
"""

import importlib
from collections.abc import Sequence
from datetime import datetime
from pathlib import PurePosixPath
from uuid import UUID

import sqlalchemy as sa
from alembic import op

revision: str = "0012_feature_freeze"
down_revision: str | None = "0012_d13_governance"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _datetime_value(value: object) -> object:
    if isinstance(value, str):
        return datetime.fromisoformat(value)
    return value


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    ]


def upgrade() -> None:
    # D13 landed independently while this stricter D14 schema was being built.
    # Replace that same-day draft schema before installing the final contract so
    # Alembic retains one linear history instead of two incompatible heads.
    bind = op.get_bind()
    legacy_backups = list(
        bind.execute(
            sa.text(
                "SELECT id, vault_id, storage_ref, sha256, size_bytes, status, "
                "created_by, verified_at, created_at, updated_at FROM encrypted_backups"
            )
        ).mappings()
    )
    d13 = importlib.import_module("migrations.versions.0012_d13_governance")
    d13.downgrade()

    op.create_table(
        "person_relationships",
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("source_person_id", sa.Uuid(), nullable=False),
        sa.Column("target_person_id", sa.Uuid(), nullable=False),
        sa.Column("relationship_type", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("classification", sa.String(length=2), nullable=False),
        sa.Column(
            "review_status",
            sa.String(length=16),
            nullable=False,
            server_default="needs_review",
        ),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.Column("valid_from", sa.DateTime(timezone=True), nullable=True),
        sa.Column("valid_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("row_version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        *_timestamps(),
        sa.CheckConstraint(
            "source_person_id <> target_person_id", name="relationship_distinct_people"
        ),
        sa.CheckConstraint(
            "relationship_type IN ('colleague', 'supervisor_subordinate', 'customer', "
            "'partner', 'project_member', 'supplier', 'custom')",
            name="relationship_type",
        ),
        sa.CheckConstraint(
            "classification IN ('L0', 'L1', 'L2', 'L3')",
            name="relationship_classification",
        ),
        sa.CheckConstraint(
            "review_status IN ('needs_review', 'confirmed', 'rejected')",
            name="relationship_review_status",
        ),
        sa.CheckConstraint("length(trim(title)) > 0", name="relationship_title_not_blank"),
        sa.CheckConstraint(
            "confidence IS NULL OR (confidence >= 0 AND confidence <= 1)",
            name="relationship_confidence_range",
        ),
        sa.CheckConstraint(
            "valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from",
            name="relationship_validity_order",
        ),
        sa.CheckConstraint("row_version > 0", name="relationship_row_version_positive"),
        sa.ForeignKeyConstraint(["source_person_id"], ["people.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["target_person_id"], ["people.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_person_relationships_vault_id", "person_relationships", ["vault_id"])
    op.create_index(
        "ix_person_relationships_scope",
        "person_relationships",
        ["vault_id", "project_id", "classification", "review_status", "deleted_at"],
    )
    op.create_index(
        "ix_person_relationships_people",
        "person_relationships",
        ["vault_id", "source_person_id", "target_person_id"],
    )
    op.create_index(
        "ix_person_relationships_created",
        "person_relationships",
        ["vault_id", "created_at", "id"],
    )

    op.create_table(
        "relationship_evidence",
        sa.Column("relationship_id", sa.Uuid(), nullable=False),
        sa.Column("meeting_id", sa.Uuid(), nullable=False),
        sa.Column("candidate_id", sa.Uuid(), nullable=False),
        sa.Column("segment_id", sa.Uuid(), nullable=False),
        sa.Column("source_content_hash", sa.String(length=64), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("length(source_content_hash) = 64", name="relationship_evidence_sha256"),
        sa.ForeignKeyConstraint(
            ["relationship_id"], ["person_relationships.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(["meeting_id"], ["meetings.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["candidate_id"], ["analysis_candidates.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["segment_id"], ["transcript_segments.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "relationship_id",
            "meeting_id",
            "candidate_id",
            "segment_id",
            name="uq_relationship_evidence_source",
        ),
    )
    op.create_index(
        "ix_relationship_evidence_relationship",
        "relationship_evidence",
        ["relationship_id", "created_at"],
    )
    op.create_index(
        "ix_relationship_evidence_source",
        "relationship_evidence",
        ["meeting_id", "candidate_id", "segment_id"],
    )

    op.create_table(
        "project_authorization_profiles",
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("status", sa.String(length=8), nullable=False, server_default="draft"),
        sa.Column("classification_max", sa.String(length=2), nullable=False),
        sa.Column(
            "allowed_object_types", sa.JSON(), nullable=False, server_default=sa.text("'[]'")
        ),
        sa.Column("allowed_person_ids", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("forbidden_topics", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column(
            "allowed_provider_policy",
            sa.String(length=28),
            nullable=False,
            server_default="private_only",
        ),
        sa.Column("require_citations", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("require_confirmation", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("row_version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        *_timestamps(),
        sa.CheckConstraint(
            "status IN ('draft', 'active', 'inactive')",
            name="authorization_profile_status",
        ),
        sa.CheckConstraint(
            "classification_max IN ('L0', 'L1', 'L2', 'L3')",
            name="authorization_classification_max",
        ),
        sa.CheckConstraint(
            "allowed_provider_policy IN ('private_only', 'allow_approved_third_party')",
            name="authorization_provider_policy",
        ),
        sa.CheckConstraint("length(trim(name)) > 0", name="authorization_profile_name_not_blank"),
        sa.CheckConstraint("row_version > 0", name="authorization_profile_row_version_positive"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_project_authorization_profiles_vault_id",
        "project_authorization_profiles",
        ["vault_id"],
    )
    op.create_index(
        "ix_project_authorization_profiles_scope",
        "project_authorization_profiles",
        ["vault_id", "project_id", "status", "deleted_at"],
    )
    op.create_index(
        "ix_project_authorization_profiles_created",
        "project_authorization_profiles",
        ["vault_id", "created_at", "id"],
    )

    op.create_table(
        "authorization_decisions",
        sa.Column("profile_id", sa.Uuid(), nullable=False),
        sa.Column("profile_version", sa.Integer(), nullable=False),
        sa.Column("question_hash", sa.String(length=64), nullable=False),
        sa.Column("outcome", sa.String(length=32), nullable=False),
        sa.Column("reason_code", sa.String(length=128), nullable=True),
        sa.Column("decision_metadata", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        *_timestamps(),
        sa.ForeignKeyConstraint(
            ["profile_id"], ["project_authorization_profiles.id"], ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_authorization_decisions_vault_id", "authorization_decisions", ["vault_id"])
    op.create_index(
        "ix_authorization_decisions_profile_created",
        "authorization_decisions",
        ["profile_id", "created_at"],
    )

    op.create_table(
        "privacy_settings",
        sa.Column(
            "default_meeting_classification",
            sa.String(length=2),
            nullable=False,
            server_default="L2",
        ),
        sa.Column(
            "default_person_classification",
            sa.String(length=2),
            nullable=False,
            server_default="L2",
        ),
        sa.Column(
            "question_audio_retention_hours",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("24"),
        ),
        sa.Column(
            "answer_audio_retention_hours",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("24"),
        ),
        sa.Column("allow_third_party_asr", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "allow_third_party_model", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
        sa.Column("allow_third_party_tts", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "allow_save_voice_answers", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
        sa.Column("allow_export_l3", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("auto_cleanup_policy", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("row_version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        *_timestamps(),
        sa.CheckConstraint(
            "default_meeting_classification IN ('L0', 'L1', 'L2', 'L3')",
            name="privacy_default_meeting_classification",
        ),
        sa.CheckConstraint(
            "default_person_classification IN ('L0', 'L1', 'L2', 'L3')",
            name="privacy_default_person_classification",
        ),
        sa.CheckConstraint(
            "question_audio_retention_hours >= 0",
            name="privacy_question_retention_nonnegative",
        ),
        sa.CheckConstraint(
            "answer_audio_retention_hours >= 0",
            name="privacy_answer_retention_nonnegative",
        ),
        sa.CheckConstraint("row_version > 0", name="privacy_version_positive"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("vault_id", name="uq_privacy_settings_vault"),
    )
    op.create_index("ix_privacy_settings_vault_id", "privacy_settings", ["vault_id"])

    op.create_table(
        "privacy_cleanup_previews",
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("settings_version", sa.Integer(), nullable=False),
        sa.Column("artifact_refs", sa.JSON(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("question_audio_count", sa.Integer(), nullable=False),
        sa.Column("answer_audio_count", sa.Integer(), nullable=False),
        sa.Column("reclaimable_bytes", sa.BigInteger(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        *_timestamps(),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash", name="uq_privacy_cleanup_preview_token"),
    )
    op.create_index(
        "ix_privacy_cleanup_previews_vault_id", "privacy_cleanup_previews", ["vault_id"]
    )
    op.create_index(
        "ix_privacy_cleanup_previews_expiry",
        "privacy_cleanup_previews",
        ["vault_id", "expires_at", "used_at"],
    )

    op.create_table(
        "backup_records",
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("status", sa.String(length=8), nullable=False, server_default="ready"),
        sa.Column("format_version", sa.Integer(), nullable=False),
        sa.Column("migration_revision", sa.String(length=128), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("package_sha256", sa.String(length=64), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        *_timestamps(),
        sa.CheckConstraint("status IN ('ready', 'deleted')", name="backup_status"),
        sa.CheckConstraint("size_bytes > 0", name="backup_size_positive"),
        sa.CheckConstraint("length(package_sha256) = 64", name="backup_package_sha256"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("vault_id", "filename", name="uq_backup_records_filename"),
    )
    op.create_index("ix_backup_records_vault_id", "backup_records", ["vault_id"])
    op.create_index(
        "ix_backup_records_vault_created",
        "backup_records",
        ["vault_id", "created_at", "id"],
    )
    if legacy_backups:
        backup_records = sa.table(
            "backup_records",
            sa.column("filename", sa.String()),
            sa.column("status", sa.String()),
            sa.column("format_version", sa.Integer()),
            sa.column("migration_revision", sa.String()),
            sa.column("size_bytes", sa.BigInteger()),
            sa.column("package_sha256", sa.String()),
            sa.column("created_by", sa.Uuid()),
            sa.column("verified_at", sa.DateTime(timezone=True)),
            sa.column("deleted_at", sa.DateTime(timezone=True)),
            sa.column("id", sa.Uuid()),
            sa.column("vault_id", sa.Uuid()),
            sa.column("created_at", sa.DateTime(timezone=True)),
            sa.column("updated_at", sa.DateTime(timezone=True)),
        )
        migrated_rows = []
        for row in legacy_backups:
            storage_ref = PurePosixPath(str(row["storage_ref"]))
            filename = storage_ref.name
            try:
                legacy_id = UUID(filename.removesuffix(".kvb"))
            except ValueError as exc:
                raise RuntimeError(
                    "legacy backup has an invalid controlled storage reference"
                ) from exc
            if (
                storage_ref.parts[:1] != ("backups",)
                or storage_ref.suffix != ".kvb"
                or legacy_id != UUID(str(row["id"]))
            ):
                raise RuntimeError("legacy backup has an invalid controlled storage reference")
            migrated_rows.append(
                {
                    "filename": filename,
                    "status": "ready",
                    "format_version": 1,
                    "migration_revision": "0012_d13_governance",
                    "size_bytes": row["size_bytes"],
                    "package_sha256": row["sha256"],
                    "created_by": UUID(str(row["created_by"])),
                    "verified_at": _datetime_value(row["verified_at"]),
                    "deleted_at": None,
                    "id": UUID(str(row["id"])),
                    "vault_id": UUID(str(row["vault_id"])),
                    "created_at": _datetime_value(row["created_at"]),
                    "updated_at": _datetime_value(row["updated_at"]),
                }
            )
        op.bulk_insert(backup_records, migrated_rows)

    op.create_table(
        "backup_restore_previews",
        sa.Column("backup_id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("backup_sha256", sa.String(length=64), nullable=False),
        sa.Column("impact_summary", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        *_timestamps(),
        sa.ForeignKeyConstraint(["backup_id"], ["backup_records.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash", name="uq_backup_restore_preview_token"),
    )
    op.create_index("ix_backup_restore_previews_vault_id", "backup_restore_previews", ["vault_id"])
    op.create_index(
        "ix_backup_restore_previews_expiry",
        "backup_restore_previews",
        ["vault_id", "backup_id", "expires_at", "used_at"],
    )

    with op.batch_alter_table("voice_qa_sessions") as batch:
        batch.add_column(
            sa.Column("external_mode", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch.add_column(sa.Column("authorization_profile_id", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("authorization_profile_version", sa.Integer(), nullable=True))
        batch.add_column(
            sa.Column(
                "requires_confirmation", sa.Boolean(), nullable=False, server_default=sa.false()
            )
        )
        batch.create_foreign_key(
            "fk_voice_qa_sessions_auth_profile",
            "project_authorization_profiles",
            ["authorization_profile_id"],
            ["id"],
            ondelete="RESTRICT",
        )
    with op.batch_alter_table("voice_qa_turns") as batch:
        batch.add_column(
            sa.Column(
                "requires_confirmation",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )


def downgrade() -> None:
    bind = op.get_bind()
    legacy_backups = [
        row
        for row in bind.execute(
            sa.text(
                "SELECT id, vault_id, filename, package_sha256, size_bytes, status, "
                "created_by, verified_at, created_at, updated_at, migration_revision "
                "FROM backup_records"
            )
        ).mappings()
        if row["migration_revision"] == "0012_d13_governance"
    ]
    with op.batch_alter_table("voice_qa_turns") as batch:
        batch.drop_column("requires_confirmation")
    with op.batch_alter_table("voice_qa_sessions") as batch:
        batch.drop_constraint(
            "fk_voice_qa_sessions_auth_profile",
            type_="foreignkey",
        )
        batch.drop_column("requires_confirmation")
        batch.drop_column("authorization_profile_version")
        batch.drop_column("authorization_profile_id")
        batch.drop_column("external_mode")

    op.drop_table("backup_restore_previews")
    op.drop_table("backup_records")
    op.drop_table("privacy_cleanup_previews")
    op.drop_table("privacy_settings")
    op.drop_table("authorization_decisions")
    op.drop_table("project_authorization_profiles")
    op.drop_table("relationship_evidence")
    op.drop_table("person_relationships")

    # Recreate the immediate predecessor exactly; a subsequent downgrade to
    # 0011_voice_qa will then run the D13 migration's own downgrade normally.
    d13 = importlib.import_module("migrations.versions.0012_d13_governance")
    d13.upgrade()
    if legacy_backups:
        encrypted_backups = sa.table(
            "encrypted_backups",
            sa.column("storage_ref", sa.String()),
            sa.column("sha256", sa.String()),
            sa.column("size_bytes", sa.BigInteger()),
            sa.column("scope", sa.String()),
            sa.column("status", sa.String()),
            sa.column("created_by", sa.Uuid()),
            sa.column("verified_at", sa.DateTime(timezone=True)),
            sa.column("last_restore_at", sa.DateTime(timezone=True)),
            sa.column("rollback_status", sa.String()),
            sa.column("id", sa.Uuid()),
            sa.column("vault_id", sa.Uuid()),
            sa.column("created_at", sa.DateTime(timezone=True)),
            sa.column("updated_at", sa.DateTime(timezone=True)),
        )
        op.bulk_insert(
            encrypted_backups,
            [
                {
                    "storage_ref": PurePosixPath("backups", row["filename"]).as_posix(),
                    "sha256": row["package_sha256"],
                    "size_bytes": row["size_bytes"],
                    "scope": "configuration",
                    "status": "ready",
                    "created_by": UUID(str(row["created_by"])),
                    "verified_at": _datetime_value(row["verified_at"]),
                    "last_restore_at": None,
                    "rollback_status": None,
                    "id": UUID(str(row["id"])),
                    "vault_id": UUID(str(row["vault_id"])),
                    "created_at": _datetime_value(row["created_at"]),
                    "updated_at": _datetime_value(row["updated_at"]),
                }
                for row in legacy_backups
            ],
        )
