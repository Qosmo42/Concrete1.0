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
    ProviderPolicy,
    ResultKind,
    ResultStatus,
    TaskStatus,
    TaskType,
    enum_type,
)

if TYPE_CHECKING:
    from app.models.meeting import Meeting
    from app.models.upload import UploadSession


class ProcessingTask(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "processing_tasks"
    __table_args__ = (
        sa.UniqueConstraint(
            "vault_id",
            "idempotency_key",
            name="uq_processing_tasks_vault_idempotency",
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
            "attempt_count >= 0 AND attempt_count <= max_attempts",
            name="task_attempt_count_within_max",
        ),
        sa.CheckConstraint(
            (
                "meeting_id IS NOT NULL OR input_upload_id IS NOT NULL "
                "OR input_artifact_ref IS NOT NULL"
            ),
            name="task_has_input_reference",
        ),
        sa.CheckConstraint(
            (
                "status NOT IN ('submitting', 'running') "
                "OR (lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)"
            ),
            name="active_task_has_lease",
        ),
        sa.Index(
            "ix_processing_tasks_claim",
            "status",
            "available_at",
            "priority",
            "created_at",
        ),
        sa.Index(
            "ix_processing_tasks_vault_meeting",
            "vault_id",
            "meeting_id",
            "created_at",
        ),
        sa.Index(
            "ix_processing_tasks_transcription_claim",
            "task_type",
            "status",
            "next_retry_at",
            "lease_expires_at",
            "created_at",
        ),
    )

    task_type: Mapped[TaskType] = mapped_column(
        enum_type(TaskType, name="task_type"),
        nullable=False,
    )
    status: Mapped[TaskStatus] = mapped_column(
        enum_type(TaskStatus, name="task_status"),
        nullable=False,
        default=TaskStatus.QUEUED,
        server_default=TaskStatus.QUEUED.value,
    )
    meeting_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("meetings.id", ondelete="RESTRICT"),
        nullable=True,
    )
    audio_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("audio_files.id", ondelete="RESTRICT", use_alter=True),
        nullable=True,
    )
    input_upload_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("upload_sessions.id", ondelete="RESTRICT"),
        nullable=True,
    )
    input_artifact_ref: Mapped[str | None] = mapped_column(
        sa.String(1024),
        nullable=True,
    )
    input_snapshot_hash: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    authorization_decision_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        nullable=False,
    )
    requested_by: Mapped[UUID] = mapped_column(sa.Uuid(as_uuid=True), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    provider_policy: Mapped[ProviderPolicy] = mapped_column(
        enum_type(ProviderPolicy, name="provider_policy"),
        nullable=False,
        default=ProviderPolicy.PRIVATE_ONLY,
        server_default=ProviderPolicy.PRIVATE_ONLY.value,
    )
    task_metadata: Mapped[dict[str, Any]] = mapped_column(
        json_type(),
        nullable=False,
        default=dict,
        server_default=sa.text("'{}'"),
    )
    callback_ref: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    trace_id: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    priority: Mapped[int] = mapped_column(
        sa.SmallInteger,
        nullable=False,
        default=0,
        server_default=sa.text("0"),
    )
    progress: Mapped[int] = mapped_column(
        sa.SmallInteger,
        nullable=False,
        default=0,
        server_default=sa.text("0"),
    )
    attempt: Mapped[int] = mapped_column(
        sa.Integer,
        nullable=False,
        default=0,
        server_default=sa.text("0"),
    )
    attempt_count: Mapped[int] = mapped_column(
        sa.Integer,
        nullable=False,
        default=0,
        server_default=sa.text("0"),
    )
    max_attempts: Mapped[int] = mapped_column(
        sa.Integer,
        nullable=False,
        default=3,
        server_default=sa.text("3"),
    )
    available_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=False,
        server_default=sa.func.now(),
    )
    next_retry_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    lease_owner: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    lease_expires_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    heartbeat_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    provider: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    provider_job_id: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    provider_status: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    provider_request_id: Mapped[str | None] = mapped_column(
        sa.String(255),
        nullable=True,
    )
    provider_duration_ms: Mapped[int | None] = mapped_column(
        sa.BigInteger,
        nullable=True,
    )
    submitted_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    started_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    finished_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    cancel_requested_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    error_code: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    error_message: Mapped[str | None] = mapped_column(sa.String(1024), nullable=True)
    error_details: Mapped[dict[str, Any]] = mapped_column(
        json_type(),
        nullable=False,
        default=dict,
        server_default=sa.text("'{}'"),
    )

    meeting: Mapped[Meeting | None] = relationship(back_populates="processing_tasks")
    input_upload: Mapped[UploadSession | None] = relationship(back_populates="processing_tasks")
    results: Mapped[list[ProcessingResult]] = relationship(
        back_populates="task",
        lazy="selectin",
    )


class ProcessingResult(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "processing_results"
    __table_args__ = (
        sa.UniqueConstraint(
            "task_id",
            "kind",
            "ciphertext_sha256",
            name="uq_processing_results_task_kind_hash",
        ),
        sa.CheckConstraint(
            ("overall_confidence IS NULL OR (overall_confidence >= 0 AND overall_confidence <= 1)"),
            name="result_confidence_range",
        ),
        sa.CheckConstraint(
            "artifact_size_bytes >= 0",
            name="result_artifact_size_nonnegative",
        ),
        sa.Index(
            "ix_processing_results_vault_task_status",
            "vault_id",
            "task_id",
            "status",
        ),
    )

    task_id: Mapped[UUID] = mapped_column(
        sa.Uuid(as_uuid=True),
        sa.ForeignKey("processing_tasks.id", ondelete="RESTRICT"),
        nullable=False,
    )
    kind: Mapped[ResultKind] = mapped_column(
        enum_type(ResultKind, name="result_kind"),
        nullable=False,
    )
    status: Mapped[ResultStatus] = mapped_column(
        enum_type(ResultStatus, name="result_status"),
        nullable=False,
        default=ResultStatus.CANDIDATE,
        server_default=ResultStatus.CANDIDATE.value,
    )
    schema_version: Mapped[str] = mapped_column(
        sa.String(32),
        nullable=False,
        default="1.0",
        server_default="1.0",
    )
    artifact_ref: Mapped[str] = mapped_column(sa.String(1024), nullable=False)
    artifact_version_id: Mapped[str | None] = mapped_column(
        sa.String(255),
        nullable=True,
    )
    ciphertext_sha256: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    artifact_size_bytes: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    encryption_algorithm: Mapped[str] = mapped_column(
        sa.String(64),
        nullable=False,
        default="XChaCha20-Poly1305",
        server_default="XChaCha20-Poly1305",
    )
    source_citations: Mapped[list[dict[str, Any]]] = mapped_column(
        json_type(),
        nullable=False,
        default=list,
        server_default=sa.text("'[]'"),
    )
    overall_confidence: Mapped[float | None] = mapped_column(sa.Float, nullable=True)
    requires_review: Mapped[bool] = mapped_column(
        sa.Boolean,
        nullable=False,
        default=True,
        server_default=sa.true(),
    )
    ai_generated_fields: Mapped[list[str]] = mapped_column(
        json_type(),
        nullable=False,
        default=list,
        server_default=sa.text("'[]'"),
    )
    model_provider: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    model_name: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    prompt_version: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    reviewed_by: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        nullable=True,
    )

    task: Mapped[ProcessingTask] = relationship(back_populates="results")
