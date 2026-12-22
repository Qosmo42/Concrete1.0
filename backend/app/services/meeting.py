from __future__ import annotations

import base64
import binascii
import json
from datetime import UTC, datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import noload, selectinload

from app.core.errors import AppError, ConflictError, NotFoundError, PermissionDeniedError
from app.models.audio import AudioFile
from app.models.enums import (
    CaptureState,
    Classification,
    IngestStatus,
    SyncState,
    TaskStatus,
)
from app.models.meeting import Meeting
from app.models.privacy import PrivacySettings
from app.models.processing import ProcessingTask
from app.schemas.meeting import (
    LatestTaskStatus,
    MeetingCreate,
    MeetingListItem,
    MeetingListRead,
    MeetingSeal,
    MeetingStatusRead,
)
from app.services.access import (
    AccessContext,
    ActorRole,
    allowed_classifications,
    may_access_item,
)
from app.services.audit import add_audit_event


class MeetingService:
    @staticmethod
    def _encode_cursor(meeting: Meeting) -> str:
        payload = json.dumps(
            {
                "v": 1,
                "started_at": meeting.started_at.isoformat(),
                "id": str(meeting.id),
            },
            separators=(",", ":"),
        ).encode("utf-8")
        return base64.urlsafe_b64encode(payload).rstrip(b"=").decode("ascii")

    @staticmethod
    def _decode_cursor(cursor: str) -> tuple[datetime, UUID]:
        try:
            padding = "=" * (-len(cursor) % 4)
            decoded = base64.b64decode(
                cursor + padding,
                altchars=b"-_",
                validate=True,
            )
            payload = json.loads(decoded.decode("utf-8"))
            if not isinstance(payload, dict) or payload.get("v") != 1:
                raise ValueError
            started_at = datetime.fromisoformat(payload["started_at"])
            meeting_id = UUID(payload["id"])
        except (
            binascii.Error,
            UnicodeDecodeError,
            json.JSONDecodeError,
            KeyError,
            TypeError,
            ValueError,
        ) as exc:
            raise AppError(
                code="INVALID_CURSOR",
                message="The meeting cursor is invalid or unsupported.",
                status_code=422,
            ) from exc
        return started_at, meeting_id

    @staticmethod
    def _display_status(
        ingest_status: IngestStatus,
        latest_task_status: TaskStatus | None,
    ) -> str:
        if latest_task_status == TaskStatus.RUNNING:
            return "processing"
        if latest_task_status == TaskStatus.FAILED:
            return "failed"
        if latest_task_status == TaskStatus.QUEUED:
            return "queued"
        return ingest_status.value

    @staticmethod
    def _timestamps_match(left: datetime, right: datetime) -> bool:
        if left.tzinfo is None or right.tzinfo is None:
            return left.replace(tzinfo=None) == right.replace(tzinfo=None)
        return left.astimezone(UTC) == right.astimezone(UTC)

    @staticmethod
    def _ended_before_started(ended_at: datetime, started_at: datetime) -> bool:
        if started_at.tzinfo is None:
            return ended_at.replace(tzinfo=None) < started_at
        return ended_at.astimezone(UTC) < started_at.astimezone(UTC)

    async def create(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: MeetingCreate,
    ) -> Meeting:
        classification = payload.classification
        if classification is None:
            privacy = await session.scalar(
                sa.select(PrivacySettings).where(
                    PrivacySettings.vault_id == context.vault_id
                )
            )
            classification = (
                privacy.default_meeting_classification
                if privacy is not None
                else Classification.L2
            )
        if context.actor_role not in {
            ActorRole.OWNER,
            ActorRole.PROJECT_MEMBER,
            ActorRole.SERVICE,
        } or not may_access_item(
            context,
            project_id=payload.project_id,
            classification=classification,
        ):
            raise PermissionDeniedError(
                "The meeting scope is outside the current authorization."
            )
        meeting = Meeting(
            vault_id=context.vault_id,
            project_id=payload.project_id,
            source_type=payload.source_type,
            started_at=payload.started_at,
            ended_at=payload.ended_at,
            source_timezone=payload.source_timezone,
            classification=classification,
            capture_device_id=payload.capture_device_id,
            client_version=payload.client_version,
            participant_refs=[
                participant.model_dump(mode="json") for participant in payload.participants
            ],
            capture_state=(
                CaptureState.SEALED
                if payload.ended_at is not None
                else CaptureState.IDLE
            ),
        )
        session.add(meeting)
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="meeting.created",
            resource_type="meeting",
            resource_id=meeting.id,
            action="create",
            classification=meeting.classification,
        )
        await session.commit()
        return await self.get(
            session,
            context=context,
            meeting_id=meeting.id,
        )

    async def get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
        for_update: bool = False,
    ) -> Meeting:
        statement = (
            sa.select(Meeting)
            .options(selectinload(Meeting.audio_files))
            .where(
                Meeting.id == meeting_id,
                Meeting.vault_id == context.vault_id,
            )
        )
        if for_update:
            statement = statement.with_for_update()
        meeting = await session.scalar(statement)
        if meeting is None:
            raise NotFoundError("会议", meeting_id)
        if not may_access_item(
            context,
            classification=meeting.classification,
            project_id=meeting.project_id,
        ):
            # Hide cross-project and over-classification resource existence.
            raise NotFoundError("会议", meeting_id)
        return meeting

    async def list(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        limit: int,
        cursor: str | None = None,
        project_id: UUID | None = None,
        classification: Classification | None = None,
        capture_state: CaptureState | None = None,
        sync_state: SyncState | None = None,
        ingest_status: IngestStatus | None = None,
    ) -> MeetingListRead:
        predicates = [
            Meeting.vault_id == context.vault_id,
            # L3 meetings are deliberately absent from this discovery surface,
            # including for owners. They remain addressable only by explicit ID.
            Meeting.classification != Classification.L3,
            Meeting.classification.in_(
                allowed_classifications(context) - {Classification.L3}
            ),
        ]

        # Project membership is enforced in SQL for every classification.  A
        # member without a project context receives an empty list.
        if context.actor_role == ActorRole.PROJECT_MEMBER:
            if context.project_id is None:
                predicates.append(sa.false())
            else:
                predicates.append(Meeting.project_id == context.project_id)
        if project_id is not None:
            predicates.append(Meeting.project_id == project_id)
        if classification is not None:
            predicates.append(Meeting.classification == classification)
        if capture_state is not None:
            predicates.append(Meeting.capture_state == capture_state)
        if sync_state is not None:
            predicates.append(Meeting.sync_state == sync_state)
        if ingest_status is not None:
            predicates.append(Meeting.ingest_status == ingest_status)
        if cursor is not None:
            cursor_started_at, cursor_id = self._decode_cursor(cursor)
            predicates.append(
                sa.or_(
                    Meeting.started_at < cursor_started_at,
                    sa.and_(
                        Meeting.started_at == cursor_started_at,
                        Meeting.id < cursor_id,
                    ),
                )
            )

        audio_counts = (
            sa.select(
                AudioFile.meeting_id.label("meeting_id"),
                sa.func.count(AudioFile.id).label("audio_count"),
            )
            .where(AudioFile.vault_id == context.vault_id)
            .group_by(AudioFile.meeting_id)
            .subquery()
        )
        latest_tasks = (
            sa.select(
                ProcessingTask.meeting_id.label("meeting_id"),
                ProcessingTask.id.label("task_id"),
                ProcessingTask.task_type.label("task_type"),
                ProcessingTask.status.label("task_status"),
                ProcessingTask.progress.label("task_progress"),
                sa.func.row_number()
                .over(
                    partition_by=ProcessingTask.meeting_id,
                    order_by=(
                        ProcessingTask.created_at.desc(),
                        ProcessingTask.id.desc(),
                    ),
                )
                .label("task_rank"),
            )
            .where(ProcessingTask.vault_id == context.vault_id)
            .subquery()
        )
        statement = (
            sa.select(
                Meeting,
                sa.func.coalesce(audio_counts.c.audio_count, 0),
                latest_tasks.c.task_id,
                latest_tasks.c.task_type,
                latest_tasks.c.task_status,
                latest_tasks.c.task_progress,
            )
            .options(
                noload(Meeting.audio_files),
                noload(Meeting.processing_tasks),
                noload(Meeting.uploads),
            )
            .outerjoin(audio_counts, audio_counts.c.meeting_id == Meeting.id)
            .outerjoin(
                latest_tasks,
                sa.and_(
                    latest_tasks.c.meeting_id == Meeting.id,
                    latest_tasks.c.task_rank == 1,
                ),
            )
            .where(*predicates)
            .order_by(Meeting.started_at.desc(), Meeting.id.desc())
            .limit(limit + 1)
        )
        rows = list((await session.execute(statement)).all())
        has_more = len(rows) > limit
        page_rows = rows[:limit]
        items: list[MeetingListItem] = []
        for meeting, audio_count, task_id, task_type, task_status, task_progress in page_rows:
            latest_task = None
            if task_id is not None:
                latest_task = LatestTaskStatus(
                    task_id=task_id,
                    task_type=task_type,
                    status=task_status,
                    progress=task_progress,
                )
            items.append(
                MeetingListItem(
                    id=meeting.id,
                    project_id=meeting.project_id,
                    source_type=meeting.source_type,
                    started_at=meeting.started_at,
                    ended_at=meeting.ended_at,
                    source_timezone=meeting.source_timezone,
                    classification=meeting.classification,
                    capture_state=meeting.capture_state,
                    sync_state=meeting.sync_state,
                    ingest_status=meeting.ingest_status,
                    display_status=self._display_status(
                        meeting.ingest_status,
                        task_status,
                    ),
                    audio_count=audio_count,
                    latest_task=latest_task,
                    requires_review=meeting.ingest_status == IngestStatus.NEEDS_REVIEW,
                    row_version=meeting.row_version,
                    created_at=meeting.created_at,
                    updated_at=meeting.updated_at,
                )
            )

        next_cursor = None
        if has_more and page_rows:
            next_cursor = self._encode_cursor(page_rows[-1][0])
        return MeetingListRead(items=items, next_cursor=next_cursor)

    async def seal(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
        payload: MeetingSeal,
    ) -> Meeting:
        meeting = await self.get(
            session,
            context=context,
            meeting_id=meeting_id,
            for_update=True,
        )
        if meeting.ended_at is not None:
            if self._timestamps_match(meeting.ended_at, payload.ended_at):
                return meeting
            raise ConflictError(
                code="MEETING_ALREADY_SEALED",
                message="会议已使用不同的结束时间封存",
            )
        if self._ended_before_started(payload.ended_at, meeting.started_at):
            raise AppError(
                code="INVALID_MEETING_END_TIME",
                message="ended_at 不能早于 started_at",
                status_code=422,
            )
        meeting.ended_at = payload.ended_at
        meeting.capture_state = CaptureState.SEALED
        add_audit_event(
            session,
            context=context,
            event_type="meeting.sealed",
            resource_type="meeting",
            resource_id=meeting.id,
            action="seal",
            classification=meeting.classification,
            metadata={"ended_at": payload.ended_at.isoformat()},
        )
        await session.commit()
        return await self.get(
            session,
            context=context,
            meeting_id=meeting.id,
        )

    async def status(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
    ) -> MeetingStatusRead:
        meeting = await self.get(
            session,
            context=context,
            meeting_id=meeting_id,
        )
        latest = await session.scalar(
            sa.select(ProcessingTask)
            .where(
                ProcessingTask.vault_id == context.vault_id,
                ProcessingTask.meeting_id == meeting_id,
            )
            .order_by(ProcessingTask.created_at.desc())
            .limit(1)
        )
        latest_view = (
            LatestTaskStatus(
                task_id=latest.id,
                task_type=latest.task_type,
                status=latest.status,
                progress=latest.progress,
            )
            if latest
            else None
        )
        display_status = self._display_status(
            meeting.ingest_status,
            latest.status if latest else None,
        )
        return MeetingStatusRead(
            meeting_id=meeting.id,
            capture_state=meeting.capture_state,
            sync_state=meeting.sync_state,
            ingest_status=meeting.ingest_status,
            display_status=display_status,
            latest_task=latest_view,
            requires_review=meeting.ingest_status == IngestStatus.NEEDS_REVIEW,
            row_version=meeting.row_version,
            updated_at=meeting.updated_at,
        )

    async def archive(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
    ) -> Meeting:
        meeting = await self.get(
            session,
            context=context,
            meeting_id=meeting_id,
            for_update=True,
        )
        if meeting.ingest_status == IngestStatus.ARCHIVED:
            return meeting
        if meeting.ingest_status != IngestStatus.COMPILED:
            raise ConflictError(
                code="INVALID_STATE_TRANSITION",
                message="只有已编译会议可以归档",
                details={"current": meeting.ingest_status.value, "target": "archived"},
            )
        meeting.ingest_status = IngestStatus.ARCHIVED
        add_audit_event(
            session,
            context=context,
            event_type="meeting.archived",
            resource_type="meeting",
            resource_id=meeting.id,
            action="archive",
            classification=meeting.classification,
        )
        await session.commit()
        await session.refresh(meeting)
        return meeting
