"""Store meeting-analysis review candidates as independent versioned rows.

Revision ID: 0005_analysis_candidates
Revises: 0004_meeting_analysis
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from datetime import datetime
from typing import Any
from uuid import UUID

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005_analysis_candidates"
down_revision: str | None = "0004_meeting_analysis"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_JSON = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")
_CATEGORIES = (
    ("key_points", "key_point"),
    ("decisions", "decision"),
    ("action_items", "action_item"),
)


def _json_array(value: object, *, analysis_id: UUID, field: str) -> list[dict[str, Any]]:
    if isinstance(value, str):
        value = json.loads(value)
    if value is None:
        return []
    if not isinstance(value, list) or any(not isinstance(item, dict) for item in value):
        raise RuntimeError(
            f"meeting_analyses.{field} is not a candidate array for analysis {analysis_id}"
        )
    return value


def _optional_datetime(value: object) -> datetime | None:
    if value is None or isinstance(value, datetime):
        return value
    normalized = str(value).strip()
    if not normalized:
        return None
    if normalized.endswith("Z"):
        normalized = f"{normalized[:-1]}+00:00"
    return datetime.fromisoformat(normalized)


def _candidate_rows(bind: sa.Connection) -> list[dict[str, object]]:
    analyses = sa.table(
        "meeting_analyses",
        sa.column("id", sa.Uuid()),
        sa.column("vault_id", sa.Uuid()),
        sa.column("key_points", _JSON),
        sa.column("decisions", _JSON),
        sa.column("action_items", _JSON),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    rows: list[dict[str, object]] = []
    for analysis in bind.execute(sa.select(analyses)).mappings():
        analysis_id = analysis["id"]
        for field, category in _CATEGORIES:
            candidates = _json_array(
                analysis[field],
                analysis_id=analysis_id,
                field=field,
            )
            for position, candidate in enumerate(candidates):
                try:
                    candidate_id = UUID(str(candidate["candidate_id"]))
                    title = str(candidate["title"])
                    content = str(candidate["content"])
                    confidence = float(candidate["confidence"])
                    source_segment_ids = [
                        str(UUID(str(source_id)))
                        for source_id in candidate["source_segment_ids"]
                    ]
                except (KeyError, TypeError, ValueError) as exc:
                    raise RuntimeError(
                        "invalid D4 candidate in "
                        f"meeting_analyses.{field} for analysis {analysis_id}"
                    ) from exc
                if not title.strip() or not content.strip() or not source_segment_ids:
                    raise RuntimeError(
                        "incomplete D4 candidate in "
                        f"meeting_analyses.{field} for analysis {analysis_id}"
                    )
                owner_value = candidate.get("owner")
                owner = str(owner_value) if owner_value is not None else None
                due_at = _optional_datetime(candidate.get("due_at"))
                rows.append(
                    {
                        "id": candidate_id,
                        "vault_id": analysis["vault_id"],
                        "analysis_id": analysis_id,
                        "category": category,
                        "position": position,
                        "original_title": title,
                        "original_content": content,
                        "original_owner": owner,
                        "original_due_at": due_at,
                        "title": title,
                        "content": content,
                        "owner": owner,
                        "due_at": due_at,
                        "confidence": confidence,
                        "source_segment_ids": source_segment_ids,
                        "review_status": "needs_review",
                        "reviewer_id": None,
                        "reviewed_at": None,
                        "created_at": analysis["created_at"],
                        "updated_at": analysis["updated_at"],
                        "row_version": 1,
                    }
                )
    return rows


def upgrade() -> None:
    op.create_table(
        "analysis_candidates",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vault_id", sa.Uuid(), nullable=False),
        sa.Column("analysis_id", sa.Uuid(), nullable=False),
        sa.Column("category", sa.String(length=32), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("original_title", sa.String(length=512), nullable=False),
        sa.Column("original_content", sa.Text(), nullable=False),
        sa.Column("original_owner", sa.String(length=255), nullable=True),
        sa.Column("original_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("title", sa.String(length=512), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("owner", sa.String(length=255), nullable=True),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("confidence", sa.Float(), nullable=False),
        sa.Column("source_segment_ids", _JSON, nullable=False),
        sa.Column(
            "review_status",
            sa.String(length=32),
            server_default="needs_review",
            nullable=False,
        ),
        sa.Column("reviewer_id", sa.Uuid(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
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
            "category IN ('key_point', 'decision', 'action_item')",
            name=op.f("ck_analysis_candidates_analysis_candidate_category"),
        ),
        sa.CheckConstraint(
            "review_status IN ('needs_review', 'approved', 'rejected')",
            name=op.f("ck_analysis_candidates_analysis_candidate_review_status"),
        ),
        sa.CheckConstraint(
            "position >= 0",
            name=op.f("ck_analysis_candidates_analysis_candidate_position_nonnegative"),
        ),
        sa.CheckConstraint(
            "length(trim(original_title)) > 0",
            name=op.f("ck_analysis_candidates_analysis_candidate_original_title_not_blank"),
        ),
        sa.CheckConstraint(
            "length(trim(original_content)) > 0",
            name=op.f("ck_analysis_candidates_analysis_candidate_original_content_not_blank"),
        ),
        sa.CheckConstraint(
            "length(trim(title)) > 0",
            name=op.f("ck_analysis_candidates_analysis_candidate_title_not_blank"),
        ),
        sa.CheckConstraint(
            "length(trim(content)) > 0",
            name=op.f("ck_analysis_candidates_analysis_candidate_content_not_blank"),
        ),
        sa.CheckConstraint(
            "confidence >= 0 AND confidence <= 1",
            name=op.f("ck_analysis_candidates_analysis_candidate_confidence_range"),
        ),
        sa.CheckConstraint(
            "(review_status = 'needs_review' AND reviewer_id IS NULL "
            "AND reviewed_at IS NULL) OR "
            "(review_status IN ('approved', 'rejected') "
            "AND reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL)",
            name=op.f(
                "ck_analysis_candidates_analysis_candidate_review_metadata_consistent"
            ),
        ),
        sa.ForeignKeyConstraint(
            ["analysis_id"],
            ["meeting_analyses.id"],
            name=op.f("fk_analysis_candidates_analysis_id_meeting_analyses"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_analysis_candidates")),
        sa.UniqueConstraint(
            "analysis_id",
            "category",
            "position",
            name=op.f("uq_analysis_candidates_analysis_category_position"),
        ),
    )
    op.create_index(
        op.f("ix_analysis_candidates_vault_id"),
        "analysis_candidates",
        ["vault_id"],
        unique=False,
    )
    op.create_index(
        "ix_analysis_candidates_vault_analysis",
        "analysis_candidates",
        ["vault_id", "analysis_id"],
        unique=False,
    )

    rows = _candidate_rows(op.get_bind())
    if rows:
        candidate_table = sa.table(
            "analysis_candidates",
            sa.column("id", sa.Uuid()),
            sa.column("vault_id", sa.Uuid()),
            sa.column("analysis_id", sa.Uuid()),
            sa.column("category", sa.String()),
            sa.column("position", sa.Integer()),
            sa.column("original_title", sa.String()),
            sa.column("original_content", sa.Text()),
            sa.column("original_owner", sa.String()),
            sa.column("original_due_at", sa.DateTime(timezone=True)),
            sa.column("title", sa.String()),
            sa.column("content", sa.Text()),
            sa.column("owner", sa.String()),
            sa.column("due_at", sa.DateTime(timezone=True)),
            sa.column("confidence", sa.Float()),
            sa.column("source_segment_ids", _JSON),
            sa.column("review_status", sa.String()),
            sa.column("reviewer_id", sa.Uuid()),
            sa.column("reviewed_at", sa.DateTime(timezone=True)),
            sa.column("created_at", sa.DateTime(timezone=True)),
            sa.column("updated_at", sa.DateTime(timezone=True)),
            sa.column("row_version", sa.Integer()),
        )
        op.get_bind().execute(candidate_table.insert(), rows)


def downgrade() -> None:
    op.drop_index(
        "ix_analysis_candidates_vault_analysis",
        table_name="analysis_candidates",
    )
    op.drop_index(
        op.f("ix_analysis_candidates_vault_id"),
        table_name="analysis_candidates",
    )
    op.drop_table("analysis_candidates")
