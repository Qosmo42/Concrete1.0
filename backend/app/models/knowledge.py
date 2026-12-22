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
from app.db.types import DEFAULT_EMBEDDING_DIMENSIONS, json_type, vector_type
from app.models.enums import (
    AnalysisCandidateCategory,
    Classification,
    KnowledgeIndexStatus,
    enum_type,
)

if TYPE_CHECKING:
    from app.models.analysis import AnalysisCandidate, MeetingAnalysis
    from app.models.meeting import Meeting
    from app.models.processing import ProcessingTask


class KnowledgeObject(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    Base,
):
    __tablename__ = "knowledge_objects"
    __table_args__ = (
        sa.UniqueConstraint(
            "source_candidate_id",
            name="uq_knowledge_objects_source_candidate_id",
        ),
        sa.CheckConstraint(
            "length(trim(title)) > 0",
            name="knowledge_object_title_not_blank",
        ),
        sa.CheckConstraint(
            "length(trim(content)) > 0",
            name="knowledge_object_content_not_blank",
        ),
        sa.CheckConstraint(
            "source_candidate_version > 0",
            name="knowledge_object_source_candidate_version_positive",
        ),
        sa.CheckConstraint(
            "row_version > 0",
            name="knowledge_object_row_version_positive",
        ),
        sa.Index(
            "ix_knowledge_objects_vault_meeting_created",
            "vault_id",
            "meeting_id",
            "created_at",
        ),
        sa.Index(
            "ix_knowledge_objects_scope",
            "vault_id",
            "project_id",
            "classification",
            "index_status",
        ),
        sa.Index(
            "ix_knowledge_objects_vault_active",
            "vault_id",
            "is_active",
            "updated_at",
        ),
    )

    meeting_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meetings.id", ondelete="RESTRICT"),
        nullable=False,
    )
    analysis_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meeting_analyses.id", ondelete="RESTRICT"),
        nullable=False,
    )
    source_candidate_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("analysis_candidates.id", ondelete="RESTRICT"),
        nullable=False,
    )
    object_type: Mapped[AnalysisCandidateCategory] = mapped_column(
        enum_type(
            AnalysisCandidateCategory,
            name="knowledge_object_type",
            length=32,
        ),
        nullable=False,
    )
    project_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        nullable=True,
    )
    classification: Mapped[Classification] = mapped_column(
        enum_type(Classification, name="knowledge_object_classification"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(sa.String(512), nullable=False)
    content: Mapped[str] = mapped_column(sa.Text, nullable=False)
    owner: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    due_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    source_segment_ids: Mapped[list[str]] = mapped_column(
        json_type(),
        nullable=False,
    )
    source_candidate_version: Mapped[int] = mapped_column(
        sa.Integer,
        nullable=False,
    )
    # Content/index-generation version. Index lifecycle updates deliberately do
    # not use VersionedMixin because queued -> indexing -> indexed must not
    # change the version embedded in KnowledgeChunkIndex.object_version.
    row_version: Mapped[int] = mapped_column(
        sa.Integer,
        nullable=False,
        default=1,
        server_default=sa.text("1"),
    )
    index_status: Mapped[KnowledgeIndexStatus] = mapped_column(
        enum_type(
            KnowledgeIndexStatus,
            name="knowledge_index_status",
            length=16,
        ),
        nullable=False,
        default=KnowledgeIndexStatus.PENDING,
        server_default=KnowledgeIndexStatus.PENDING.value,
    )
    index_task_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("processing_tasks.id", ondelete="RESTRICT"),
        nullable=True,
    )
    embedding_model: Mapped[str | None] = mapped_column(
        sa.String(255),
        nullable=True,
    )
    index_error_code: Mapped[str | None] = mapped_column(
        sa.String(128),
        nullable=True,
    )
    indexed_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(
        sa.Boolean,
        nullable=False,
        default=True,
        server_default=sa.true(),
    )

    meeting: Mapped[Meeting] = relationship()
    analysis: Mapped[MeetingAnalysis] = relationship()
    source_candidate: Mapped[AnalysisCandidate] = relationship()
    index_task: Mapped[ProcessingTask | None] = relationship()


class KnowledgeChunkIndex(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "knowledge_chunk_indexes"

    _embedding_hnsw_index = sa.Index(
        "ix_knowledge_chunk_indexes_embedding_hnsw",
        "embedding",
        postgresql_using="hnsw",
        postgresql_ops={"embedding": "vector_cosine_ops"},
    ).ddl_if(dialect="postgresql")

    __table_args__ = (
        sa.UniqueConstraint(
            "vault_id",
            "object_id",
            "object_version",
            "chunk_index",
            name="uq_knowledge_chunk_object_version_chunk",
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
        sa.Index(
            "ix_knowledge_chunk_indexes_scope",
            "vault_id",
            "project_id",
            "classification",
            "is_active",
        ),
        sa.Index(
            "ix_knowledge_chunk_indexes_object",
            "vault_id",
            "object_id",
            "object_version",
        ),
        _embedding_hnsw_index,
    )

    object_id: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    object_version: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    chunk_index: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    object_type: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    project_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        nullable=True,
    )
    classification: Mapped[Classification] = mapped_column(
        enum_type(Classification, name="classification"),
        nullable=False,
    )
    source_ref: Mapped[str] = mapped_column(sa.String(1024), nullable=False)
    source_locator: Mapped[dict[str, Any]] = mapped_column(
        json_type(),
        nullable=False,
        default=dict,
        server_default=sa.text("'{}'"),
    )
    source_content_hash: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    encrypted_content_ref: Mapped[str] = mapped_column(
        sa.String(1024),
        nullable=False,
    )
    encrypted_content_version_id: Mapped[str | None] = mapped_column(
        sa.String(255),
        nullable=True,
    )
    embedding: Mapped[list[float] | None] = mapped_column(
        vector_type(),
        nullable=True,
    )
    embedding_model: Mapped[str | None] = mapped_column(
        sa.String(255),
        nullable=True,
    )
    embedding_dimensions: Mapped[int] = mapped_column(
        sa.Integer,
        nullable=False,
        default=DEFAULT_EMBEDDING_DIMENSIONS,
        server_default=sa.text(str(DEFAULT_EMBEDDING_DIMENSIONS)),
    )
    index_metadata: Mapped[dict[str, Any]] = mapped_column(
        json_type(),
        nullable=False,
        default=dict,
        server_default=sa.text("'{}'"),
    )
    valid_from: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=False,
        server_default=sa.func.now(),
    )
    valid_to: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(
        sa.Boolean,
        nullable=False,
        default=True,
        server_default=sa.true(),
    )
