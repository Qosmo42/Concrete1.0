from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from uuid import UUID, uuid5

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.asr.base import AsrProvider, AsrProviderError, AsrResult, ProviderJobState
from app.core.errors import AppError, ConflictError
from app.models.audio import AudioFile
from app.models.enums import TaskStatus, TaskType
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.models.transcription import (
    AsrCallLog,
    JobRetryRequest,
    Transcript,
    TranscriptSegment,
)
from app.services.access import AccessContext
from app.services.audit import add_audit_event
from app.services.transcription_state import TranscriptionStateMachine


@dataclass(frozen=True, slots=True)
class TranscriptLookup:
    meeting: Meeting
    job: ProcessingTask | None
    transcript: Transcript | None


class TranscriptionService:
    def __init__(
        self,
        state_machine: TranscriptionStateMachine | None = None,
    ) -> None:
        self.state_machine = state_machine or TranscriptionStateMachine()

    async def get_job(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        job_id: UUID,
        for_update: bool = False,
    ) -> ProcessingTask:
        statement = sa.select(ProcessingTask).where(
            ProcessingTask.id == job_id,
            ProcessingTask.vault_id == context.vault_id,
            ProcessingTask.task_type == TaskType.TRANSCRIBE,
        )
        if for_update:
            statement = statement.with_for_update()
        job = await session.scalar(statement)
        if job is None:
            raise AppError(
                code="JOB_NOT_FOUND",
                message="转写任务不存在",
                status_code=404,
            )
        return job

    async def get_transcript(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID,
    ) -> TranscriptLookup:
        meeting = await session.scalar(
            sa.select(Meeting).where(
                Meeting.id == meeting_id,
                Meeting.vault_id == context.vault_id,
            )
        )
        if meeting is None:
            raise AppError(
                code="MEETING_NOT_FOUND",
                message="会议不存在",
                status_code=404,
            )
        job = await session.scalar(
            sa.select(ProcessingTask)
            .where(
                ProcessingTask.vault_id == context.vault_id,
                ProcessingTask.meeting_id == meeting_id,
                ProcessingTask.task_type == TaskType.TRANSCRIBE,
            )
            .order_by(ProcessingTask.created_at.desc())
            .limit(1)
        )
        transcript = None
        if job is not None and job.status == TaskStatus.SUCCEEDED:
            transcript = await session.scalar(
                sa.select(Transcript)
                .options(selectinload(Transcript.segments))
                .where(
                    Transcript.vault_id == context.vault_id,
                    Transcript.job_id == job.id,
                )
            )
            if transcript is None:
                raise AppError(
                    code="TRANSCRIPT_STORAGE_FAILED",
                    message="任务已完成但逐字稿记录不可用",
                    status_code=500,
                    retryable=True,
                )
        return TranscriptLookup(
            meeting=meeting,
            job=job,
            transcript=transcript,
        )

    async def persist_result_and_succeed(
        self,
        session: AsyncSession,
        *,
        task: ProcessingTask,
        worker_id: str,
        result: AsrResult,
    ) -> Transcript:
        if task.audio_id is None or task.meeting_id is None:
            raise AppError(
                code="TRANSCRIPT_STORAGE_FAILED",
                message="转写任务缺少会议或音频关联",
                status_code=500,
                retryable=True,
            )
        locked = await session.scalar(
            sa.select(ProcessingTask)
            .where(ProcessingTask.id == task.id)
            .with_for_update()
        )
        if locked is None:
            raise AppError(
                code="JOB_NOT_FOUND",
                message="转写任务不存在",
                status_code=404,
            )
        audio = await session.scalar(
            sa.select(AudioFile).where(
                AudioFile.id == locked.audio_id,
                AudioFile.meeting_id == locked.meeting_id,
                AudioFile.transcription_task_id == locked.id,
                AudioFile.vault_id == locked.vault_id,
            )
        )
        if audio is None:
            raise AppError(
                code="TRANSCRIPT_STORAGE_FAILED",
                message="任务、会议与音频关联不一致",
                status_code=500,
                retryable=True,
            )

        normalized = sorted(
            enumerate(result.segments),
            key=lambda item: (item[1].start_ms, item[0]),
        )
        segment_rows: list[TranscriptSegment] = []
        seen_provider_ids: set[str] = set()
        for provider_index, segment in normalized:
            if not segment.text.strip():
                continue
            if segment.start_ms < 0 or segment.end_ms <= segment.start_ms:
                raise AppError(
                    code="ASR_PERMANENT_FAILURE",
                    message="ASR 返回了无效的逐字稿时间范围",
                    status_code=422,
                )
            if (
                segment.provider_segment_id is not None
                and segment.provider_segment_id in seen_provider_ids
            ):
                raise AppError(
                    code="ASR_PERMANENT_FAILURE",
                    message="ASR 返回了重复的供应商分段标识",
                    status_code=422,
                )
            if segment.provider_segment_id is not None:
                seen_provider_ids.add(segment.provider_segment_id)
                stable_key = (
                    f"provider:{result.provider}:{segment.provider_segment_id}"
                )
            else:
                text_hash = hashlib.sha256(
                    segment.text.encode("utf-8")
                ).hexdigest()
                stable_key = (
                    f"segment:{provider_index}:{segment.start_ms}:"
                    f"{segment.end_ms}:{text_hash}"
                )
            segment_rows.append(
                TranscriptSegment(
                    id=uuid5(locked.id, stable_key),
                    meeting_id=locked.meeting_id,
                    audio_id=locked.audio_id,
                    job_id=locked.id,
                    sequence=len(segment_rows) + 1,
                    start_ms=segment.start_ms,
                    end_ms=segment.end_ms,
                    speaker=segment.speaker,
                    text=segment.text,
                    confidence=segment.confidence,
                    provider=result.provider,
                    provider_segment_id=segment.provider_segment_id,
                )
            )
        if not segment_rows:
            raise AppError(
                code="ASR_PERMANENT_FAILURE",
                message="ASR 返回了空逐字稿或无有效分段",
                status_code=422,
            )
        full_text = "".join(item.text for item in segment_rows)
        if not full_text.strip():
            raise AppError(
                code="ASR_PERMANENT_FAILURE",
                message="ASR 返回了空逐字稿",
                status_code=422,
            )

        existing = await session.scalar(
            sa.select(Transcript)
            .options(selectinload(Transcript.segments))
            .where(Transcript.job_id == locked.id)
        )
        if existing is not None:
            self._validate_duplicate_result(existing, segment_rows, full_text)
            self.state_machine.succeed(
                locked,
                worker_id=worker_id,
                transcript_saved=True,
            )
            await session.flush()
            return existing

        transcript = Transcript(
            vault_id=locked.vault_id,
            meeting_id=locked.meeting_id,
            audio_id=locked.audio_id,
            job_id=locked.id,
            full_text=full_text,
            provider=result.provider,
            provider_request_id=result.request_id,
        )
        transcript.segments = segment_rows
        session.add(transcript)
        await session.flush()
        self.state_machine.succeed(
            locked,
            worker_id=worker_id,
            transcript_saved=True,
        )
        await session.flush()
        return transcript

    @staticmethod
    def _validate_duplicate_result(
        existing: Transcript,
        incoming: list[TranscriptSegment],
        full_text: str,
    ) -> None:
        stored = sorted(existing.segments, key=lambda item: item.sequence)
        same = existing.full_text == full_text and len(stored) == len(incoming)
        if same:
            same = all(
                (
                    left.id,
                    left.sequence,
                    left.start_ms,
                    left.end_ms,
                    left.speaker,
                    left.text,
                    left.confidence,
                    left.provider,
                    left.provider_segment_id,
                )
                == (
                    right.id,
                    right.sequence,
                    right.start_ms,
                    right.end_ms,
                    right.speaker,
                    right.text,
                    right.confidence,
                    right.provider,
                    right.provider_segment_id,
                )
                for left, right in zip(stored, incoming, strict=True)
            )
        if not same:
            raise ConflictError(
                code="TRANSCRIPT_RESULT_CONFLICT",
                message="同一供应商任务返回了不一致的逐字稿结果",
            )

    async def retry_failed_job(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        job_id: UUID,
        idempotency_key: str,
        reason: str,
        provider: AsrProvider | None,
    ) -> tuple[ProcessingTask, bool]:
        fingerprint = hashlib.sha256(
            json.dumps(
                {
                    "job_id": str(job_id),
                    "reason": reason,
                },
                sort_keys=True,
                separators=(",", ":"),
            ).encode("utf-8")
        ).hexdigest()
        existing_request = await session.scalar(
            sa.select(JobRetryRequest).where(
                JobRetryRequest.vault_id == context.vault_id,
                JobRetryRequest.idempotency_key == idempotency_key,
            )
        )
        if existing_request is not None:
            return await self._replay_retry(
                session,
                context=context,
                job_id=job_id,
                fingerprint=fingerprint,
                existing=existing_request,
            )

        job = await self.get_job(
            session,
            context=context,
            job_id=job_id,
            for_update=True,
        )
        existing_request = await session.scalar(
            sa.select(JobRetryRequest).where(
                JobRetryRequest.vault_id == context.vault_id,
                JobRetryRequest.idempotency_key == idempotency_key,
            )
        )
        if existing_request is not None:
            return await self._replay_retry(
                session,
                context=context,
                job_id=job_id,
                fingerprint=fingerprint,
                existing=existing_request,
            )
        if job.status != TaskStatus.FAILED:
            raise ConflictError(
                code="JOB_RETRY_NOT_ALLOWED",
                message="仅最终失败的转写任务可以人工重试",
                details={"current": job.status.value},
            )

        keep_provider_job = job.provider_job_id is not None
        if job.provider_job_id is not None and provider is not None:
            try:
                provider_status = await provider.get_status(job.provider_job_id)
            except AsrProviderError as exc:
                session.add(
                    AsrCallLog(
                        vault_id=job.vault_id,
                        job_id=job.id,
                        operation="status",
                        provider=job.provider or provider.provider,
                        provider_job_id=job.provider_job_id,
                        request_id=exc.request_id,
                        duration_ms=exc.duration_ms,
                        outcome="failure",
                        error_code=exc.code,
                    )
                )
                if exc.code == "ASR_AUTH_FAILED":
                    await session.commit()
                    raise AppError(
                        code=exc.code,
                        message=exc.safe_message,
                        status_code=502,
                        retryable=False,
                    ) from exc
                keep_provider_job = exc.retryable or exc.provider_status != "http_404"
            else:
                session.add(
                    AsrCallLog(
                        vault_id=job.vault_id,
                        job_id=job.id,
                        operation="status",
                        provider=job.provider or provider.provider,
                        provider_job_id=job.provider_job_id,
                        request_id=provider_status.request_id,
                        duration_ms=provider_status.duration_ms,
                        outcome="success",
                        error_code=None,
                    )
                )
                job.provider_status = provider_status.provider_status
                job.provider_request_id = (
                    provider_status.request_id or job.provider_request_id
                )
                keep_provider_job = provider_status.state != ProviderJobState.FAILED

        self.state_machine.manual_retry(
            job,
            keep_provider_job=keep_provider_job,
        )
        retry_request = JobRetryRequest(
            vault_id=context.vault_id,
            job_id=job.id,
            idempotency_key=idempotency_key,
            request_fingerprint=fingerprint,
            reason=reason,
        )
        session.add(retry_request)
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="transcription_job.manual_retry",
            resource_type="processing_task",
            resource_id=job.id,
            action="retry",
            authorization_decision_id=job.authorization_decision_id,
            metadata={
                "provider_job_reused": keep_provider_job,
                "retry_request_id": str(retry_request.id),
            },
        )
        await session.commit()
        await session.refresh(job)
        return job, False

    async def _replay_retry(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        job_id: UUID,
        fingerprint: str,
        existing: JobRetryRequest,
    ) -> tuple[ProcessingTask, bool]:
        if existing.job_id != job_id or existing.request_fingerprint != fingerprint:
            raise ConflictError(
                code="IDEMPOTENCY_CONFLICT",
                message="同一 Idempotency-Key 对应了不同的人工重试请求",
            )
        job = await self.get_job(
            session,
            context=context,
            job_id=job_id,
        )
        return job, True
