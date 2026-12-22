from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import (
    Base,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    VersionedMixin,
)
from app.db.types import json_type
from app.models.enums import (
    AnalysisCandidateCategory,
    AnalysisCandidateReviewStatus,
    enum_type,
)

if TYPE_CHECKING:
    from app.models.processing import ProcessingTask
    from app.models.transcription import Transcript


class MeetingAnalysis(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "meeting_analyses"
    __table_args__ = (
        sa.UniqueConstraint("job_id", name="uq_meeting_analyses_job_id"),
        sa.CheckConstraint(
            "review_status = 'needs_review'",
            name="meeting_analysis_needs_review",
        ),
        sa.CheckConstraint(
            "length(trim(summary_title)) > 0",
            name="meeting_analysis_title_not_blank",
        ),
        sa.CheckConstraint(
            "length(trim(summary_overview)) > 0",
            name="meeting_analysis_overview_not_blank",
        ),
        sa.CheckConstraint(
            "model_duration_ms >= 0",
            name="meeting_analysis_duration_nonnegative",
        ),
        sa.Index(
            "ix_meeting_analyses_vault_meeting_created",
            "vault_id",
            "meeting_id",
            "created_at",
        ),
    )

    meeting_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meetings.id", ondelete="RESTRICT"),
        nullable=False,
    )
    audio_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("audio_files.id", ondelete="RESTRICT"),
        nullable=False,
    )
    transcript_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("transcripts.id", ondelete="RESTRICT"),
        nullable=False,
    )
    job_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("processing_tasks.id", ondelete="RESTRICT"),
        nullable=False,
    )
    transcript_hash: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    prompt_version: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    model_provider: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    model_name: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    model_request_id: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    model_duration_ms: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    review_status: Mapped[str] = mapped_column(
        sa.String(32),
        nullable=False,
        default="needs_review",
        server_default="needs_review",
    )
    summary_title: Mapped[str] = mapped_column(sa.String(512), nullable=False)
    summary_overview: Mapped[str] = mapped_column(sa.Text, nullable=False)
    key_points: Mapped[list[dict[str, Any]]] = mapped_column(
        json_type(),
        nullable=False,
        default=list,
        server_default=sa.text("'[]'"),
    )
    decisions: Mapped[list[dict[str, Any]]] = mapped_column(
        json_type(),
        nullable=False,
        default=list,
        server_default=sa.text("'[]'"),
    )
    action_items: Mapped[list[dict[str, Any]]] = mapped_column(
        json_type(),
        nullable=False,
        default=list,
        server_default=sa.text("'[]'"),
    )

    job: Mapped[ProcessingTask] = relationship()
    transcript: Mapped[Transcript] = relationship()
    candidates: Mapped[list[AnalysisCandidate]] = relationship(
        back_populates="analysis",
        cascade="all, delete-orphan",
        lazy="selectin",
        order_by="AnalysisCandidate.position",
    )


class AnalysisCandidate(
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "analysis_candidates"
    __table_args__ = (
        sa.UniqueConstraint(
            "analysis_id",
            "category",
            "position",
            name="uq_analysis_candidates_analysis_category_position",
        ),
        sa.CheckConstraint(
            "position >= 0",
            name="analysis_candidate_position_nonnegative",
        ),
        sa.CheckConstraint(
            "length(trim(original_title)) > 0",
            name="analysis_candidate_original_title_not_blank",
        ),
        sa.CheckConstraint(
            "length(trim(original_content)) > 0",
            name="analysis_candidate_original_content_not_blank",
        ),
        sa.CheckConstraint(
            "length(trim(title)) > 0",
            name="analysis_candidate_title_not_blank",
        ),
        sa.CheckConstraint(
            "length(trim(content)) > 0",
            name="analysis_candidate_content_not_blank",
        ),
        sa.CheckConstraint(
            "confidence >= 0 AND confidence <= 1",
            name="analysis_candidate_confidence_range",
        ),
        sa.CheckConstraint(
            "(review_status = 'needs_review' AND reviewer_id IS NULL "
            "AND reviewed_at IS NULL) OR "
            "(review_status IN ('approved', 'rejected') "
            "AND reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL)",
            name="analysis_candidate_review_metadata_consistent",
        ),
        sa.Index(
            "ix_analysis_candidates_vault_analysis",
            "vault_id",
            "analysis_id",
        ),
    )

    # D4 already generated this UUID5. There is deliberately no UUID default:
    # every writer must reuse the stable candidate_id instead of inventing one.
    id: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), primary_key=True)
    analysis_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meeting_analyses.id", ondelete="RESTRICT"),
        nullable=False,
    )
    category: Mapped[AnalysisCandidateCategory] = mapped_column(
        enum_type(
            AnalysisCandidateCategory,
            name="analysis_candidate_category",
            length=32,
        ),
        nullable=False,
    )
    position: Mapped[int] = mapped_column(sa.Integer, nullable=False)

    original_title: Mapped[str] = mapped_column(sa.String(512), nullable=False)
    original_content: Mapped[str] = mapped_column(sa.Text, nullable=False)
    original_owner: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    original_due_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )

    title: Mapped[str] = mapped_column(sa.String(512), nullable=False)
    content: Mapped[str] = mapped_column(sa.Text, nullable=False)
    owner: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    due_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )

    confidence: Mapped[float] = mapped_column(sa.Float, nullable=False)
    source_segment_ids: Mapped[list[str]] = mapped_column(
        json_type(),
        nullable=False,
    )
    review_status: Mapped[AnalysisCandidateReviewStatus] = mapped_column(
        enum_type(
            AnalysisCandidateReviewStatus,
            name="analysis_candidate_review_status",
            length=32,
        ),
        nullable=False,
        default=AnalysisCandidateReviewStatus.NEEDS_REVIEW,
        server_default=AnalysisCandidateReviewStatus.NEEDS_REVIEW.value,
    )
    reviewer_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )

    analysis: Mapped[MeetingAnalysis] = relationship(back_populates="candidates")


class AnalysisRetryRequest(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    Base,
):
    __tablename__ = "analysis_retry_requests"
    __table_args__ = (
        sa.UniqueConstraint(
            "vault_id",
            "idempotency_key",
            name="uq_analysis_retry_requests_vault_idempotency",
        ),
        sa.Index("ix_analysis_retry_requests_job_created", "job_id", "created_at"),
    )

    job_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("processing_tasks.id", ondelete="RESTRICT"),
        nullable=False,
    )
    idempotency_key: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    request_fingerprint: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    reason: Mapped[str] = mapped_column(sa.String(255), nullable=False)
