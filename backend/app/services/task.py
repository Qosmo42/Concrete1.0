from __future__ import annotations

import re
from datetime import UTC, datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import noload, selectinload

from app.core.cursor import decode_timestamp_cursor, encode_timestamp_cursor
from app.core.errors import AppError, ConflictError, NotFoundError
from app.db.task_queue import claim_next_task
from app.models.enums import IngestStatus, TaskStatus, TaskType, UploadStatus
from app.models.meeting import Meeting
from app.models.processing import ProcessingTask
from app.models.upload import UploadSession
from app.schemas.processing import (
    ProcessingTaskCreate,
    ProcessingTaskListItem,
    ProcessingTaskListRead,
    TaskFailureRequest,
)
from app.services.access import AccessContext, sql_scope_predicates
from app.services.audit import add_audit_event
from app.services.utils import contains_plaintext_field

_ALLOWED_TASK_METADATA_KEYS = {
    "client_request_ref",
    "encrypted_options_ref",
    "input_kind",
    "language",
    "options_sha256",
    "source_count",
}
_SAFE_ERROR_CODE = re.compile(r"^[A-Z][A-Z0-9_]{0,127}$")


class ProcessingTaskService:
    @staticmethod
    def safe_error_code(task: ProcessingTask) -> str | None:
        if task.status != TaskStatus.FAILED:
            return None
        if task.error_code and _SAFE_ERROR_CODE.fullmatch(task.error_code):
            return task.error_code
        return "TASK_FAILED"

    @classmethod
    def safe_error_summary(cls, task: ProcessingTask) -> str | None:
        error_code = cls.safe_error_code(task)
        return f"Task failed ({error_code})." if error_code else None

    async def get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        task_id: UUID,
        for_update: bool = False,
    ) -> ProcessingTask:
        statement = (
            sa.select(ProcessingTask)
            .options(selectinload(ProcessingTask.results))
            .where(
                ProcessingTask.id == task_id,
                ProcessingTask.vault_id == context.vault_id,
            )
        )
        if for_update:
            statement = statement.with_for_update()
        task = await session.scalar(statement)
        if task is None:
            raise NotFoundError("处理任务", task_id)
        return task

    async def list(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        meeting_id: UUID | None = None,
        project_id: UUID | None = None,
        task_type: TaskType | None = None,
        status: TaskStatus | None = None,
        cursor: str | None = None,
        limit: int = 50,
    ) -> ProcessingTaskListRead:
        predicates = [
            ProcessingTask.vault_id == context.vault_id,
            *sql_scope_predicates(
                context,
                Meeting,
                requested_project_id=project_id,
            ),
        ]
        if meeting_id is not None:
            predicates.append(ProcessingTask.meeting_id == meeting_id)
        if task_type is not None:
            predicates.append(ProcessingTask.task_type == task_type)
        if status is not None:
            predicates.append(ProcessingTask.status == status)
        if cursor is not None:
            cursor_created_at, cursor_id = decode_timestamp_cursor(
                cursor,
                kind="processing_task",
            )
            predicates.append(
                sa.or_(
                    ProcessingTask.created_at < cursor_created_at,
                    sa.and_(
                        ProcessingTask.created_at == cursor_created_at,
                        ProcessingTask.id < cursor_id,
                    ),
                )
            )
        rows = list(
            (
                await session.execute(
                    sa.select(ProcessingTask, Meeting.project_id)
                    .join(Meeting, Meeting.id == ProcessingTask.meeting_id)
                    .options(noload(ProcessingTask.results))
                    .where(*predicates)
                    .order_by(
                        ProcessingTask.created_at.desc(),
                        ProcessingTask.id.desc(),
                    )
                    .limit(limit + 1)
                )
            ).all()
        )
        page_rows = rows[:limit]
        items = [
            ProcessingTaskListItem(
                id=task.id,
                task_type=task.task_type,
                status=task.status,
                progress=task.progress,
                meeting_id=task.meeting_id,
                project_id=row_project_id,
                created_at=task.created_at,
                started_at=task.started_at,
                finished_at=task.finished_at,
                attempt_count=task.attempt_count,
                max_attempts=task.max_attempts,
                error_code=self.safe_error_code(task),
                error_summary=self.safe_error_summary(task),
                can_retry=(
                    task.status == TaskStatus.FAILED
                    and task.attempt < task.max_attempts
                    and task.task_type != TaskType.TRANSCRIBE
                ),
                can_cancel=task.status == TaskStatus.QUEUED,
            )
            for task, row_project_id in page_rows
        ]
        next_cursor = None
        if len(rows) > limit and page_rows:
            last_task = page_rows[-1][0]
            next_cursor = encode_timestamp_cursor(
                kind="processing_task",
                timestamp=last_task.created_at,
                item_id=last_task.id,
            )
        return ProcessingTaskListRead(items=items, next_cursor=next_cursor)

    async def create(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        payload: ProcessingTaskCreate,
        idempotency_key: str,
    ) -> ProcessingTask:
        if contains_plaintext_field(payload.metadata):
            raise AppError(
                code="PLAINTEXT_METADATA_FORBIDDEN",
                message="任务元数据只能保存引用和非敏感控制字段",
                status_code=422,
            )
        unsupported_keys = sorted(
            set(payload.metadata) - _ALLOWED_TASK_METADATA_KEYS
        )
        if unsupported_keys:
            raise AppError(
                code="TASK_METADATA_FIELD_FORBIDDEN",
                message="任务元数据包含未允许字段",
                status_code=422,
                details={"fields": unsupported_keys},
            )
        requested_metadata = dict(payload.metadata)
        if payload.operations:
            requested_metadata["operations"] = [
                item.value for item in payload.operations
            ]
        existing = await session.scalar(
            sa.select(ProcessingTask).where(
                ProcessingTask.vault_id == context.vault_id,
                ProcessingTask.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            comparable = (
                existing.task_type == payload.task_type
                and existing.meeting_id == payload.meeting_id
                and existing.input_upload_id == payload.input_upload_id
                and existing.input_artifact_ref == payload.input_artifact_ref
                and existing.authorization_decision_id
                == payload.authorization_decision_id
                and existing.provider_policy == payload.provider_policy
                and existing.priority == payload.priority
                and existing.max_attempts == payload.max_attempts
                and existing.task_metadata == requested_metadata
                and (
                    payload.input_snapshot_hash is None
                    or existing.input_snapshot_hash == payload.input_snapshot_hash
                )
            )
            if comparable:
                return existing
            raise ConflictError(
                code="IDEMPOTENCY_CONFLICT",
                message="该幂等键已用于不同的处理任务",
            )

        meeting: Meeting | None = None
        if payload.meeting_id is not None:
            meeting = await session.scalar(
                sa.select(Meeting)
                .where(
                    Meeting.id == payload.meeting_id,
                    Meeting.vault_id == context.vault_id,
                )
                .with_for_update()
            )
            if meeting is None:
                raise NotFoundError("会议", payload.meeting_id)

        snapshot_hash = payload.input_snapshot_hash
        if payload.input_upload_id is not None:
            upload = await session.scalar(
                sa.select(UploadSession)
                .where(
                    UploadSession.id == payload.input_upload_id,
                    UploadSession.vault_id == context.vault_id,
                )
                .with_for_update()
            )
            if upload is None:
                raise NotFoundError("上传会话", payload.input_upload_id)
            if upload.status != UploadStatus.FROZEN or upload.manifest_sha256 is None:
                raise ConflictError(
                    code="UPLOAD_NOT_FROZEN",
                    message="只有已冻结的上传快照可以创建处理任务",
                )
            if payload.meeting_id is not None and upload.meeting_id != payload.meeting_id:
                raise ConflictError(
                    code="TASK_INPUT_MISMATCH",
                    message="上传快照与会议不匹配",
                )
            if payload.meeting_id is None:
                meeting = await session.scalar(
                    sa.select(Meeting)
                    .where(
                        Meeting.id == upload.meeting_id,
                        Meeting.vault_id == context.vault_id,
                    )
                    .with_for_update()
                )
            if snapshot_hash is not None and snapshot_hash != upload.manifest_sha256:
                raise ConflictError(
                    code="TASK_INPUT_MISMATCH",
                    message="任务输入哈希与冻结清单不一致",
                )
            snapshot_hash = upload.manifest_sha256
        if snapshot_hash is None:
            raise AppError(
                code="VALIDATION_ERROR",
                message="无法确定任务输入快照哈希",
                status_code=422,
            )

        task = ProcessingTask(
            vault_id=context.vault_id,
            task_type=payload.task_type,
            meeting_id=meeting.id if meeting else payload.meeting_id,
            input_upload_id=payload.input_upload_id,
            input_artifact_ref=payload.input_artifact_ref,
            input_snapshot_hash=snapshot_hash,
            authorization_decision_id=payload.authorization_decision_id,
            requested_by=context.actor_id,
            idempotency_key=idempotency_key,
            provider_policy=payload.provider_policy,
            task_metadata=requested_metadata,
            priority=payload.priority,
            max_attempts=payload.max_attempts,
            trace_id=context.request_id,
        )
        session.add(task)
        if meeting is not None and meeting.ingest_status == IngestStatus.CAPTURED:
            meeting.ingest_status = IngestStatus.QUEUED
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="processing_task.queued",
            resource_type="processing_task",
            resource_id=task.id,
            action="queue",
            authorization_decision_id=payload.authorization_decision_id,
            metadata={
                "task_type": task.task_type.value,
                "input_snapshot_hash": snapshot_hash,
            },
        )
        await session.commit()
        await session.refresh(task)
        return task

    async def cancel(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        task_id: UUID,
    ) -> ProcessingTask:
        task = await self.get(
            session,
            context=context,
            task_id=task_id,
            for_update=True,
        )
        if task.status in {
            TaskStatus.CANCELLED,
            TaskStatus.SUCCEEDED,
            TaskStatus.FAILED,
        }:
            return task
        if task.status == TaskStatus.QUEUED:
            task.status = TaskStatus.CANCELLED
            task.finished_at = datetime.now(UTC)
        else:
            raise ConflictError(
                code="INVALID_STATE_TRANSITION",
                message="只有排队中的任务可以取消",
                details={"current": task.status.value},
            )
        add_audit_event(
            session,
            context=context,
            event_type="processing_task.cancel_requested",
            resource_type="processing_task",
            resource_id=task.id,
            action="cancel",
            authorization_decision_id=task.authorization_decision_id,
        )
        await session.commit()
        await session.refresh(task)
        return task

    async def retry(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        task_id: UUID,
    ) -> ProcessingTask:
        task = await self.get(
            session,
            context=context,
            task_id=task_id,
            for_update=True,
        )
        if task.task_type == TaskType.TRANSCRIBE:
            raise ConflictError(
                code="JOB_RETRY_REQUIRES_IDEMPOTENCY_KEY",
                message="转写任务必须通过 /jobs/{job_id}/retry 人工重试",
            )
        if task.status == TaskStatus.QUEUED:
            # Replaying retry after the first request has already re-queued the
            # task must not create another transition or audit event.
            return task
        if task.status != TaskStatus.FAILED:
            raise ConflictError(
                code="INVALID_STATE_TRANSITION",
                message="只有失败任务可以重试",
                details={"current": task.status.value},
            )
        if task.attempt >= task.max_attempts:
            raise ConflictError(
                code="RETRY_BUDGET_EXHAUSTED",
                message="任务重试次数已用尽",
            )
        task.status = TaskStatus.QUEUED
        task.available_at = datetime.now(UTC)
        task.finished_at = None
        task.lease_owner = None
        task.lease_expires_at = None
        task.error_code = None
        task.error_message = None
        task.error_details = {}
        add_audit_event(
            session,
            context=context,
            event_type="processing_task.retried",
            resource_type="processing_task",
            resource_id=task.id,
            action="retry",
            authorization_decision_id=task.authorization_decision_id,
        )
        await session.commit()
        await session.refresh(task)
        return task

    async def claim(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        worker_id: str,
        lease_seconds: int,
    ) -> ProcessingTask | None:
        task = await claim_next_task(
            session,
            worker_id=worker_id,
            lease_seconds=lease_seconds,
            vault_id=context.vault_id,
        )
        if task is None:
            return None
        add_audit_event(
            session,
            context=context,
            event_type="processing_task.claimed",
            resource_type="processing_task",
            resource_id=task.id,
            action="claim",
            authorization_decision_id=task.authorization_decision_id,
            metadata={"worker_id": worker_id, "attempt": task.attempt},
        )
        await session.commit()
        await session.refresh(task)
        return task

    async def fail(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        task_id: UUID,
        worker_id: str,
        payload: TaskFailureRequest,
    ) -> ProcessingTask:
        task = await self.get(
            session,
            context=context,
            task_id=task_id,
            for_update=True,
        )
        if task.task_type == TaskType.TRANSCRIBE:
            raise ConflictError(
                code="JOB_STATE_CONFLICT",
                message="转写任务状态只能通过专用状态机变更",
            )
        if task.status != TaskStatus.RUNNING or task.lease_owner != worker_id:
            raise ConflictError(
                code="TASK_LEASE_CONFLICT",
                message="任务未由当前 Worker 持有",
            )
        now = datetime.now(UTC)
        task.error_code = payload.error_code
        task.error_message = payload.message
        task.error_details = {
            "failed_step": payload.failed_step,
            "retryable": payload.retryable,
            "partial_side_effects": payload.partial_side_effects,
            "recovery_hint": payload.recovery_hint,
        }
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        if payload.retryable and task.attempt < task.max_attempts:
            task.status = TaskStatus.QUEUED
            task.available_at = now
        else:
            task.status = TaskStatus.FAILED
            task.finished_at = now
        add_audit_event(
            session,
            context=context,
            event_type="processing_task.failed",
            resource_type="processing_task",
            resource_id=task.id,
            action="fail",
            outcome="failure",
            authorization_decision_id=task.authorization_decision_id,
            metadata={
                "error_code": payload.error_code,
                "retryable": payload.retryable,
            },
        )
        await session.commit()
        await session.refresh(task)
        return task
