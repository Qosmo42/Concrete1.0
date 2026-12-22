from __future__ import annotations

import asyncio
import hashlib
import logging
import wave
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from time import monotonic
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.asr.base import AsrProvider, AsrProviderError, AsrResult, ProviderJobState
from app.core.config import Settings
from app.core.errors import AppError
from app.db.database import Database
from app.models.audio import AudioFile
from app.models.enums import TaskStatus
from app.models.processing import ProcessingTask
from app.models.transcription import AsrCallLog
from app.services.signed_audio import create_signed_audio_url
from app.services.transcription import TranscriptionService
from app.services.transcription_state import TranscriptionStateMachine

logger = logging.getLogger(__name__)
_HASH_CHUNK_SIZE = 1024 * 1024
_SAFE_PRE_SUBMISSION_STATUSES = frozenset(
    {"preparing_source", "source_upload_failed"}
)


@dataclass(frozen=True, slots=True)
class ValidatedAudio:
    audio_id: UUID
    path: Path


def _validate_audio_file(
    path: Path,
    *,
    expected_size: int,
    expected_sha256: str,
    maximum_size: int,
) -> None:
    if not path.is_file():
        raise AppError(
            code="AUDIO_NOT_FOUND",
            message="任务关联音频文件不存在",
            status_code=404,
        )
    if path.suffix.lower() != ".wav":
        raise AppError(
            code="ASR_PERMANENT_FAILURE",
            message="音频格式不受支持",
            status_code=422,
        )
    actual_size = path.stat().st_size
    if actual_size <= 0 or actual_size != expected_size:
        raise AppError(
            code="AUDIO_HASH_MISMATCH",
            message="音频文件大小或完整性校验失败",
            status_code=422,
        )
    if actual_size > maximum_size:
        raise AppError(
            code="ASR_PERMANENT_FAILURE",
            message="音频超出供应商允许的大小",
            status_code=422,
        )
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(_HASH_CHUNK_SIZE):
            digest.update(chunk)
    if digest.hexdigest() != expected_sha256:
        raise AppError(
            code="AUDIO_HASH_MISMATCH",
            message="音频文件哈希校验失败",
            status_code=422,
        )
    try:
        with wave.open(str(path), "rb") as audio:
            valid = (
                audio.getnchannels() > 0
                and audio.getframerate() > 0
                and audio.getsampwidth() > 0
                and audio.getnframes() > 0
            )
    except (EOFError, wave.Error) as exc:
        raise AppError(
            code="ASR_PERMANENT_FAILURE",
            message="音频格式不受支持或文件已损坏",
            status_code=422,
        ) from exc
    if not valid:
        raise AppError(
            code="ASR_PERMANENT_FAILURE",
            message="音频格式不受支持或文件已损坏",
            status_code=422,
        )


class TranscriptionWorker:
    def __init__(
        self,
        *,
        database: Database,
        provider: AsrProvider,
        settings: Settings,
        state_machine: TranscriptionStateMachine | None = None,
        service: TranscriptionService | None = None,
    ) -> None:
        self.database = database
        self.provider = provider
        self.settings = settings
        self.worker_id = settings.worker_id
        self.lease_seconds = settings.worker_lease_seconds
        self.state_machine = state_machine or TranscriptionStateMachine()
        self.service = service or TranscriptionService(self.state_machine)

    async def run_once(self) -> bool:
        async with self.database.transaction() as session:
            task = await self.state_machine.claim_next(
                session,
                worker_id=self.worker_id,
                lease_seconds=self.lease_seconds,
            )
        if task is None:
            return False
        logger.info(
            "transcription job claimed job_id=%s meeting_id=%s request_id=%s "
            "trace_id=%s worker_id=%s",
            task.id,
            task.meeting_id,
            task.trace_id,
            task.trace_id,
            self.worker_id,
        )
        try:
            await self._process(task.id)
        except AsrProviderError as exc:
            logger.warning(
                "transcription provider failure job_id=%s meeting_id=%s "
                "request_id=%s trace_id=%s error_code=%s retryable=%s",
                task.id,
                task.meeting_id,
                task.trace_id,
                task.trace_id,
                exc.code,
                exc.retryable,
            )
            await self._handle_failure(
                task.id,
                code=exc.code,
                message=exc.safe_message,
                retryable=exc.retryable,
                provider_status=exc.provider_status,
            )
        except AppError as exc:
            logger.warning(
                "transcription application failure job_id=%s meeting_id=%s "
                "request_id=%s trace_id=%s error_code=%s retryable=%s",
                task.id,
                task.meeting_id,
                task.trace_id,
                task.trace_id,
                exc.code,
                exc.retryable,
            )
            await self._handle_failure(
                task.id,
                code=exc.code,
                message=exc.message,
                retryable=exc.retryable,
            )
        except Exception as exc:  # One corrupt job must never stop the worker loop.
            logger.error(
                "transcription job failed job_id=%s error_type=%s",
                task.id,
                type(exc).__name__,
            )
            await self._handle_failure(
                task.id,
                code="TRANSCRIPT_STORAGE_FAILED",
                message="转写任务执行时发生内部错误",
                retryable=True,
            )
        else:
            logger.info(
                "transcription job processing cycle completed job_id=%s "
                "meeting_id=%s request_id=%s trace_id=%s",
                task.id,
                task.meeting_id,
                task.trace_id,
                task.trace_id,
            )
        return True

    async def _process(self, task_id: UUID) -> None:
        audio = await self._load_and_validate_audio(task_id)
        task = await self._get_task(task_id)
        inline_result: AsrResult | None = None
        if task.provider_job_id is None:
            if (
                task.attempt_count > 0
                and not self.settings.asr_submission_idempotency_supported
                and task.provider_status not in _SAFE_PRE_SUBMISSION_STATUSES
            ):
                raise AsrProviderError(
                    code="ASR_SUBMISSION_OUTCOME_UNKNOWN",
                    safe_message=(
                        "上次 ASR 提交结果未知；为避免重复计费，"
                        "已停止自动重复上传"
                    ),
                    retryable=False,
                )
            async with self.database.transaction() as session:
                prepared = await self.state_machine.prepare_submit(
                    session,
                    task_id=task_id,
                    worker_id=self.worker_id,
                    provider=self.provider.provider,
                    lease_seconds=self.lease_seconds,
                )
                if prepared.status == TaskStatus.FAILED:
                    return
            source_url = (
                create_signed_audio_url(
                    self.settings,
                    audio_id=audio.audio_id,
                )
                if self.settings.asr_submit_mode == "url"
                else None
            )
            source_url = await self.provider.prepare_audio_source(
                str(audio.path),
                source_url=source_url,
            )
            async with self.database.transaction() as session:
                attached = await self._locked_task(session, task_id)
                self.state_machine.mark_submission_call_started(
                    attached,
                    worker_id=self.worker_id,
                    lease_seconds=self.lease_seconds,
                )
            try:
                submission = await self.provider.submit(
                    str(audio.path),
                    idempotency_key=f"transcription-job:{task_id}",
                    source_url=source_url,
                )
            except AsrProviderError as exc:
                await self._record_failed_call(
                    task_id,
                    operation="submit",
                    error=exc,
                )
                raise
            async with self.database.transaction() as session:
                attached = await self._locked_task(session, task_id)
                self.state_machine.record_submission(
                    attached,
                    worker_id=self.worker_id,
                    provider=submission.provider,
                    provider_job_id=submission.provider_job_id,
                    provider_status=submission.provider_status,
                    request_id=submission.request_id,
                    duration_ms=submission.duration_ms,
                )
                self._add_call_log(
                    session,
                    task=attached,
                    operation="submit",
                    outcome="success",
                    request_id=submission.request_id,
                    duration_ms=submission.duration_ms,
                )
            inline_result = submission.result
            provider_job_id = submission.provider_job_id
        else:
            provider_job_id = task.provider_job_id

        if inline_result is not None:
            await self._persist_result(task_id, inline_result)
            return
        await self._poll_until_complete(task_id, provider_job_id)

    async def _load_and_validate_audio(self, task_id: UUID) -> ValidatedAudio:
        async with self.database.session() as session:
            row = await session.execute(
                sa.select(ProcessingTask, AudioFile)
                .join(AudioFile, AudioFile.id == ProcessingTask.audio_id)
                .where(
                    ProcessingTask.id == task_id,
                    AudioFile.transcription_task_id == ProcessingTask.id,
                    AudioFile.meeting_id == ProcessingTask.meeting_id,
                    AudioFile.vault_id == ProcessingTask.vault_id,
                )
            )
            pair = row.one_or_none()
        if pair is None:
            raise AppError(
                code="AUDIO_NOT_FOUND",
                message="任务关联音频不存在或数据关联不一致",
                status_code=404,
            )
        task, audio = pair
        root = self.settings.audio_storage_root.resolve()
        path = (root / str(audio.meeting_id) / audio.stored_filename).resolve()
        if not path.is_relative_to(root):
            raise AppError(
                code="AUDIO_NOT_FOUND",
                message="任务关联音频地址无效",
                status_code=404,
            )
        await asyncio.to_thread(
            _validate_audio_file,
            path,
            expected_size=audio.size_bytes,
            expected_sha256=audio.sha256,
            maximum_size=self.settings.audio_max_upload_bytes,
        )
        if task.input_snapshot_hash != audio.sha256:
            raise AppError(
                code="AUDIO_HASH_MISMATCH",
                message="任务输入哈希与音频记录不一致",
                status_code=422,
            )
        return ValidatedAudio(audio_id=audio.id, path=path)

    async def _poll_until_complete(
        self,
        task_id: UUID,
        provider_job_id: str,
    ) -> None:
        task = await self._get_task(task_id)
        remaining_seconds = self.settings.asr_max_poll_seconds
        if task.submitted_at is not None:
            submitted_at = task.submitted_at
            if submitted_at.tzinfo is None:
                submitted_at = submitted_at.replace(tzinfo=UTC)
            elapsed = max(
                0.0,
                (datetime.now(UTC) - submitted_at).total_seconds(),
            )
            remaining_seconds -= elapsed
        if remaining_seconds <= 0:
            raise AsrProviderError(
                code="TRANSCRIPTION_TIMEOUT",
                safe_message="ASR 转写超过最大等待时间",
                retryable=False,
            )
        deadline = monotonic() + remaining_seconds
        while monotonic() < deadline:
            await self._renew(task_id)
            try:
                status_result = await self.provider.get_status(provider_job_id)
            except AsrProviderError as exc:
                await self._record_failed_call(
                    task_id,
                    operation="status",
                    error=exc,
                )
                if not exc.retryable:
                    raise
                await asyncio.sleep(self.settings.asr_poll_interval_seconds)
                continue
            async with self.database.transaction() as session:
                attached = await self._locked_task(session, task_id)
                self.state_machine.record_provider_status(
                    attached,
                    worker_id=self.worker_id,
                    provider_status=status_result.provider_status,
                    request_id=status_result.request_id,
                    duration_ms=status_result.duration_ms,
                )
                self.state_machine.renew(
                    attached,
                    worker_id=self.worker_id,
                    lease_seconds=self.lease_seconds,
                )
                self._add_call_log(
                    session,
                    task=attached,
                    operation="status",
                    outcome="success",
                    request_id=status_result.request_id,
                    duration_ms=status_result.duration_ms,
                )
            if status_result.state == ProviderJobState.FAILED:
                raise AsrProviderError(
                    code="ASR_PERMANENT_FAILURE",
                    safe_message="ASR 供应商任务执行失败",
                    retryable=False,
                    provider_status=status_result.provider_status,
                    request_id=status_result.request_id,
                )
            if status_result.state == ProviderJobState.SUCCEEDED:
                try:
                    result = await self.provider.get_result(provider_job_id)
                except AsrProviderError as exc:
                    await self._record_failed_call(
                        task_id,
                        operation="result",
                        error=exc,
                    )
                    if exc.retryable:
                        await asyncio.sleep(
                            self.settings.asr_poll_interval_seconds
                        )
                        continue
                    raise
                await self._record_success_call(
                    task_id,
                    operation="result",
                    request_id=result.request_id,
                    duration_ms=result.duration_ms,
                )
                await self._persist_result(task_id, result)
                return
            await asyncio.sleep(self.settings.asr_poll_interval_seconds)
        raise AsrProviderError(
            code="TRANSCRIPTION_TIMEOUT",
            safe_message="ASR 转写超过最大等待时间",
            retryable=False,
        )

    async def _persist_result(self, task_id: UUID, result: AsrResult) -> None:
        async with self.database.transaction() as session:
            task = await self._locked_task(session, task_id)
            self.state_machine.record_provider_status(
                task,
                worker_id=self.worker_id,
                provider_status=result.provider_status,
                request_id=result.request_id,
                duration_ms=result.duration_ms,
            )
            await self.service.persist_result_and_succeed(
                session,
                task=task,
                worker_id=self.worker_id,
                result=result,
            )

    async def _renew(self, task_id: UUID) -> None:
        async with self.database.transaction() as session:
            task = await self._locked_task(session, task_id)
            self.state_machine.renew(
                task,
                worker_id=self.worker_id,
                lease_seconds=self.lease_seconds,
            )

    async def _handle_failure(
        self,
        task_id: UUID,
        *,
        code: str,
        message: str,
        retryable: bool,
        provider_status: str | None = None,
    ) -> None:
        async with self.database.transaction() as session:
            task = await session.scalar(
                sa.select(ProcessingTask)
                .where(ProcessingTask.id == task_id)
                .with_for_update()
            )
            if (
                task is None
                or task.status not in {TaskStatus.SUBMITTING, TaskStatus.RUNNING}
                or task.lease_owner != self.worker_id
            ):
                return
            if retryable:
                self.state_machine.schedule_retry(
                    task,
                    worker_id=self.worker_id,
                    error_code=code,
                    error_message=message,
                    provider_status=provider_status,
                )
            else:
                self.state_machine.fail(
                    task,
                    worker_id=self.worker_id,
                    error_code=code,
                    error_message=message,
                    provider_status=provider_status,
                )

    async def _record_failed_call(
        self,
        task_id: UUID,
        *,
        operation: str,
        error: AsrProviderError,
    ) -> None:
        try:
            async with self.database.transaction() as session:
                task = await self._locked_task(session, task_id)
                self._add_call_log(
                    session,
                    task=task,
                    operation=operation,
                    outcome="failure",
                    request_id=error.request_id,
                    duration_ms=error.duration_ms,
                    error_code=error.code,
                )
        except Exception as exc:
            logger.error(
                "failed to persist ASR call log job_id=%s operation=%s error_type=%s",
                task_id,
                operation,
                type(exc).__name__,
            )

    async def _record_success_call(
        self,
        task_id: UUID,
        *,
        operation: str,
        request_id: str | None,
        duration_ms: int | None,
    ) -> None:
        async with self.database.transaction() as session:
            task = await self._locked_task(session, task_id)
            self._add_call_log(
                session,
                task=task,
                operation=operation,
                outcome="success",
                request_id=request_id,
                duration_ms=duration_ms,
            )

    def _add_call_log(
        self,
        session: AsyncSession,
        *,
        task: ProcessingTask,
        operation: str,
        outcome: str,
        request_id: str | None,
        duration_ms: int | None,
        error_code: str | None = None,
    ) -> None:
        session.add(
            AsrCallLog(
                vault_id=task.vault_id,
                job_id=task.id,
                operation=operation,
                provider=task.provider or self.provider.provider,
                provider_job_id=task.provider_job_id,
                request_id=request_id,
                duration_ms=duration_ms,
                outcome=outcome,
                error_code=error_code,
            )
        )

    async def _get_task(self, task_id: UUID) -> ProcessingTask:
        async with self.database.session() as session:
            task = await session.get(ProcessingTask, task_id)
            if task is None:
                raise AppError(
                    code="JOB_NOT_FOUND",
                    message="转写任务不存在",
                    status_code=404,
                )
            return task

    @staticmethod
    async def _locked_task(
        session: AsyncSession,
        task_id: UUID,
    ) -> ProcessingTask:
        task = await session.scalar(
            sa.select(ProcessingTask)
            .where(ProcessingTask.id == task_id)
            .with_for_update()
        )
        if task is None:
            raise AppError(
                code="JOB_NOT_FOUND",
                message="转写任务不存在",
                status_code=404,
            )
        return task

    async def run_forever(self) -> None:
        while True:
            processed = await self.run_once()
            if not processed:
                await asyncio.sleep(self.settings.worker_poll_interval_seconds)
