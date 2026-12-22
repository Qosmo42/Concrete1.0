from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ConflictError
from app.core.security import safe_error_message
from app.models.enums import TaskStatus, TaskType
from app.models.processing import ProcessingTask

_ACTIVE_STATES = frozenset({TaskStatus.SUBMITTING, TaskStatus.RUNNING})
_TERMINAL_STATES = frozenset(
    {TaskStatus.SUCCEEDED, TaskStatus.FAILED, TaskStatus.CANCELLED}
)
_ALLOWED_TRANSITIONS = {
    TaskStatus.QUEUED: {TaskStatus.SUBMITTING, TaskStatus.RUNNING},
    TaskStatus.SUBMITTING: {
        TaskStatus.RUNNING,
        TaskStatus.RETRYING,
        TaskStatus.FAILED,
    },
    TaskStatus.RUNNING: {
        TaskStatus.RETRYING,
        TaskStatus.SUCCEEDED,
        TaskStatus.FAILED,
    },
    TaskStatus.RETRYING: {
        TaskStatus.SUBMITTING,
        TaskStatus.RUNNING,
        TaskStatus.FAILED,
    },
    TaskStatus.FAILED: {TaskStatus.QUEUED},
    TaskStatus.SUCCEEDED: set(),
    TaskStatus.CANCELLED: set(),
}
_RETRY_DELAYS_SECONDS = (10, 30)


def _now(value: datetime | None = None) -> datetime:
    return value or datetime.now(UTC)


class TranscriptionStateMachine:
    """The only write surface for transcription job status changes."""

    @staticmethod
    def _ensure_transcription(task: ProcessingTask) -> None:
        if task.task_type != TaskType.TRANSCRIBE:
            raise AppError(
                code="JOB_TYPE_INVALID",
                message="该任务不是语音转写任务",
                status_code=422,
            )

    @staticmethod
    def _transition(
        task: ProcessingTask,
        target: TaskStatus,
        *,
        now: datetime,
    ) -> None:
        if target == task.status:
            return
        if target not in _ALLOWED_TRANSITIONS[task.status]:
            raise ConflictError(
                code="JOB_STATE_CONFLICT",
                message="当前任务状态不允许执行该操作",
                details={
                    "current": task.status.value,
                    "target": target.value,
                },
            )
        task.status = target
        if target in _ACTIVE_STATES:
            task.started_at = task.started_at or now
            task.finished_at = None
        if target in _TERMINAL_STATES:
            task.finished_at = now

    @staticmethod
    def _ensure_lease(task: ProcessingTask, worker_id: str) -> None:
        if task.lease_owner != worker_id or task.status not in _ACTIVE_STATES:
            raise ConflictError(
                code="JOB_STATE_CONFLICT",
                message="任务未由当前 Worker 持有",
            )

    async def claim_next(
        self,
        session: AsyncSession,
        *,
        worker_id: str,
        lease_seconds: int,
        now: datetime | None = None,
    ) -> ProcessingTask | None:
        if lease_seconds <= 0:
            raise ValueError("lease_seconds must be positive")
        current = _now(now)
        ready_queued = sa.and_(
            ProcessingTask.status == TaskStatus.QUEUED,
            ProcessingTask.available_at <= current,
        )
        ready_retry = sa.and_(
            ProcessingTask.status == TaskStatus.RETRYING,
            ProcessingTask.next_retry_at.is_not(None),
            ProcessingTask.next_retry_at <= current,
        )
        abandoned_active = sa.and_(
            ProcessingTask.status.in_(
                [TaskStatus.SUBMITTING, TaskStatus.RUNNING]
            ),
            ProcessingTask.lease_expires_at.is_not(None),
            ProcessingTask.lease_expires_at <= current,
        )
        task = await session.scalar(
            sa.select(ProcessingTask)
            .where(
                ProcessingTask.task_type == TaskType.TRANSCRIBE,
                sa.or_(ready_queued, ready_retry, abandoned_active),
            )
            .order_by(
                ProcessingTask.priority.desc(),
                sa.func.coalesce(
                    ProcessingTask.next_retry_at,
                    ProcessingTask.available_at,
                ).asc(),
                ProcessingTask.created_at.asc(),
            )
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        if task is None:
            return None
        self._ensure_transcription(task)
        previous_status = task.status
        task.lease_owner = worker_id
        task.lease_expires_at = current + timedelta(seconds=lease_seconds)
        task.heartbeat_at = current
        target = (
            TaskStatus.RUNNING
            if task.provider_job_id is not None
            else TaskStatus.SUBMITTING
        )
        if task.status in {TaskStatus.QUEUED, TaskStatus.RETRYING}:
            self._transition(task, target, now=current)
        elif task.status == TaskStatus.SUBMITTING and task.provider_job_id is not None:
            self._transition(task, TaskStatus.RUNNING, now=current)
        task.next_retry_at = None
        if (
            previous_status == TaskStatus.RETRYING
            and task.provider_job_id is not None
        ):
            task.attempt_count += 1
        task.error_code = None
        task.error_message = None
        await session.flush()
        return task

    async def prepare_submit(
        self,
        session: AsyncSession,
        *,
        task_id: UUID,
        worker_id: str,
        provider: str,
        lease_seconds: int,
        now: datetime | None = None,
    ) -> ProcessingTask:
        task = await self._locked(session, task_id)
        self._ensure_lease(task, worker_id)
        if task.status != TaskStatus.SUBMITTING or task.provider_job_id is not None:
            raise ConflictError(
                code="JOB_STATE_CONFLICT",
                message="任务当前不允许再次提交音频",
            )
        if task.attempt_count >= task.max_attempts:
            self.fail(
                task,
                worker_id=worker_id,
                error_code="ASR_RETRY_EXHAUSTED",
                error_message="ASR 提交重试次数已用尽",
                now=now,
            )
            await session.flush()
            return task
        current = _now(now)
        task.attempt_count += 1
        task.provider = provider
        task.provider_status = "preparing_source"
        task.heartbeat_at = current
        task.lease_expires_at = current + timedelta(seconds=lease_seconds)
        task.error_code = None
        task.error_message = None
        await session.flush()
        return task

    def mark_submission_call_started(
        self,
        task: ProcessingTask,
        *,
        worker_id: str,
        lease_seconds: int,
        now: datetime | None = None,
    ) -> None:
        self._ensure_transcription(task)
        self._ensure_lease(task, worker_id)
        if task.status != TaskStatus.SUBMITTING or task.provider_job_id is not None:
            raise ConflictError(
                code="JOB_STATE_CONFLICT",
                message="任务当前不允许提交到 ASR 供应商",
            )
        current = _now(now)
        task.provider_status = "submitting"
        task.heartbeat_at = current
        task.lease_expires_at = current + timedelta(seconds=lease_seconds)

    def record_submission(
        self,
        task: ProcessingTask,
        *,
        worker_id: str,
        provider: str,
        provider_job_id: str,
        provider_status: str,
        request_id: str | None,
        duration_ms: int | None,
        now: datetime | None = None,
    ) -> None:
        self._ensure_transcription(task)
        self._ensure_lease(task, worker_id)
        if task.status != TaskStatus.SUBMITTING:
            raise ConflictError(
                code="JOB_STATE_CONFLICT",
                message="任务不在 ASR 提交状态",
            )
        current = _now(now)
        task.provider = provider
        task.provider_job_id = provider_job_id
        task.provider_status = safe_error_message(provider_status, maximum_length=128)
        task.provider_request_id = (
            safe_error_message(request_id, maximum_length=255)
            if request_id
            else None
        )
        task.provider_duration_ms = duration_ms
        task.submitted_at = current
        self._transition(task, TaskStatus.RUNNING, now=current)

    def record_provider_status(
        self,
        task: ProcessingTask,
        *,
        worker_id: str,
        provider_status: str,
        request_id: str | None,
        duration_ms: int | None,
    ) -> None:
        self._ensure_transcription(task)
        self._ensure_lease(task, worker_id)
        task.provider_status = safe_error_message(provider_status, maximum_length=128)
        if request_id:
            task.provider_request_id = safe_error_message(
                request_id,
                maximum_length=255,
            )
        if duration_ms is not None:
            task.provider_duration_ms = duration_ms

    def renew(
        self,
        task: ProcessingTask,
        *,
        worker_id: str,
        lease_seconds: int,
        now: datetime | None = None,
    ) -> None:
        self._ensure_transcription(task)
        self._ensure_lease(task, worker_id)
        current = _now(now)
        task.heartbeat_at = current
        task.lease_expires_at = current + timedelta(seconds=lease_seconds)

    def schedule_retry(
        self,
        task: ProcessingTask,
        *,
        worker_id: str,
        error_code: str,
        error_message: str,
        provider_status: str | None = None,
        now: datetime | None = None,
    ) -> TaskStatus:
        self._ensure_transcription(task)
        self._ensure_lease(task, worker_id)
        current = _now(now)
        task.error_code = error_code
        task.error_message = safe_error_message(error_message)
        if provider_status:
            task.provider_status = safe_error_message(
                provider_status,
                maximum_length=128,
            )
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        if task.attempt_count >= task.max_attempts:
            self._transition(task, TaskStatus.FAILED, now=current)
            task.next_retry_at = None
            return task.status
        failure_number = max(1, task.attempt_count)
        delay_index = min(failure_number - 1, len(_RETRY_DELAYS_SECONDS) - 1)
        delay = _RETRY_DELAYS_SECONDS[delay_index]
        self._transition(task, TaskStatus.RETRYING, now=current)
        task.next_retry_at = current + timedelta(seconds=delay)
        task.available_at = task.next_retry_at
        return task.status

    def fail(
        self,
        task: ProcessingTask,
        *,
        worker_id: str | None,
        error_code: str,
        error_message: str,
        provider_status: str | None = None,
        now: datetime | None = None,
    ) -> None:
        self._ensure_transcription(task)
        if worker_id is not None:
            self._ensure_lease(task, worker_id)
        if task.status not in {
            TaskStatus.SUBMITTING,
            TaskStatus.RUNNING,
            TaskStatus.RETRYING,
        }:
            raise ConflictError(
                code="JOB_STATE_CONFLICT",
                message="当前任务状态不能标记为失败",
            )
        current = _now(now)
        task.error_code = error_code
        task.error_message = safe_error_message(error_message)
        if provider_status:
            task.provider_status = safe_error_message(
                provider_status,
                maximum_length=128,
            )
        task.next_retry_at = None
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        self._transition(task, TaskStatus.FAILED, now=current)

    def succeed(
        self,
        task: ProcessingTask,
        *,
        worker_id: str,
        transcript_saved: bool,
        now: datetime | None = None,
    ) -> None:
        self._ensure_transcription(task)
        self._ensure_lease(task, worker_id)
        if task.status != TaskStatus.RUNNING:
            raise ConflictError(
                code="JOB_STATE_CONFLICT",
                message="只有运行中的任务可以成功完成",
            )
        if not transcript_saved:
            raise AppError(
                code="TRANSCRIPT_STORAGE_FAILED",
                message="逐字稿尚未完整保存",
                status_code=500,
                retryable=True,
            )
        current = _now(now)
        task.progress = 100
        task.error_code = None
        task.error_message = None
        task.next_retry_at = None
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        self._transition(task, TaskStatus.SUCCEEDED, now=current)

    def manual_retry(
        self,
        task: ProcessingTask,
        *,
        keep_provider_job: bool,
        now: datetime | None = None,
    ) -> None:
        self._ensure_transcription(task)
        if task.status != TaskStatus.FAILED:
            raise ConflictError(
                code="JOB_RETRY_NOT_ALLOWED",
                message="仅最终失败的转写任务可以人工重试",
                details={"current": task.status.value},
            )
        current = _now(now)
        self._transition(task, TaskStatus.QUEUED, now=current)
        task.attempt_count = 0
        task.available_at = current
        task.next_retry_at = None
        task.finished_at = None
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        task.error_code = None
        task.error_message = None
        task.error_details = {}
        if not keep_provider_job:
            task.provider_job_id = None
            task.provider_status = None
            task.provider_request_id = None
            task.provider_duration_ms = None
            task.submitted_at = None

    async def _locked(
        self,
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
        self._ensure_transcription(task)
        return task
