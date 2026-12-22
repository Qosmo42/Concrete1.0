"""Add project-scoped people and meeting speaker identity bindings.

Revision ID: 0009_people_speaker_bindings
Revises: 0008_knowledge_object_active
Create Date: 2026-08-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009_people_speaker_bindings"
down_revision: str | None = "0008_knowledge_object_active"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _classification() -> sa.Enum:
    return sa.Enum(
        "L0",
        "L1",
        "L2",
        "L3",
        name="classification",
        native_enum=False,
        create_constraint=True,
    )


def upgrade() -> None:
    op.create_table(
        "people",
        sa.Column("display_name", sa.String(length=255), nullable=False),
        sa.Column("organization", sa.String(length=255), nullable=True),
        sa.Column("title", sa.String(length=255), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("classification", _classification(), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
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
            "length(trim(display_name)) > 0",
            name="person_display_name_not_blank",
        ),
        sa.CheckConstraint("row_version > 0", name="person_row_version_positive"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_people_vault_id", "people", ["vault_id"])
    op.create_index(
        "ix_people_scope",
        "people",
        ["vault_id", "project_id", "classification", "deleted_at"],
    )
    op.create_index(
        "ix_people_vault_created",
        "people",
        ["vault_id", "created_at", "id"],
    )
    op.create_index(
        "ix_people_vault_organization",
        "people",
        ["vault_id", "organization"],
    )

    op.create_table(
        "speaker_identity_bindings",
        sa.Column("meeting_id", sa.Uuid(), nullable=False),
        sa.Column("speaker_label", sa.String(length=255), nullable=False),
        sa.Column("person_id", sa.Uuid(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("confirmed_by", sa.Uuid(), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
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
            "length(trim(speaker_label)) > 0",
            name="speaker_identity_label_not_blank",
        ),
        sa.CheckConstraint("version > 0", name="speaker_identity_version_positive"),
        sa.ForeignKeyConstraint(
            ["meeting_id"],
            ["meetings.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["person_id"],
            ["people.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "meeting_id",
            "speaker_label",
            name="uq_speaker_identity_meeting_label",
        ),
    )
    op.create_index(
        "ix_speaker_identity_bindings_vault_id",
        "speaker_identity_bindings",
        ["vault_id"],
    )
    op.create_index(
        "ix_speaker_identity_person_meeting",
        "speaker_identity_bindings",
        ["person_id", "meeting_id"],
    )
    op.create_index(
        "ix_speaker_identity_vault_meeting",
        "speaker_identity_bindings",
        ["vault_id", "meeting_id"],
    )


def downgrade() -> None:
    op.drop_table("speaker_identity_bindings")
    op.drop_table("people")
