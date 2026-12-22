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
    CaptureState,
    Classification,
    IngestStatus,
    SourceType,
    SyncState,
    enum_type,
)

if TYPE_CHECKING:
    from app.models.audio import AudioFile
    from app.models.processing import ProcessingTask
    from app.models.upload import UploadSession


class Meeting(
    UUIDPrimaryKeyMixin,
    VaultScopedMixin,
    TimestampMixin,
    VersionedMixin,
    Base,
):
    __tablename__ = "meetings"
    __table_args__ = (
        sa.CheckConstraint(
            "ended_at IS NULL OR ended_at >= started_at",
            name="meeting_time_order",
        ),
        sa.Index(
            "ix_meetings_vault_project_ingest",
            "vault_id",
            "project_id",
            "ingest_status",
        ),
        sa.Index("ix_meetings_vault_started_at", "vault_id", "started_at"),
    )

    project_id: Mapped[UUID | None] = mapped_column(
        sa.Uuid(as_uuid=True),
        nullable=True,
    )
    source_type: Mapped[SourceType] = mapped_column(
        enum_type(SourceType, name="source_type"),
        nullable=False,
        default=SourceType.MEETING,
        server_default=SourceType.MEETING.value,
    )
    started_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=False,
    )
    ended_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=True,
    )
    source_timezone: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    classification: Mapped[Classification] = mapped_column(
        enum_type(Classification, name="classification"),
        nullable=False,
        default=Classification.L2,
        server_default=Classification.L2.value,
    )
    capture_device_id: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    client_version: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    participant_refs: Mapped[list[dict[str, Any]]] = mapped_column(
        json_type(),
        nullable=False,
        default=list,
        server_default=sa.text("'[]'"),
    )
    capture_state: Mapped[CaptureState] = mapped_column(
        enum_type(CaptureState, name="capture_state"),
        nullable=False,
        default=CaptureState.IDLE,
        server_default=CaptureState.IDLE.value,
    )
    sync_state: Mapped[SyncState] = mapped_column(
        enum_type(SyncState, name="sync_state"),
        nullable=False,
        default=SyncState.PENDING,
        server_default=SyncState.PENDING.value,
    )
    ingest_status: Mapped[IngestStatus] = mapped_column(
        enum_type(IngestStatus, name="ingest_status"),
        nullable=False,
        default=IngestStatus.CAPTURED,
        server_default=IngestStatus.CAPTURED.value,
    )

    uploads: Mapped[list[UploadSession]] = relationship(
        back_populates="meeting",
        lazy="selectin",
    )
    audio_files: Mapped[list[AudioFile]] = relationship(
        back_populates="meeting",
        lazy="selectin",
        order_by="AudioFile.created_at",
    )
    processing_tasks: Mapped[list[ProcessingTask]] = relationship(
        back_populates="meeting",
        lazy="selectin",
    )
