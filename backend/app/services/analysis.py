from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from uuid import NAMESPACE_URL, UUID, uuid5

import sqlalchemy as sa
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.cursor import decode_timestamp_cursor, encode_timestamp_cursor
from app.core.errors import (
    AppError,
    ConflictError,
    NotFoundError,
    ServiceUnavailableError,
)
from app.models.analysis import AnalysisCandidate, AnalysisRetryRequest, MeetingAnalysis
from app.models.enums import (
    AnalysisCandidateCategory,
    AnalysisCandidateReviewStatus,
    ProviderPolicy,
    TaskStatus,
    TaskType,
)
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.models.transcription import Transcript, TranscriptSegment
from app.schemas.analysis import (
    AnalysisCandidateBatchPayload,
    AnalysisCandidateBatchRead,
    AnalysisCandidateBatchResult,
    AnalysisCandidateEditPayload,
    AnalysisCandidateListItem,
    AnalysisCandidateListRead,
    AnalysisCandidateRead,
    AnalysisRetryPayload,
    AnalysisSummaryRead,
    MeetingAnalysisRead,
)
from app.services.access import AccessContext, may_access_item, sql_scope_predicates
from app.services.audit import add_audit_event


def calculate_transcript_hash(segments: list[TranscriptSegment]) -> str:
    ordered = sorted(segments, key=lambda item: item.sequence)
    canonical = [
        {
            "segment_id": str(item.id),
            "sequence": item.sequence,
            "start_ms": item.start_ms,
            "end_ms": item.end_ms,
            "speaker": item.speaker,
            "text": item.text,
        }
        for item in ordered
    ]
    payload = json.dumps(
        canonical,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def candidate_to_read(candidate: AnalysisCandidate) -> AnalysisCandidateRead:
    return AnalysisCandidateRead.model_validate(
        {
            "id": candidate.id,
            "candidate_id": candidate.id,
            "item_id": candidate.id,
            "vault_id": candidate.vault_id,
            "analysis_id": candidate.analysis_id,
            "category": candidate.category,
            "original_title": candidate.original_title,
            "original_content": candidate.original_content,
            "original_owner": candidate.original_owner,
            "original_due_at": candidate.original_due_at,
            "title": candidate.title,
            "content": candidate.content,
            "text": candidate.content,
            "owner": candidate.owner,
            "due_at": candidate.due_at,
            "confidence": candidate.confidence,
            "source_segment_ids": candidate.source_segment_ids,
            "review_status": candidate.review_status,
            "reviewer_id": candidate.reviewer_id,
            "reviewed_at": candidate.reviewed_at,
            "version": candidate.row_version,
            "created_at": candidate.created_at,
            "updated_at": candidate.updated_at,
        }
    )


def _analysis_result_statement(job_id: UUID) -> sa.Select[tuple[MeetingAnalysis]]:
    return (
        sa.select(MeetingAnalysis)
        .options(selectinload(MeetingAnalysis.candidates))
        .where(MeetingAnalysis.job_id == job_id)
    )


class MeetingAnalysisService:
    async def _meeting(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
    ) -> Meeting:
        meeting = await session.scalar(
            sa.select(Meeting).where(
                Meeting.id == meeting_id,
                Meeting.vault_id == context.vault_id,
            )
        )
        if meeting is None:
            raise NotFoundError("会议", meeting_id)
        if not may_access_item(
            context,
            classification=meeting.classification,
            project_id=meeting.project_id,
        ):
            raise NotFoundError("会议", meeting_id)
        return meeting

    async def _ready_transcript(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
    ) -> Transcript:
        await self._meeting(
            session,
            context=context,
            meeting_id=meeting_id,
        )
        latest_job = await session.scalar(
            sa.select(ProcessingTask)
            .where(
                ProcessingTask.vault_id == context.vault_id,
                ProcessingTask.meeting_id == meeting_id,
                ProcessingTask.task_type == TaskType.TRANSCRIBE,
            )
            .order_by(ProcessingTask.created_at.desc())
            .limit(1)
        )
        if latest_job is None or latest_job.status != TaskStatus.SUCCEEDED:
            raise ConflictError(
                code="ANALYSIS_TRANSCRIPT_NOT_READY",
                message="只有转写成功的会议可以创建分析任务",
                details={
                    "transcription_status": (
                        latest_job.status.value if latest_job is not None else None
                    )
                },
            )
        transcript = await session.scalar(
            sa.select(Transcript)
            .options(selectinload(Transcript.segments))
            .where(
                Transcript.vault_id == context.vault_id,
                Transcript.meeting_id == meeting_id,
                Transcript.job_id == latest_job.id,
            )
            .limit(1)
        )
        if (
            transcript is None
            or not transcript.full_text.strip()
            or not transcript.segments
        ):
            raise AppError(
                code="ANALYSIS_TRANSCRIPT_EMPTY",
                message="逐字稿为空，禁止创建会议分析任务",
                status_code=422,
            )
        return transcript

    @staticmethod
    def _configuration(settings: Settings) -> tuple[str, str, str]:
        model_name = settings.effective_analysis_model
        if (
            settings.model_provider == "disabled"
            or settings.model_base_url is None
            or settings.effective_model_api_key is None
            or model_name is None
        ):
            raise ServiceUnavailableError(
                code="MODEL_PROVIDER_UNAVAILABLE",
                message="会议分析模型尚未配置",
            )
        return (
            settings.model_provider,
            model_name,
            settings.analysis_prompt_version,
        )

    async def create_job(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
        settings: Settings,
    ) -> tuple[ProcessingTask, MeetingAnalysis | None, bool]:
        provider, model_name, prompt_version = self._configuration(settings)
        transcript = await self._ready_transcript(
            session,
            context=context,
            meeting_id=meeting_id,
        )
        transcript_hash = calculate_transcript_hash(transcript.segments)
        identity = hashlib.sha256(
            f"{meeting_id}:{transcript_hash}:{prompt_version}".encode()
        ).hexdigest()
        idempotency_key = f"meeting-analysis:{identity}"
        existing = await session.scalar(
            sa.select(ProcessingTask).where(
                ProcessingTask.vault_id == context.vault_id,
                ProcessingTask.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            result = await session.scalar(_analysis_result_statement(existing.id))
            return existing, result, True

        authorization_decision_id = uuid5(
            NAMESPACE_URL,
            f"meeting-analysis-authorization:{meeting_id}:{transcript_hash}",
        )
        task = ProcessingTask(
            vault_id=context.vault_id,
            task_type=TaskType.COMPILE_MEETING,
            status=TaskStatus.QUEUED,
            meeting_id=meeting_id,
            audio_id=transcript.audio_id,
            input_artifact_ref=f"transcript:{transcript.id}",
            input_snapshot_hash=transcript_hash,
            authorization_decision_id=authorization_decision_id,
            requested_by=context.actor_id,
            idempotency_key=idempotency_key,
            provider_policy=ProviderPolicy.ALLOW_APPROVED_THIRD_PARTY,
            task_metadata={
                "input_kind": "transcript",
                "transcript_id": str(transcript.id),
                "transcript_hash": transcript_hash,
                "prompt_version": prompt_version,
                "model_provider": provider,
                "model_name": model_name,
                "segment_count": len(transcript.segments),
            },
            provider=provider,
            provider_status="queued",
            max_attempts=settings.analysis_max_attempts,
            trace_id=context.request_id,
        )
        session.add(task)
        try:
            await session.commit()
        except IntegrityError:
            await session.rollback()
            existing = await session.scalar(
                sa.select(ProcessingTask).where(
                    ProcessingTask.vault_id == context.vault_id,
                    ProcessingTask.idempotency_key == idempotency_key,
                )
            )
            if existing is None:
                raise
            result = await session.scalar(_analysis_result_statement(existing.id))
            return existing, result, True
        await session.refresh(task)
        return task, None, False

    async def get_for_meeting(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
    ) -> tuple[ProcessingTask, MeetingAnalysis | None]:
        await self._meeting(
            session,
            context=context,
            meeting_id=meeting_id,
        )
        task = await session.scalar(
            sa.select(ProcessingTask)
            .where(
                ProcessingTask.vault_id == context.vault_id,
                ProcessingTask.meeting_id == meeting_id,
                ProcessingTask.task_type == TaskType.COMPILE_MEETING,
            )
            .order_by(ProcessingTask.created_at.desc())
            .limit(1)
        )
        if task is None:
            raise NotFoundError("会议分析任务", meeting_id)
        result = await session.scalar(_analysis_result_statement(task.id))
        return task, result

    async def get_job(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        job_id: UUID,
    ) -> tuple[ProcessingTask, MeetingAnalysis | None]:
        task = await session.scalar(
            sa.select(ProcessingTask).where(
                ProcessingTask.id == job_id,
                ProcessingTask.vault_id == context.vault_id,
                ProcessingTask.task_type == TaskType.COMPILE_MEETING,
                ProcessingTask.idempotency_key.like("meeting-analysis:%"),
            )
        )
        if task is None or task.meeting_id is None:
            raise NotFoundError("会议分析任务", job_id)
        await self._meeting(
            session,
            context=context,
            meeting_id=task.meeting_id,
        )
        result = await session.scalar(_analysis_result_statement(task.id))
        return task, result

    async def retry_failed_job(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        job_id: UUID,
        idempotency_key: str,
        payload: AnalysisRetryPayload,
    ) -> tuple[ProcessingTask, MeetingAnalysis | None, bool]:
        fingerprint = hashlib.sha256(
            f"{job_id}:{payload.reason}".encode()
        ).hexdigest()
        request = await session.scalar(
            sa.select(AnalysisRetryRequest).where(
                AnalysisRetryRequest.vault_id == context.vault_id,
                AnalysisRetryRequest.idempotency_key == idempotency_key,
            )
        )
        if request is not None:
            if request.job_id != job_id or request.request_fingerprint != fingerprint:
                raise ConflictError(
                    code="IDEMPOTENCY_CONFLICT",
                    message="该幂等键已用于其他会议分析重试请求",
                )
            task = await session.scalar(
                sa.select(ProcessingTask).where(
                    ProcessingTask.id == job_id,
                    ProcessingTask.vault_id == context.vault_id,
                )
            )
            if task is None:
                raise NotFoundError("会议分析任务", job_id)
            result = await session.scalar(_analysis_result_statement(task.id))
            return task, result, True

        task = await session.scalar(
            sa.select(ProcessingTask)
            .where(
                ProcessingTask.id == job_id,
                ProcessingTask.vault_id == context.vault_id,
            )
            .with_for_update()
        )
        if task is None or task.task_type != TaskType.COMPILE_MEETING:
            raise NotFoundError("会议分析任务", job_id)
        if task.status != TaskStatus.FAILED:
            raise ConflictError(
                code="ANALYSIS_JOB_STATE_CONFLICT",
                message="只有失败的会议分析任务可以重试",
                details={"current": task.status.value},
            )
        existing_result = await session.scalar(_analysis_result_statement(task.id))
        if existing_result is not None:
            raise ConflictError(
                code="ANALYSIS_RESULT_ALREADY_EXISTS",
                message="会议分析结果已经存在，禁止重复调用模型",
            )
        session.add(
            AnalysisRetryRequest(
                vault_id=context.vault_id,
                job_id=task.id,
                idempotency_key=idempotency_key,
                request_fingerprint=fingerprint,
                reason=payload.reason,
            )
        )
        task.status = TaskStatus.QUEUED
        task.progress = 0
        task.attempt = 0
        task.attempt_count = 0
        task.available_at = datetime.now(UTC)
        task.next_retry_at = None
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        task.started_at = None
        task.finished_at = None
        task.submitted_at = None
        task.provider_status = "queued"
        task.provider_request_id = None
        task.provider_duration_ms = None
        task.error_code = None
        task.error_message = None
        task.error_details = {}
        await session.commit()
        await session.refresh(task)
        return task, None, False

    @staticmethod
    def to_read(
        task: ProcessingTask,
        result: MeetingAnalysis | None,
    ) -> MeetingAnalysisRead:
        metadata = task.task_metadata
        model_provider = (
            result.model_provider
            if result is not None
            else str(metadata.get("model_provider") or task.provider or "unknown")
        )
        model_name = (
            result.model_name
            if result is not None
            else str(metadata.get("model_name") or "unknown")
        )
        prompt_version = (
            result.prompt_version
            if result is not None
            else str(metadata.get("prompt_version") or "unknown")
        )
        transcript_hash = (
            result.transcript_hash if result is not None else task.input_snapshot_hash
        )
        summary = None
        key_points: list[AnalysisCandidateRead] = []
        decisions: list[AnalysisCandidateRead] = []
        action_items: list[AnalysisCandidateRead] = []
        review_status = None
        if result is not None:
            key_points = [
                candidate_to_read(candidate)
                for candidate in result.candidates
                if candidate.category == AnalysisCandidateCategory.KEY_POINT
            ]
            summary = AnalysisSummaryRead(
                title=result.summary_title,
                overview=result.summary_overview,
                key_points=key_points,
            )
            decisions = [
                candidate_to_read(candidate)
                for candidate in result.candidates
                if candidate.category == AnalysisCandidateCategory.DECISION
            ]
            action_items = [
                candidate_to_read(candidate)
                for candidate in result.candidates
                if candidate.category == AnalysisCandidateCategory.ACTION_ITEM
            ]
            review_status = result.review_status
        if task.meeting_id is None or task.audio_id is None:
            raise AppError(
                code="ANALYSIS_JOB_DATA_INCONSISTENT",
                message="会议分析任务关联数据不完整",
                status_code=500,
            )
        return MeetingAnalysisRead(
            analysis_job_id=task.id,
            job_id=task.id,
            meeting_id=task.meeting_id,
            audio_id=task.audio_id,
            status=task.status,
            transcript_hash=transcript_hash,
            prompt_version=prompt_version,
            model_provider=model_provider,
            model_name=model_name,
            review_status=review_status,
            summary=summary,
            title=result.summary_title if result is not None else None,
            overall_summary=(
                result.summary_overview if result is not None else None
            ),
            key_points=key_points,
            decisions=decisions,
            decision_candidates=decisions,
            action_items=action_items,
            action_item_candidates=action_items,
            error_code=task.error_code,
            error_message=task.error_message,
            created_at=task.created_at,
            started_at=task.started_at,
            finished_at=task.finished_at,
            updated_at=task.updated_at,
        )


class AnalysisCandidateService:
    async def list(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        limit: int,
        cursor: str | None = None,
        status: AnalysisCandidateReviewStatus | None = None,
        category: AnalysisCandidateCategory | None = None,
        meeting_id: UUID | None = None,
        project_id: UUID | None = None,
    ) -> AnalysisCandidateListRead:
        predicates = [
            AnalysisCandidate.vault_id == context.vault_id,
            MeetingAnalysis.vault_id == context.vault_id,
            *sql_scope_predicates(
                context,
                Meeting,
                requested_project_id=project_id,
            ),
        ]
        if status is not None:
            predicates.append(AnalysisCandidate.review_status == status)
        if category is not None:
            predicates.append(AnalysisCandidate.category == category)
        if meeting_id is not None:
            predicates.append(Meeting.id == meeting_id)
        if cursor is not None:
            cursor_updated_at, cursor_id = decode_timestamp_cursor(
                cursor,
                kind="analysis_candidate",
            )
            predicates.append(
                sa.or_(
                    AnalysisCandidate.updated_at < cursor_updated_at,
                    sa.and_(
                        AnalysisCandidate.updated_at == cursor_updated_at,
                        AnalysisCandidate.id < cursor_id,
                    ),
                )
            )

        rows = list(
            (
                await session.execute(
                    sa.select(
                        AnalysisCandidate,
                        Meeting.id,
                        Meeting.started_at,
                        MeetingAnalysis.transcript_id,
                    )
                    .join(
                        MeetingAnalysis,
                        MeetingAnalysis.id == AnalysisCandidate.analysis_id,
                    )
                    .join(Meeting, Meeting.id == MeetingAnalysis.meeting_id)
                    .where(*predicates)
                    .order_by(
                        AnalysisCandidate.updated_at.desc(),
                        AnalysisCandidate.id.desc(),
                    )
                    .limit(limit + 1)
                )
            ).all()
        )
        page_rows = rows[:limit]
        source_ids = {
            UUID(str(source_id))
            for candidate, *_ in page_rows
            for source_id in candidate.source_segment_ids
        }
        valid_sources: dict[UUID, tuple[UUID, UUID]] = {}
        if source_ids:
            segment_rows = (
                await session.execute(
                    sa.select(
                        TranscriptSegment.id,
                        TranscriptSegment.meeting_id,
                        TranscriptSegment.transcript_id,
                    ).where(TranscriptSegment.id.in_(source_ids))
                )
            ).all()
            valid_sources = {
                segment_id: (segment_meeting_id, transcript_id)
                for segment_id, segment_meeting_id, transcript_id in segment_rows
            }

        items: list[AnalysisCandidateListItem] = []
        for candidate, row_meeting_id, meeting_started_at, transcript_id in page_rows:
            candidate_sources = [UUID(str(value)) for value in candidate.source_segment_ids]
            if any(
                valid_sources.get(source_id) != (row_meeting_id, transcript_id)
                for source_id in candidate_sources
            ):
                raise ConflictError(
                    code="SOURCE_SEGMENT_INTEGRITY_ERROR",
                    message="Candidate source segments do not belong to its meeting.",
                    details={"candidate_id": str(candidate.id)},
                )
            items.append(
                AnalysisCandidateListItem(
                    id=candidate.id,
                    meeting_id=row_meeting_id,
                    meeting_started_at=meeting_started_at,
                    category=candidate.category,
                    title=candidate.title,
                    content=candidate.content,
                    owner=candidate.owner,
                    due_at=candidate.due_at,
                    confidence=candidate.confidence,
                    review_status=candidate.review_status,
                    version=candidate.row_version,
                    source_segment_ids=candidate_sources,
                    updated_at=candidate.updated_at,
                )
            )

        next_cursor = None
        if len(rows) > limit and page_rows:
            last_candidate = page_rows[-1][0]
            next_cursor = encode_timestamp_cursor(
                kind="analysis_candidate",
                timestamp=last_candidate.updated_at,
                item_id=last_candidate.id,
            )
        return AnalysisCandidateListRead(items=items, next_cursor=next_cursor)

    async def batch_review(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: AnalysisCandidateBatchPayload,
        approve: bool,
    ) -> AnalysisCandidateBatchRead:
        results: list[AnalysisCandidateBatchResult] = []
        for item in payload.items:
            try:
                candidate, replayed = await self.review(
                    session,
                    context=context,
                    candidate_id=item.candidate_id,
                    expected_version=item.expected_version,
                    approve=approve,
                )
                results.append(
                    AnalysisCandidateBatchResult(
                        candidate_id=candidate.id,
                        outcome="success",
                        review_status=candidate.review_status,
                        version=candidate.row_version,
                        idempotent_replay=replayed,
                    )
                )
            except AppError as exc:
                await session.rollback()
                results.append(
                    AnalysisCandidateBatchResult(
                        candidate_id=item.candidate_id,
                        outcome="conflict" if exc.status_code == 409 else "failed",
                        error_code=exc.code,
                        message=exc.message,
                    )
                )
        return AnalysisCandidateBatchRead(
            items=results,
            succeeded=sum(item.outcome == "success" for item in results),
            conflicted=sum(item.outcome == "conflict" for item in results),
            failed=sum(item.outcome == "failed" for item in results),
        )

    async def _get_with_meeting(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        candidate_id: UUID,
        for_update: bool = False,
    ) -> tuple[AnalysisCandidate, Meeting]:
        statement = (
            sa.select(AnalysisCandidate, Meeting)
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
        )
        if for_update:
            statement = statement.with_for_update()
        row = (await session.execute(statement)).first()
        if row is None:
            raise NotFoundError("分析候选项", candidate_id)
        candidate, meeting = row
        if not may_access_item(
            context,
            classification=meeting.classification,
            project_id=meeting.project_id,
        ):
            raise NotFoundError("分析候选项", candidate_id)
        return candidate, meeting

    @staticmethod
    def _check_version(candidate: AnalysisCandidate, expected_version: int) -> None:
        if candidate.row_version == expected_version:
            return
        raise ConflictError(
            code="VERSION_CONFLICT",
            message="候选项版本已更新，请刷新后重试",
            details={
                "candidate_id": str(candidate.id),
                "expected_version": expected_version,
                "current_version": candidate.row_version,
            },
        )

    @staticmethod
    def _audit(
        session: AsyncSession,
        *,
        context: AccessContext,
        candidate: AnalysisCandidate,
        meeting: Meeting,
        operation: str,
        changed_fields: list[str],
        before_version: int,
        after_version: int,
    ) -> None:
        add_audit_event(
            session,
            context=context,
            event_type=f"analysis_candidate.{operation}",
            resource_type="analysis_candidate",
            resource_id=candidate.id,
            action=operation,
            classification=meeting.classification,
            metadata={
                "changed_fields": changed_fields,
                "before_version": before_version,
                "after_version": after_version,
                "review_status": candidate.review_status.value,
            },
        )

    async def edit(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        candidate_id: UUID,
        payload: AnalysisCandidateEditPayload,
    ) -> AnalysisCandidate:
        candidate, meeting = await self._get_with_meeting(
            session,
            context=context,
            candidate_id=candidate_id,
            for_update=True,
        )
        if candidate.review_status != AnalysisCandidateReviewStatus.NEEDS_REVIEW:
            raise ConflictError(
                code="CANDIDATE_NOT_EDITABLE",
                message="仅待审核候选项允许编辑",
                details={
                    "candidate_id": str(candidate.id),
                    "current_status": candidate.review_status.value,
                },
            )
        self._check_version(candidate, payload.expected_version)

        before_version = candidate.row_version
        changes = payload.model_dump(
            exclude_unset=True,
            exclude={"expected_version"},
        )
        changed_fields: list[str] = []
        for field_name in ("title", "content", "owner", "due_at"):
            if field_name not in changes:
                continue
            new_value = changes[field_name]
            if getattr(candidate, field_name) != new_value:
                setattr(candidate, field_name, new_value)
                changed_fields.append(field_name)
        await session.flush()
        self._audit(
            session,
            context=context,
            candidate=candidate,
            meeting=meeting,
            operation="edit",
            changed_fields=changed_fields,
            before_version=before_version,
            after_version=candidate.row_version,
        )
        await session.commit()
        await session.refresh(candidate)
        return candidate

    async def review(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        candidate_id: UUID,
        expected_version: int,
        approve: bool,
    ) -> tuple[AnalysisCandidate, bool]:
        candidate, meeting = await self._get_with_meeting(
            session,
            context=context,
            candidate_id=candidate_id,
            for_update=True,
        )
        target = (
            AnalysisCandidateReviewStatus.APPROVED
            if approve
            else AnalysisCandidateReviewStatus.REJECTED
        )
        operation = "confirm" if approve else "reject"
        before_version = candidate.row_version
        if candidate.review_status == target:
            self._audit(
                session,
                context=context,
                candidate=candidate,
                meeting=meeting,
                operation=operation,
                changed_fields=[],
                before_version=before_version,
                after_version=before_version,
            )
            await session.commit()
            await session.refresh(candidate)
            return candidate, True
        if candidate.review_status != AnalysisCandidateReviewStatus.NEEDS_REVIEW:
            raise ConflictError(
                code="INVALID_STATE_TRANSITION",
                message="当前审核状态不允许执行该操作",
                details={
                    "candidate_id": str(candidate.id),
                    "current_status": candidate.review_status.value,
                    "target_status": target.value,
                },
            )
        self._check_version(candidate, expected_version)

        candidate.review_status = target
        candidate.reviewer_id = context.actor_id
        candidate.reviewed_at = datetime.now(UTC)
        await session.flush()
        self._audit(
            session,
            context=context,
            candidate=candidate,
            meeting=meeting,
            operation=operation,
            changed_fields=["review_status", "reviewer_id", "reviewed_at"],
            before_version=before_version,
            after_version=candidate.row_version,
        )
        await session.commit()
        await session.refresh(candidate)
        return candidate, False
