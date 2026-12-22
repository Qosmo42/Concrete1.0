from __future__ import annotations

import hashlib
from datetime import UTC, datetime
from uuid import NAMESPACE_URL, UUID, uuid5

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.cursor import decode_timestamp_cursor, encode_timestamp_cursor
from app.core.errors import ConflictError, NotFoundError
from app.models.analysis import AnalysisCandidate, MeetingAnalysis
from app.models.enums import (
    AnalysisCandidateCategory,
    AnalysisCandidateReviewStatus,
    KnowledgeIndexStatus,
    ProviderPolicy,
    TaskStatus,
    TaskType,
)
from app.models.knowledge import KnowledgeChunkIndex, KnowledgeObject
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.models.transcription import TranscriptSegment
from app.schemas.common import SourceLocator
from app.schemas.knowledge import (
    KnowledgeObjectListItem,
    KnowledgeObjectListRead,
    KnowledgeObjectRead,
    KnowledgeObjectStatePayload,
    KnowledgeReindexPayload,
)
from app.services.access import AccessContext, may_access_item, sql_scope_predicates
from app.services.audit import add_audit_event
from app.services.knowledge_canonical import (
    CANONICAL_KNOWLEDGE_SCHEMA_VERSION,
    LOCAL_LEXICAL_INDEX_MODEL,
    canonicalize_knowledge_object,
    knowledge_object_content_hash,
)


def _key_fingerprint(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:32]


def _authorization_id(*parts: object) -> UUID:
    return uuid5(NAMESPACE_URL, ":".join(str(part) for part in parts))


def knowledge_object_to_read(
    knowledge_object: KnowledgeObject,
    *,
    segment_id: UUID | None,
) -> KnowledgeObjectRead:
    return KnowledgeObjectRead.model_validate(
        {
            "id": knowledge_object.id,
            "vault_id": knowledge_object.vault_id,
            "meeting_id": knowledge_object.meeting_id,
            "analysis_id": knowledge_object.analysis_id,
            "source_candidate_id": knowledge_object.source_candidate_id,
            "object_type": knowledge_object.object_type,
            "project_id": knowledge_object.project_id,
            "classification": knowledge_object.classification,
            "title": knowledge_object.title,
            "content": knowledge_object.content,
            "owner": knowledge_object.owner,
            "due_at": knowledge_object.due_at,
            "source_segment_ids": knowledge_object.source_segment_ids,
            "source_candidate_version": knowledge_object.source_candidate_version,
            "version": knowledge_object.row_version,
            "index_status": knowledge_object.index_status,
            "index_task_id": knowledge_object.index_task_id,
            "embedding_model": knowledge_object.embedding_model,
            "index_error_code": knowledge_object.index_error_code,
            "indexed_at": knowledge_object.indexed_at,
            "is_active": knowledge_object.is_active,
            "source_locator": SourceLocator(
                meeting_id=knowledge_object.meeting_id,
                candidate_id=knowledge_object.source_candidate_id,
                segment_id=segment_id,
            ),
            "created_at": knowledge_object.created_at,
            "updated_at": knowledge_object.updated_at,
        }
    )


class KnowledgeObjectService:
    async def list(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        limit: int,
        cursor: str | None = None,
        project_id: UUID | None = None,
        meeting_id: UUID | None = None,
        object_type: AnalysisCandidateCategory | None = None,
        index_status: KnowledgeIndexStatus | None = None,
        is_active: bool = True,
    ) -> KnowledgeObjectListRead:
        predicates = [
            *sql_scope_predicates(
                context,
                KnowledgeObject,
                requested_project_id=project_id,
            ),
            AnalysisCandidate.vault_id == context.vault_id,
            MeetingAnalysis.vault_id == context.vault_id,
            Meeting.vault_id == context.vault_id,
            AnalysisCandidate.analysis_id == KnowledgeObject.analysis_id,
            MeetingAnalysis.meeting_id == KnowledgeObject.meeting_id,
            Meeting.project_id.is_not_distinct_from(KnowledgeObject.project_id),
            Meeting.classification == KnowledgeObject.classification,
            KnowledgeObject.is_active.is_(is_active),
        ]
        if meeting_id is not None:
            predicates.append(KnowledgeObject.meeting_id == meeting_id)
        if object_type is not None:
            predicates.append(KnowledgeObject.object_type == object_type)
        if index_status is not None:
            predicates.append(KnowledgeObject.index_status == index_status)
        if cursor is not None:
            cursor_updated_at, cursor_id = decode_timestamp_cursor(
                cursor,
                kind="knowledge_object",
            )
            predicates.append(
                sa.or_(
                    KnowledgeObject.updated_at < cursor_updated_at,
                    sa.and_(
                        KnowledgeObject.updated_at == cursor_updated_at,
                        KnowledgeObject.id < cursor_id,
                    ),
                )
            )
        rows = list(
            (
                await session.execute(
                    sa.select(KnowledgeObject, MeetingAnalysis.transcript_id)
                    .join(
                        AnalysisCandidate,
                        AnalysisCandidate.id == KnowledgeObject.source_candidate_id,
                    )
                    .join(
                        MeetingAnalysis,
                        MeetingAnalysis.id == KnowledgeObject.analysis_id,
                    )
                    .join(Meeting, Meeting.id == KnowledgeObject.meeting_id)
                    .where(*predicates)
                    .order_by(
                        KnowledgeObject.updated_at.desc(),
                        KnowledgeObject.id.desc(),
                    )
                    .limit(limit + 1)
                )
            ).all()
        )
        page_rows = rows[:limit]
        source_ids = {
            UUID(str(source_id))
            for knowledge_object, _ in page_rows
            for source_id in knowledge_object.source_segment_ids
        }
        source_rows = []
        if source_ids:
            source_rows = list(
                (
                    await session.execute(
                        sa.select(
                            TranscriptSegment.id,
                            TranscriptSegment.meeting_id,
                            TranscriptSegment.transcript_id,
                            TranscriptSegment.sequence,
                        ).where(TranscriptSegment.id.in_(source_ids))
                    )
                ).all()
            )
        source_map = {
            segment_id: (segment_meeting_id, transcript_id, sequence)
            for segment_id, segment_meeting_id, transcript_id, sequence in source_rows
        }

        items: list[KnowledgeObjectListItem] = []
        for knowledge_object, transcript_id in page_rows:
            object_source_ids = [
                UUID(str(source_id)) for source_id in knowledge_object.source_segment_ids
            ]
            if not object_source_ids or any(
                source_map.get(source_id, (None, None, None))[:2]
                != (knowledge_object.meeting_id, transcript_id)
                for source_id in object_source_ids
            ):
                raise ConflictError(
                    code="SOURCE_SEGMENT_INTEGRITY_ERROR",
                    message="Knowledge source segments do not belong to its meeting.",
                    details={"knowledge_object_id": str(knowledge_object.id)},
                )
            earliest_segment_id = min(
                object_source_ids,
                key=lambda source_id: source_map[source_id][2],
            )
            items.append(
                KnowledgeObjectListItem(
                    id=knowledge_object.id,
                    title=knowledge_object.title,
                    object_type=knowledge_object.object_type,
                    meeting_id=knowledge_object.meeting_id,
                    project_id=knowledge_object.project_id,
                    classification=knowledge_object.classification,
                    source_candidate_id=knowledge_object.source_candidate_id,
                    source_candidate_version=knowledge_object.source_candidate_version,
                    version=knowledge_object.row_version,
                    index_status=knowledge_object.index_status,
                    index_task_id=knowledge_object.index_task_id,
                    is_active=knowledge_object.is_active,
                    created_at=knowledge_object.created_at,
                    updated_at=knowledge_object.updated_at,
                    source_locator=SourceLocator(
                        meeting_id=knowledge_object.meeting_id,
                        candidate_id=knowledge_object.source_candidate_id,
                        segment_id=earliest_segment_id,
                    ),
                )
            )

        next_cursor = None
        if len(rows) > limit and page_rows:
            last_object = page_rows[-1][0]
            next_cursor = encode_timestamp_cursor(
                kind="knowledge_object",
                timestamp=last_object.updated_at,
                item_id=last_object.id,
            )
        return KnowledgeObjectListRead(items=items, next_cursor=next_cursor)

    async def _earliest_segment_id(
        self,
        session: AsyncSession,
        knowledge_object: KnowledgeObject,
    ) -> UUID | None:
        source_ids = [UUID(str(value)) for value in knowledge_object.source_segment_ids]
        if not source_ids:
            return None
        return await session.scalar(
            sa.select(TranscriptSegment.id)
            .where(
                TranscriptSegment.meeting_id == knowledge_object.meeting_id,
                TranscriptSegment.id.in_(source_ids),
            )
            .order_by(TranscriptSegment.sequence.asc())
            .limit(1)
        )

    async def to_read(
        self,
        session: AsyncSession,
        knowledge_object: KnowledgeObject,
    ) -> KnowledgeObjectRead:
        return knowledge_object_to_read(
            knowledge_object,
            segment_id=await self._earliest_segment_id(session, knowledge_object),
        )

    @staticmethod
    def _ensure_access(
        context: AccessContext,
        knowledge_object: KnowledgeObject,
    ) -> None:
        if not may_access_item(
            context,
            classification=knowledge_object.classification,
            project_id=knowledge_object.project_id,
        ):
            raise NotFoundError("knowledge object", knowledge_object.id)

    async def _get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        knowledge_object_id: UUID,
        for_update: bool = False,
    ) -> KnowledgeObject:
        statement = sa.select(KnowledgeObject).where(
            KnowledgeObject.id == knowledge_object_id,
            KnowledgeObject.vault_id == context.vault_id,
        )
        if for_update:
            statement = statement.with_for_update()
        knowledge_object = await session.scalar(statement)
        if knowledge_object is None:
            raise NotFoundError("knowledge object", knowledge_object_id)
        self._ensure_access(context, knowledge_object)
        return knowledge_object

    async def _candidate_for_publish(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        candidate_id: UUID,
    ) -> tuple[AnalysisCandidate, MeetingAnalysis, Meeting]:
        row = (
            await session.execute(
                sa.select(AnalysisCandidate, MeetingAnalysis, Meeting)
                .join(
                    MeetingAnalysis,
                    MeetingAnalysis.id == AnalysisCandidate.analysis_id,
                )
                .join(Meeting, Meeting.id == MeetingAnalysis.meeting_id)
                .where(
                    AnalysisCandidate.id == candidate_id,
                    AnalysisCandidate.vault_id == context.vault_id,
                    MeetingAnalysis.vault_id == context.vault_id,
                    Meeting.vault_id == context.vault_id,
                )
                .with_for_update()
            )
        ).first()
        if row is None:
            raise NotFoundError("analysis candidate", candidate_id)
        candidate, analysis, meeting = row
        if not may_access_item(
            context,
            classification=meeting.classification,
            project_id=meeting.project_id,
        ):
            raise NotFoundError("analysis candidate", candidate_id)
        return candidate, analysis, meeting

    async def _validated_source_ids(
        self,
        session: AsyncSession,
        *,
        candidate: AnalysisCandidate,
        analysis: MeetingAnalysis,
        meeting: Meeting,
    ) -> list[str]:
        requested = [UUID(str(value)) for value in candidate.source_segment_ids]
        rows = (
            await session.execute(
                sa.select(TranscriptSegment.id, TranscriptSegment.sequence).where(
                    TranscriptSegment.transcript_id == analysis.transcript_id,
                    TranscriptSegment.meeting_id == meeting.id,
                    TranscriptSegment.id.in_(requested),
                )
            )
        ).all()
        if len(rows) != len(set(requested)):
            raise ConflictError(
                code="SOURCE_SEGMENT_INTEGRITY_ERROR",
                message="Candidate source segments no longer match the meeting transcript.",
                details={"candidate_id": str(candidate.id)},
            )
        # Preserve the immutable D5 source list byte-for-byte in the formal object.
        return [str(value) for value in candidate.source_segment_ids]

    @staticmethod
    def _canonical(knowledge_object: KnowledgeObject) -> str:
        return canonicalize_knowledge_object(
            object_type=knowledge_object.object_type.value,
            title=knowledge_object.title,
            content=knowledge_object.content,
            owner=knowledge_object.owner,
            due_at=knowledge_object.due_at,
        )

    @staticmethod
    def _new_task(
        *,
        context: AccessContext,
        knowledge_object: KnowledgeObject,
        idempotency_key: str,
        settings: Settings,
        action: str,
    ) -> ProcessingTask:
        normalized = KnowledgeObjectService._canonical(knowledge_object)
        local_lexical = settings.uses_local_lexical_index
        return ProcessingTask(
            vault_id=context.vault_id,
            task_type=TaskType.EMBED,
            status=TaskStatus.QUEUED,
            meeting_id=knowledge_object.meeting_id,
            input_artifact_ref=(
                f"knowledge-object:{knowledge_object.id}:v{knowledge_object.row_version}"
            ),
            input_snapshot_hash=knowledge_object_content_hash(normalized),
            authorization_decision_id=_authorization_id(
                context.vault_id,
                knowledge_object.id,
                knowledge_object.row_version,
                action,
            ),
            requested_by=context.actor_id,
            idempotency_key=idempotency_key,
            provider_policy=(
                ProviderPolicy.PRIVATE_ONLY
                if local_lexical
                else ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY
            ),
            task_metadata={
                "knowledge_object_id": str(knowledge_object.id),
                "object_version": knowledge_object.row_version,
                "meeting_id": str(knowledge_object.meeting_id),
                "candidate_id": str(knowledge_object.source_candidate_id),
                "project_id": (
                    str(knowledge_object.project_id)
                    if knowledge_object.project_id is not None
                    else None
                ),
                "classification": knowledge_object.classification.value,
                "canonical_schema_version": CANONICAL_KNOWLEDGE_SCHEMA_VERSION,
                "embedding_model": (
                    LOCAL_LEXICAL_INDEX_MODEL
                    if local_lexical
                    else settings.embedding_model
                ),
                "retrieval_mode": "lexical" if local_lexical else "vector",
            },
            provider_status="queued",
            provider=(
                LOCAL_LEXICAL_INDEX_MODEL
                if local_lexical
                else settings.effective_embedding_provider
            ),
            max_attempts=1 if local_lexical else 3,
            trace_id=context.request_id,
        )

    async def publish(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        candidate_id: UUID,
        idempotency_key: str,
        settings: Settings,
    ) -> tuple[KnowledgeObject, bool]:
        candidate, analysis, meeting = await self._candidate_for_publish(
            session,
            context=context,
            candidate_id=candidate_id,
        )
        existing = await session.scalar(
            sa.select(KnowledgeObject).where(
                KnowledgeObject.source_candidate_id == candidate.id,
                KnowledgeObject.vault_id == context.vault_id,
            )
        )
        if existing is not None:
            add_audit_event(
                session,
                context=context,
                event_type="knowledge_object.published",
                resource_type="knowledge_object",
                resource_id=existing.id,
                action="publish",
                classification=meeting.classification,
                metadata={
                    "candidate_id": str(candidate.id),
                    "source_candidate_version": existing.source_candidate_version,
                    "object_version": existing.row_version,
                    "index_status": existing.index_status.value,
                    "task_id": (
                        str(existing.index_task_id)
                        if existing.index_task_id is not None
                        else None
                    ),
                    "idempotency_key_hash": _key_fingerprint(idempotency_key),
                    "idempotent_replay": True,
                },
            )
            await session.commit()
            await session.refresh(existing)
            return existing, True
        if candidate.review_status != AnalysisCandidateReviewStatus.APPROVED:
            raise ConflictError(
                code="CANDIDATE_NOT_APPROVED",
                message="Only approved analysis candidates can be published.",
                details={
                    "candidate_id": str(candidate.id),
                    "current_status": candidate.review_status.value,
                },
            )

        source_segment_ids = await self._validated_source_ids(
            session,
            candidate=candidate,
            analysis=analysis,
            meeting=meeting,
        )
        knowledge_object = KnowledgeObject(
            vault_id=context.vault_id,
            meeting_id=meeting.id,
            analysis_id=analysis.id,
            source_candidate_id=candidate.id,
            object_type=candidate.category,
            project_id=meeting.project_id,
            classification=meeting.classification,
            title=candidate.title,
            content=candidate.content,
            owner=candidate.owner,
            due_at=candidate.due_at,
            source_segment_ids=source_segment_ids,
            source_candidate_version=candidate.row_version,
            row_version=1,
            index_status=KnowledgeIndexStatus.PENDING,
        )
        session.add(knowledge_object)
        await session.flush()
        task = self._new_task(
            context=context,
            knowledge_object=knowledge_object,
            idempotency_key=f"knowledge-publish:{candidate.id}",
            settings=settings,
            action="publish",
        )
        session.add(task)
        await session.flush()
        knowledge_object.index_task_id = task.id
        knowledge_object.index_status = KnowledgeIndexStatus.QUEUED
        add_audit_event(
            session,
            context=context,
            event_type="knowledge_object.published",
            resource_type="knowledge_object",
            resource_id=knowledge_object.id,
            action="publish",
            classification=meeting.classification,
            authorization_decision_id=task.authorization_decision_id,
            metadata={
                "candidate_id": str(candidate.id),
                "source_candidate_version": candidate.row_version,
                "object_version": knowledge_object.row_version,
                "index_status": knowledge_object.index_status.value,
                "task_id": str(task.id),
                "idempotency_key_hash": _key_fingerprint(idempotency_key),
            },
        )
        await session.commit()
        await session.refresh(knowledge_object)
        return knowledge_object, False

    async def list_for_meeting(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
    ) -> list[KnowledgeObject]:
        meeting = await session.scalar(
            sa.select(Meeting).where(
                Meeting.id == meeting_id,
                Meeting.vault_id == context.vault_id,
            )
        )
        if meeting is None or not may_access_item(
            context,
            classification=meeting.classification,
            project_id=meeting.project_id,
        ):
            raise NotFoundError("meeting", meeting_id)
        objects = list(
            (
                await session.scalars(
                    sa.select(KnowledgeObject)
                    .where(
                        KnowledgeObject.vault_id == context.vault_id,
                        KnowledgeObject.meeting_id == meeting_id,
                    )
                    .order_by(KnowledgeObject.created_at.asc(), KnowledgeObject.id.asc())
                )
            ).all()
        )
        return [
            item
            for item in objects
            if may_access_item(
                context,
                classification=item.classification,
                project_id=item.project_id,
            )
        ]

    async def get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        knowledge_object_id: UUID,
    ) -> KnowledgeObject:
        return await self._get(
            session,
            context=context,
            knowledge_object_id=knowledge_object_id,
        )

    async def set_active(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        knowledge_object_id: UUID,
        payload: KnowledgeObjectStatePayload,
        active: bool,
        settings: Settings | None = None,
    ) -> tuple[KnowledgeObject, bool]:
        knowledge_object = await self._get(
            session,
            context=context,
            knowledge_object_id=knowledge_object_id,
            for_update=True,
        )
        operation = "reactivate" if active else "deactivate"
        if knowledge_object.is_active is active:
            add_audit_event(
                session,
                context=context,
                event_type=f"knowledge_object.{operation}",
                resource_type="knowledge_object",
                resource_id=knowledge_object.id,
                action=operation,
                classification=knowledge_object.classification,
                metadata={
                    "object_version": knowledge_object.row_version,
                    "idempotent_replay": True,
                },
            )
            await session.commit()
            await session.refresh(knowledge_object)
            return knowledge_object, True
        if knowledge_object.row_version != payload.expected_version:
            raise ConflictError(
                code="VERSION_CONFLICT",
                message="Knowledge object version changed; refresh and retry.",
                details={
                    "knowledge_object_id": str(knowledge_object.id),
                    "expected_version": payload.expected_version,
                    "current_version": knowledge_object.row_version,
                },
            )

        now = datetime.now(UTC)
        before_version = knowledge_object.row_version
        task: ProcessingTask | None = None
        if active:
            if settings is None:
                raise RuntimeError("settings are required to reactivate knowledge")
            candidate = await session.scalar(
                sa.select(AnalysisCandidate)
                .where(
                    AnalysisCandidate.id == knowledge_object.source_candidate_id,
                    AnalysisCandidate.vault_id == context.vault_id,
                    AnalysisCandidate.analysis_id == knowledge_object.analysis_id,
                )
                .with_for_update()
            )
            if (
                candidate is None
                or candidate.review_status != AnalysisCandidateReviewStatus.APPROVED
                or candidate.row_version != knowledge_object.source_candidate_version
            ):
                raise ConflictError(
                    code="SOURCE_VERSION_MISMATCH",
                    message="Knowledge source candidate changed or is no longer approved.",
                    details={"knowledge_object_id": str(knowledge_object.id)},
                )
            knowledge_object.row_version += 1
            knowledge_object.is_active = True
            task = self._new_task(
                context=context,
                knowledge_object=knowledge_object,
                idempotency_key=(
                    f"knowledge-reactivate:{knowledge_object.id}:"
                    f"v{knowledge_object.row_version}"
                ),
                settings=settings,
                action="reactivate",
            )
            session.add(task)
            await session.flush()
            knowledge_object.index_task_id = task.id
            knowledge_object.index_status = KnowledgeIndexStatus.QUEUED
            knowledge_object.index_error_code = None
            knowledge_object.indexed_at = None
        else:
            knowledge_object.row_version += 1
            knowledge_object.is_active = False

        await session.execute(
            sa.update(KnowledgeChunkIndex)
            .where(
                KnowledgeChunkIndex.vault_id == context.vault_id,
                KnowledgeChunkIndex.object_id == knowledge_object.id,
                KnowledgeChunkIndex.is_active.is_(True),
            )
            .values(is_active=False, valid_to=now)
        )
        add_audit_event(
            session,
            context=context,
            event_type=f"knowledge_object.{operation}",
            resource_type="knowledge_object",
            resource_id=knowledge_object.id,
            action=operation,
            classification=knowledge_object.classification,
            authorization_decision_id=(
                task.authorization_decision_id if task is not None else None
            ),
            metadata={
                "before_version": before_version,
                "after_version": knowledge_object.row_version,
                "is_active": knowledge_object.is_active,
                "task_id": str(task.id) if task is not None else None,
            },
        )
        await session.commit()
        await session.refresh(knowledge_object)
        return knowledge_object, False

    async def reindex(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        knowledge_object_id: UUID,
        payload: KnowledgeReindexPayload,
        idempotency_key: str,
        settings: Settings,
    ) -> tuple[KnowledgeObject, bool]:
        knowledge_object = await self._get(
            session,
            context=context,
            knowledge_object_id=knowledge_object_id,
            for_update=True,
        )
        task_key = (
            f"knowledge-reindex:{knowledge_object.id}:"
            f"v{knowledge_object.row_version}:{_key_fingerprint(idempotency_key)}"
        )
        existing_task = await session.scalar(
            sa.select(ProcessingTask).where(
                ProcessingTask.vault_id == context.vault_id,
                ProcessingTask.idempotency_key == task_key,
            )
        )
        if existing_task is not None:
            add_audit_event(
                session,
                context=context,
                event_type="knowledge_object.reindex_requested",
                resource_type="knowledge_object",
                resource_id=knowledge_object.id,
                action="reindex",
                classification=knowledge_object.classification,
                authorization_decision_id=existing_task.authorization_decision_id,
                metadata={
                    "before_status": knowledge_object.index_status.value,
                    "after_status": knowledge_object.index_status.value,
                    "object_version": knowledge_object.row_version,
                    "task_id": str(existing_task.id),
                    "forced": payload.force,
                    "idempotency_key_hash": _key_fingerprint(idempotency_key),
                    "idempotent_replay": True,
                },
            )
            await session.commit()
            await session.refresh(knowledge_object)
            return knowledge_object, True

        if knowledge_object.row_version != payload.expected_version:
            raise ConflictError(
                code="VERSION_CONFLICT",
                message="Knowledge object version changed; refresh and retry.",
                details={
                    "knowledge_object_id": str(knowledge_object.id),
                    "expected_version": payload.expected_version,
                    "current_version": knowledge_object.row_version,
                },
            )

        if knowledge_object.index_status == KnowledgeIndexStatus.INDEXED:
            if not payload.force:
                raise ConflictError(
                    code="REINDEX_NOT_REQUIRED",
                    message="Indexed objects require force=true for an explicit rebuild.",
                    details={"knowledge_object_id": str(knowledge_object.id)},
                )
            knowledge_object.row_version += 1
            task_key = (
                f"knowledge-reindex:{knowledge_object.id}:"
                f"v{knowledge_object.row_version}:{_key_fingerprint(idempotency_key)}"
            )
        elif knowledge_object.index_status != KnowledgeIndexStatus.FAILED:
            raise ConflictError(
                code="INVALID_INDEX_STATE_TRANSITION",
                message="Only failed objects or explicitly forced indexed objects can reindex.",
                details={
                    "knowledge_object_id": str(knowledge_object.id),
                    "current_status": knowledge_object.index_status.value,
                },
            )

        before_status = knowledge_object.index_status
        task = self._new_task(
            context=context,
            knowledge_object=knowledge_object,
            idempotency_key=task_key,
            settings=settings,
            action="reindex",
        )
        session.add(task)
        await session.flush()
        knowledge_object.index_task_id = task.id
        knowledge_object.index_status = KnowledgeIndexStatus.QUEUED
        knowledge_object.index_error_code = None
        knowledge_object.indexed_at = None
        add_audit_event(
            session,
            context=context,
            event_type="knowledge_object.reindex_requested",
            resource_type="knowledge_object",
            resource_id=knowledge_object.id,
            action="reindex",
            classification=knowledge_object.classification,
            authorization_decision_id=task.authorization_decision_id,
            metadata={
                "before_status": before_status.value,
                "after_status": knowledge_object.index_status.value,
                "object_version": knowledge_object.row_version,
                "task_id": str(task.id),
                "forced": payload.force,
                "idempotency_key_hash": _key_fingerprint(idempotency_key),
            },
        )
        await session.commit()
        await session.refresh(knowledge_object)
        return knowledge_object, False
