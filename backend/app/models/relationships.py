from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import (
    Base,
    CreatedAtMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    VersionedMixin,
)
from app.models.enums import (
    Classification,
    RelationshipReviewStatus,
    RelationshipType,
    enum_type,
)

if TYPE_CHECKING:
    from app.models.people import Person


class PersonRelationship(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "person_relationships"
    __table_args__ = (
        sa.CheckConstraint(
            "source_person_id <> target_person_id",
            name="relationship_distinct_people",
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
        sa.Index(
            "ix_person_relationships_scope",
            "vault_id",
            "project_id",
            "classification",
            "review_status",
            "deleted_at",
        ),
        sa.Index(
            "ix_person_relationships_people",
            "vault_id",
            "source_person_id",
            "target_person_id",
        ),
        sa.Index("ix_person_relationships_created", "vault_id", "created_at", "id"),
    )

    project_id: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    source_person_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("people.id", ondelete="RESTRICT"),
        nullable=False,
    )
    target_person_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("people.id", ondelete="RESTRICT"),
        nullable=False,
    )
    relationship_type: Mapped[RelationshipType] = mapped_column(
        enum_type(RelationshipType, name="relationship_type", length=32),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    classification: Mapped[Classification] = mapped_column(
        enum_type(Classification, name="relationship_classification"),
        nullable=False,
    )
    review_status: Mapped[RelationshipReviewStatus] = mapped_column(
        enum_type(
            RelationshipReviewStatus,
            name="relationship_review_status",
            length=16,
        ),
        nullable=False,
        default=RelationshipReviewStatus.NEEDS_REVIEW,
        server_default=RelationshipReviewStatus.NEEDS_REVIEW.value,
    )
    confidence: Mapped[float | None] = mapped_column(sa.Float, nullable=True)
    valid_from: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    valid_until: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    created_by: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)

    source_person: Mapped[Person] = relationship(foreign_keys=[source_person_id])
    target_person: Mapped[Person] = relationship(foreign_keys=[target_person_id])
    evidence: Mapped[list[RelationshipEvidence]] = relationship(
        back_populates="relationship_record",
        lazy="selectin",
        order_by="RelationshipEvidence.created_at",
    )


class RelationshipEvidence(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "relationship_evidence"
    __table_args__ = (
        sa.UniqueConstraint(
            "relationship_id",
            "meeting_id",
            "candidate_id",
            "segment_id",
            name="uq_relationship_evidence_source",
        ),
        sa.CheckConstraint(
            "length(source_content_hash) = 64",
            name="relationship_evidence_sha256",
        ),
        sa.Index(
            "ix_relationship_evidence_relationship",
            "relationship_id",
            "created_at",
        ),
        sa.Index(
            "ix_relationship_evidence_source",
            "meeting_id",
            "candidate_id",
            "segment_id",
        ),
    )

    relationship_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("person_relationships.id", ondelete="RESTRICT"),
        nullable=False,
    )
    meeting_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meetings.id", ondelete="RESTRICT"),
        nullable=False,
    )
    candidate_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("analysis_candidates.id", ondelete="RESTRICT"),
        nullable=False,
    )
    segment_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("transcript_segments.id", ondelete="RESTRICT"),
        nullable=False,
    )
    source_content_hash: Mapped[str] = mapped_column(sa.String(64), nullable=False)

    relationship_record: Mapped[PersonRelationship] = relationship(back_populates="evidence")
