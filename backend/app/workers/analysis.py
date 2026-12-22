from __future__ import annotations

import asyncio
import json
import logging
import re
from datetime import UTC, datetime
from uuid import NAMESPACE_URL, UUID, uuid5

import sqlalchemy as sa
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import mask_tracking_id, safe_error_message
from app.db.database import Database
from app.db.task_queue import claim_next_task
from app.models.analysis import AnalysisCandidate, MeetingAnalysis
from app.models.enums import (
    AnalysisCandidateCategory,
    AnalysisCandidateReviewStatus,
    IngestStatus,
    TaskStatus,
    TaskType,
)
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.models.transcription import Transcript
from app.schemas.analysis import AnalysisCandidatePayload, MeetingAnalysisPayload
from app.services.analysis import calculate_transcript_hash
from app.services.model_gateway import (
    MeetingEvidence,
    ModelGateway,
    ModelGatewayError,
    StructuredAnalysisOutput,
)

logger = logging.getLogger(__name__)
_SPACE = re.compile(r"\s+")


class AnalysisResultError(RuntimeError):
    def __init__(
        self,
        *,
        code: str,
        safe_message: str,
        request_id: str | None = None,
        duration_ms: int | None = None,
    ) -> None:
        super().__init__(safe_message)
        self.code = code
        self.safe_message = safe_message
        self.request_id = request_id
        self.duration_ms = duration_ms


class MeetingAnalysisWorker:
    def __init__(
        self,
        *,
        database: Database,
        gateway: ModelGateway,
        settings: Settings,
    ) -> None:
        self.database = database
        self.gateway = gateway
        self.settings = settings
        self.worker_id = f"{settings.worker_id}-analysis"
        self.lease_seconds = settings.worker_lease_seconds

    async def _recover_expired(self, session: AsyncSession) -> None:
        now = datetime.now(UTC)
        tasks = list(
            (
                await session.scalars(
                    sa.select(ProcessingTask)
                    .where(
                        ProcessingTask.task_type == TaskType.COMPILE_MEETING,
                        ProcessingTask.idempotency_key.like("meeting-analysis:%"),
                        ProcessingTask.status == TaskStatus.RUNNING,
                        ProcessingTask.lease_expires_at <= now,
                    )
                    .order_by(ProcessingTask.lease_expires_at.asc())
                    .with_for_update(skip_locked=True)
                    .limit(100)
                )
            ).all()
        )
        for task in tasks:
            task.lease_owner = None
            task.lease_expires_at = None
            task.heartbeat_at = None
            if task.provider_status == "requesting":
                task.status = TaskStatus.FAILED
                task.finished_at = now
                task.provider_status = "outcome_unknown"
                task.error_code = "MODEL_CALL_OUTCOME_UNKNOWN"
                task.error_message = (
                    "模型调用结果未知；为避免重复计费，任务不会自动重复调用"
                )
            elif task.attempt >= task.max_attempts:
                task.status = TaskStatus.FAILED
                task.finished_at = now
                task.provider_status = "failed"
                task.error_code = "ANALYSIS_RETRY_BUDGET_EXHAUSTED"
                task.error_message = "会议分析任务重试次数已用尽"
            else:
                task.status = TaskStatus.QUEUED
                task.available_at = now
                task.provider_status = "queued"
        # Sessions intentionally disable autoflush. Persist recovery changes
        # before claim_next_task queries the queue in the same transaction,
        # otherwise a safely recoverable pre-request task remains invisible
        # until a later worker loop.
        await session.flush()

    async def run_once(self) -> bool:
        async with self.database.transaction() as session:
            await self._recover_expired(session)
            task = await claim_next_task(
                session,
                worker_id=self.worker_id,
                lease_seconds=self.lease_seconds,
                task_types={TaskType.COMPILE_MEETING},
                analysis_tasks_only=True,
            )
            if task is not None:
                task.attempt_count += 1
                task.provider_status = "preparing"
                task.provider = str(
                    task.task_metadata.get("model_provider")
                    or self.settings.model_provider
                )
        if task is None:
            return False
        logger.info(
            "meeting analysis job claimed job_id=%s meeting_id=%s worker_id=%s",
            task.id,
            task.meeting_id,
            self.worker_id,
        )
        try:
            await self._process(task.id)
        except ModelGatewayError as exc:
            await self._fail_task(
                task.id,
                code=exc.code,
                message=exc.safe_message,
                retryable=exc.retryable,
                request_id=exc.request_id,
                duration_ms=exc.duration_ms,
            )
        except AnalysisResultError as exc:
            await self._fail_task(
                task.id,
                code=exc.code,
                message=exc.safe_message,
                retryable=False,
                request_id=exc.request_id,
                duration_ms=exc.duration_ms,
            )
        except AppError as exc:
            await self._fail_task(
                task.id,
                code=exc.code,
                message=exc.message,
                retryable=exc.retryable,
            )
        except Exception as exc:
            logger.error(
                "meeting analysis job failed job_id=%s error_type=%s",
                task.id,
                type(exc).__name__,
            )
            await self._fail_task(
                task.id,
                code="ANALYSIS_STORAGE_FAILED",
                message=safe_error_message("会议分析结果保存失败"),
                retryable=False,
            )
        return True

    async def _process(self, task_id: UUID) -> None:
        input_data = await self._load_input(task_id)
        if input_data is None:
            return
        transcript, segments, prompt_version = input_data
        await self._mark_requesting(task_id)
        output = await self.gateway.analyze_meeting(
            segments=segments,
            prompt_version=prompt_version,
        )
        payload = self._validate_output(output)
        normalized = self._normalize_output(
            task_id=task_id,
            payload=payload,
            segments=segments,
            output=output,
        )
        await self._persist_result(
            task_id=task_id,
            transcript=transcript,
            normalized=normalized,
            output=output,
        )

    async def _load_input(
        self,
        task_id: UUID,
    ) -> tuple[Transcript, list[MeetingEvidence], str] | None:
        async with self.database.transaction() as session:
            task = await session.scalar(
                sa.select(ProcessingTask)
                .where(ProcessingTask.id == task_id)
                .with_for_update()
            )
            if task is None:
                raise AppError(
                    code="ANALYSIS_JOB_NOT_FOUND",
                    message="会议分析任务不存在",
                    status_code=404,
                )
            existing = await session.scalar(
                sa.select(MeetingAnalysis).where(MeetingAnalysis.job_id == task.id)
            )
            if existing is not None:
                self._mark_succeeded(task)
                return None
            if task.status != TaskStatus.RUNNING or task.lease_owner != self.worker_id:
                raise AppError(
                    code="ANALYSIS_LEASE_CONFLICT",
                    message="会议分析任务租约已失效",
                    status_code=409,
                )
            transcript_id_raw = task.task_metadata.get("transcript_id")
            try:
                transcript_id = UUID(str(transcript_id_raw))
            except (TypeError, ValueError) as exc:
                raise AppError(
                    code="ANALYSIS_INPUT_INVALID",
                    message="会议分析任务缺少有效逐字稿引用",
                    status_code=422,
                ) from exc
            transcript = await session.scalar(
                sa.select(Transcript)
                .options(selectinload(Transcript.segments))
                .where(
                    Transcript.id == transcript_id,
                    Transcript.vault_id == task.vault_id,
                    Transcript.meeting_id == task.meeting_id,
                )
            )
            if (
                transcript is None
                or not transcript.full_text.strip()
                or not transcript.segments
            ):
                raise AppError(
                    code="ANALYSIS_TRANSCRIPT_EMPTY",
                    message="逐字稿为空，禁止调用会议分析模型",
                    status_code=422,
                )
            transcript_hash = calculate_transcript_hash(transcript.segments)
            if transcript_hash != task.input_snapshot_hash:
                raise AppError(
                    code="ANALYSIS_TRANSCRIPT_CHANGED",
                    message="逐字稿版本与分析任务输入不一致",
                    status_code=409,
                )
            ordered = sorted(transcript.segments, key=lambda item: item.sequence)
            evidence = [
                MeetingEvidence(
                    segment_id=item.id,
                    sequence=item.sequence,
                    start_ms=item.start_ms,
                    end_ms=item.end_ms,
                    speaker=item.speaker,
                    text=item.text,
                )
                for item in ordered
            ]
            prompt_version = str(task.task_metadata.get("prompt_version") or "")
            if not prompt_version:
                raise AppError(
                    code="ANALYSIS_INPUT_INVALID",
                    message="会议分析任务缺少提示词版本",
                    status_code=422,
                )
            return transcript, evidence, prompt_version

    async def _mark_requesting(self, task_id: UUID) -> None:
        async with self.database.transaction() as session:
            task = await self._leased_task(session, task_id)
            task.provider_status = "requesting"
            task.submitted_at = datetime.now(UTC)
            task.progress = 30

    @staticmethod
    def _validate_output(output: StructuredAnalysisOutput) -> MeetingAnalysisPayload:
        if not output.content.strip():
            raise AnalysisResultError(
                code="MODEL_EMPTY_RESULT",
                safe_message="会议分析模型返回空结果",
                request_id=output.request_id,
                duration_ms=output.duration_ms,
            )
        try:
            decoded = json.loads(output.content)
        except json.JSONDecodeError as exc:
            raise AnalysisResultError(
                code="MODEL_RESULT_INVALID_JSON",
                safe_message="会议分析模型返回的 JSON 无法解析",
                request_id=output.request_id,
                duration_ms=output.duration_ms,
            ) from exc
        if not isinstance(decoded, dict) or not decoded:
            raise AnalysisResultError(
                code="MODEL_EMPTY_RESULT",
                safe_message="会议分析模型返回空结果",
                request_id=output.request_id,
                duration_ms=output.duration_ms,
            )
        try:
            return MeetingAnalysisPayload.model_validate(decoded)
        except ValidationError as exc:
            raise AnalysisResultError(
                code="MODEL_RESULT_SCHEMA_INVALID",
                safe_message="会议分析模型结果缺少必要字段或字段格式无效",
                request_id=output.request_id,
                duration_ms=output.duration_ms,
            ) from exc

    @staticmethod
    def _candidate_key(candidate: AnalysisCandidatePayload) -> tuple[object, ...]:
        def normalize(value: str) -> str:
            return _SPACE.sub(" ", value.strip()).casefold()

        return (
            normalize(candidate.title),
            normalize(candidate.content),
            normalize(candidate.owner) if candidate.owner else None,
            candidate.due_at.isoformat() if candidate.due_at else None,
            tuple(sorted(str(item) for item in candidate.source_segment_ids)),
        )

    @classmethod
    def _normalize_candidates(
        cls,
        *,
        task_id: UUID,
        category: str,
        candidates: list[AnalysisCandidatePayload],
        segment_order: dict[UUID, int],
        output: StructuredAnalysisOutput,
    ) -> list[dict[str, object]]:
        normalized: list[dict[str, object]] = []
        seen: set[tuple[object, ...]] = set()
        known_ids = set(segment_order)
        for candidate in candidates:
            missing = set(candidate.source_segment_ids) - known_ids
            if missing:
                raise AnalysisResultError(
                    code="ANALYSIS_SOURCE_SEGMENT_INVALID",
                    safe_message="会议分析结果引用了不存在的逐字稿分段",
                    request_id=output.request_id,
                    duration_ms=output.duration_ms,
                )
            key = cls._candidate_key(candidate)
            if key in seen:
                continue
            seen.add(key)
            sources = sorted(
                candidate.source_segment_ids,
                key=lambda item: segment_order[item],
            )
            stable_id = uuid5(
                NAMESPACE_URL,
                f"meeting-analysis:{task_id}:{category}:"
                + json.dumps(key, ensure_ascii=False, default=str),
            )
            normalized.append(
                {
                    "candidate_id": str(stable_id),
                    "title": candidate.title,
                    "content": candidate.content,
                    "owner": candidate.owner,
                    "due_at": (
                        candidate.due_at.isoformat() if candidate.due_at else None
                    ),
                    "confidence": candidate.confidence,
                    "source_segment_ids": [str(item) for item in sources],
                }
            )
        return normalized

    @classmethod
    def _normalize_output(
        cls,
        *,
        task_id: UUID,
        payload: MeetingAnalysisPayload,
        segments: list[MeetingEvidence],
        output: StructuredAnalysisOutput,
    ) -> dict[str, object]:
        segment_order = {item.segment_id: item.sequence for item in segments}
        return {
            "summary_title": payload.summary.title,
            "summary_overview": payload.summary.overview,
            "key_points": cls._normalize_candidates(
                task_id=task_id,
                category="key_point",
                candidates=payload.summary.key_points,
                segment_order=segment_order,
                output=output,
            ),
            "decisions": cls._normalize_candidates(
                task_id=task_id,
                category="decision",
                candidates=payload.decisions,
                segment_order=segment_order,
                output=output,
            ),
            "action_items": cls._normalize_candidates(
                task_id=task_id,
                category="action_item",
                candidates=payload.action_items,
                segment_order=segment_order,
                output=output,
            ),
        }

    @staticmethod
    def _candidate_models(
        *,
        analysis: MeetingAnalysis,
        normalized: dict[str, object],
    ) -> list[AnalysisCandidate]:
        candidates: list[AnalysisCandidate] = []
        categories = (
            ("key_points", AnalysisCandidateCategory.KEY_POINT),
            ("decisions", AnalysisCandidateCategory.DECISION),
            ("action_items", AnalysisCandidateCategory.ACTION_ITEM),
        )
        for field_name, category in categories:
            values = normalized[field_name]
            assert isinstance(values, list)
            for position, value in enumerate(values):
                assert isinstance(value, dict)
                due_at_raw = value.get("due_at")
                due_at = (
                    datetime.fromisoformat(str(due_at_raw))
                    if due_at_raw is not None
                    else None
                )
                title = str(value["title"])
                content = str(value["content"])
                owner_value = value.get("owner")
                owner = str(owner_value) if owner_value is not None else None
                candidates.append(
                    AnalysisCandidate(
                        id=UUID(str(value["candidate_id"])),
                        vault_id=analysis.vault_id,
                        analysis=analysis,
                        category=category,
                        position=position,
                        original_title=title,
                        original_content=content,
                        original_owner=owner,
                        original_due_at=due_at,
                        title=title,
                        content=content,
                        owner=owner,
                        due_at=due_at,
                        confidence=float(value["confidence"]),
                        source_segment_ids=list(value["source_segment_ids"]),
                        review_status=AnalysisCandidateReviewStatus.NEEDS_REVIEW,
                    )
                )
        return candidates

    async def _persist_result(
        self,
        *,
        task_id: UUID,
        transcript: Transcript,
        normalized: dict[str, object],
        output: StructuredAnalysisOutput,
    ) -> None:
        async with self.database.transaction() as session:
            task = await self._leased_task(session, task_id)
            existing = await session.scalar(
                sa.select(MeetingAnalysis).where(MeetingAnalysis.job_id == task.id)
            )
            if existing is not None:
                self._mark_succeeded(task)
                return
            current_transcript = await session.scalar(
                sa.select(Transcript)
                .options(selectinload(Transcript.segments))
                .where(Transcript.id == transcript.id)
            )
            if current_transcript is None or (
                calculate_transcript_hash(current_transcript.segments)
                != task.input_snapshot_hash
            ):
                raise AppError(
                    code="ANALYSIS_TRANSCRIPT_CHANGED",
                    message="逐字稿在分析过程中发生变化",
                    status_code=409,
                )
            metadata = task.task_metadata
            analysis = MeetingAnalysis(
                vault_id=task.vault_id,
                meeting_id=current_transcript.meeting_id,
                audio_id=current_transcript.audio_id,
                transcript_id=current_transcript.id,
                job_id=task.id,
                transcript_hash=task.input_snapshot_hash,
                prompt_version=str(metadata["prompt_version"]),
                model_provider=output.provider,
                model_name=output.model,
                model_request_id=mask_tracking_id(output.request_id),
                model_duration_ms=output.duration_ms,
                review_status="needs_review",
                summary_title=str(normalized["summary_title"]),
                summary_overview=str(normalized["summary_overview"]),
                key_points=list(normalized["key_points"]),  # type: ignore[arg-type]
                decisions=list(normalized["decisions"]),  # type: ignore[arg-type]
                action_items=list(normalized["action_items"]),  # type: ignore[arg-type]
            )
            session.add(analysis)
            session.add_all(
                self._candidate_models(
                    analysis=analysis,
                    normalized=normalized,
                )
            )
            await session.flush()
            task.provider = output.provider
            task.provider_status = "succeeded"
            task.provider_request_id = mask_tracking_id(output.request_id)
            task.provider_duration_ms = output.duration_ms
            self._mark_succeeded(task)
            meeting = await session.get(Meeting, current_transcript.meeting_id)
            if meeting is not None:
                meeting.ingest_status = IngestStatus.NEEDS_REVIEW

    @staticmethod
    def _mark_succeeded(task: ProcessingTask) -> None:
        task.status = TaskStatus.SUCCEEDED
        task.progress = 100
        task.finished_at = datetime.now(UTC)
        task.error_code = None
        task.error_message = None
        task.error_details = {}
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None

    async def _fail_task(
        self,
        task_id: UUID,
        *,
        code: str,
        message: str,
        retryable: bool,
        request_id: str | None = None,
        duration_ms: int | None = None,
    ) -> None:
        async with self.database.transaction() as session:
            task = await session.scalar(
                sa.select(ProcessingTask)
                .where(ProcessingTask.id == task_id)
                .with_for_update()
            )
            if task is None or task.status == TaskStatus.SUCCEEDED:
                return
            task.status = TaskStatus.FAILED
            task.progress = 0
            task.finished_at = datetime.now(UTC)
            task.provider_status = "failed"
            task.provider_request_id = mask_tracking_id(request_id)
            task.provider_duration_ms = duration_ms
            task.error_code = code[:128]
            task.error_message = safe_error_message(message)
            task.error_details = {"retryable": retryable}
            task.lease_owner = None
            task.lease_expires_at = None
            task.heartbeat_at = None
        logger.warning(
            "meeting analysis job failed job_id=%s error_code=%s retryable=%s",
            task_id,
            code,
            retryable,
        )

    async def _leased_task(
        self,
        session: AsyncSession,
        task_id: UUID,
    ) -> ProcessingTask:
        task = await session.scalar(
            sa.select(ProcessingTask)
            .where(ProcessingTask.id == task_id)
            .with_for_update()
        )
        if (
            task is None
            or task.status != TaskStatus.RUNNING
            or task.lease_owner != self.worker_id
        ):
            raise AppError(
                code="ANALYSIS_LEASE_CONFLICT",
                message="会议分析任务未由当前 Worker 持有",
                status_code=409,
            )
        return task

    async def run_forever(self) -> None:
        while True:
            processed = await self.run_once()
            if not processed:
                await asyncio.sleep(self.settings.worker_poll_interval_seconds)
