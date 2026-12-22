from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import utc_now
from app.models.enums import TaskStatus, TaskType
from app.models.processing import ProcessingTask


class TaskLeaseConflict(RuntimeError):
    pass


def _as_utc(value: datetime) -> datetime:
    # SQLite discards timezone offsets even for DateTime(timezone=True).
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


async def claim_next_task(
    session: AsyncSession,
    *,
    worker_id: str,
    lease_seconds: int = 60,
    vault_id: UUID | None = None,
    task_types: set[TaskType] | None = None,
    analysis_tasks_only: bool = False,
) -> ProcessingTask | None:
    """Claim one queued task using ``FOR UPDATE SKIP LOCKED``.

    The caller must execute this function inside a transaction. PostgreSQL
    provides the intended concurrent-worker semantics; SQLite ignores row
    locking and is supported only for lightweight tests.
    """

    if lease_seconds <= 0:
        raise ValueError("lease_seconds must be positive")

    now = utc_now()
    predicates: list[sa.ColumnElement[bool]] = [
        ProcessingTask.status == TaskStatus.QUEUED,
        ProcessingTask.task_type != TaskType.TRANSCRIBE,
        ProcessingTask.available_at <= now,
        ProcessingTask.attempt < ProcessingTask.max_attempts,
    ]
    if vault_id is not None:
        predicates.append(ProcessingTask.vault_id == vault_id)
    if task_types:
        predicates.append(ProcessingTask.task_type.in_(task_types))
    if analysis_tasks_only:
        predicates.append(
            ProcessingTask.idempotency_key.like("meeting-analysis:%")
        )
    else:
        # Meeting analysis has its own cost-aware worker and must never be
        # consumed by the generic handler runner.
        predicates.append(
            ProcessingTask.idempotency_key.not_like("meeting-analysis:%")
        )

    statement = (
        sa.select(ProcessingTask)
        .where(*predicates)
        .order_by(
            ProcessingTask.priority.desc(),
            ProcessingTask.available_at.asc(),
            ProcessingTask.created_at.asc(),
        )
        .with_for_update(skip_locked=True)
        .limit(1)
    )
    task = await session.scalar(statement)
    if task is None:
        return None

    task.status = TaskStatus.RUNNING
    task.attempt += 1
    task.lease_owner = worker_id
    task.lease_expires_at = now + timedelta(seconds=lease_seconds)
    task.heartbeat_at = now
    task.started_at = task.started_at or now
    await session.flush()
    return task


async def renew_task_lease(
    session: AsyncSession,
    *,
    task_id: UUID,
    worker_id: str,
    lease_seconds: int = 60,
) -> ProcessingTask:
    if lease_seconds <= 0:
        raise ValueError("lease_seconds must be positive")

    task = await session.scalar(
        sa.select(ProcessingTask).where(ProcessingTask.id == task_id).with_for_update()
    )
    if task is None:
        raise LookupError(f"processing task {task_id} not found")
    if task.status != TaskStatus.RUNNING or task.lease_owner != worker_id:
        raise TaskLeaseConflict("task is not leased by this worker")

    now = utc_now()
    if task.lease_expires_at is not None and _as_utc(task.lease_expires_at) < now:
        raise TaskLeaseConflict("task lease has expired")

    task.heartbeat_at = now
    task.lease_expires_at = now + timedelta(seconds=lease_seconds)
    await session.flush()
    return task


async def requeue_expired_tasks(
    session: AsyncSession,
    *,
    limit: int = 100,
) -> list[ProcessingTask]:
    """Requeue expired leases, or fail tasks that exhausted their attempts."""

    if limit <= 0:
        raise ValueError("limit must be positive")

    now = utc_now()
    tasks = list(
        (
            await session.scalars(
                sa.select(ProcessingTask)
                .where(
                    ProcessingTask.task_type != TaskType.TRANSCRIBE,
                    ProcessingTask.idempotency_key.not_like("meeting-analysis:%"),
                    ProcessingTask.status == TaskStatus.RUNNING,
                    ProcessingTask.lease_expires_at <= now,
                )
                .order_by(ProcessingTask.lease_expires_at.asc())
                .with_for_update(skip_locked=True)
                .limit(limit)
            )
        ).all()
    )

    for task in tasks:
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        if task.attempt >= task.max_attempts:
            task.status = TaskStatus.FAILED
            task.finished_at = now
            task.error_code = "LEASE_EXPIRED"
            task.error_message = "Worker lease expired and retry budget was exhausted."
        else:
            task.status = TaskStatus.QUEUED
            task.available_at = now

    await session.flush()
    return tasks
