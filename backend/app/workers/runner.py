from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Protocol

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import Database
from app.db.task_queue import claim_next_task, requeue_expired_tasks
from app.models.enums import TaskStatus, TaskType
from app.models.processing import ProcessingTask

logger = logging.getLogger(__name__)


class TaskHandler(Protocol):
    async def __call__(self, session: AsyncSession, task: ProcessingTask) -> None:
        """Process a leased task and publish only encrypted result metadata."""


AuthorizationRevalidator = Callable[[ProcessingTask], Awaitable[bool]]


async def deny_without_revalidation(task: ProcessingTask) -> bool:
    """Fail closed until the control service wires a fresh authorization check."""

    return False


class TaskWorker:
    """Small PostgreSQL Job runner with leases and fail-closed authorization.

    Concrete transcription/model handlers are intentionally injected. They
    must re-encrypt artifacts before persisting a ProcessingResult.
    """

    def __init__(
        self,
        *,
        database: Database,
        worker_id: str,
        lease_seconds: int,
        handlers: dict[TaskType, TaskHandler] | None = None,
        task_types: set[TaskType] | None = None,
        revalidate_authorization: AuthorizationRevalidator = deny_without_revalidation,
    ) -> None:
        self.database = database
        self.worker_id = worker_id
        self.lease_seconds = lease_seconds
        self.handlers = handlers or {}
        self.task_types = task_types
        self.revalidate_authorization = revalidate_authorization

    async def run_once(self) -> bool:
        async with self.database.transaction() as session:
            await requeue_expired_tasks(session, limit=100)
            task = await claim_next_task(
                session,
                worker_id=self.worker_id,
                lease_seconds=self.lease_seconds,
                task_types=self.task_types,
            )
            if task is not None:
                task.attempt_count += 1
        if task is None:
            return False

        handler = self.handlers.get(task.task_type)
        authorized = await self.revalidate_authorization(task)
        if not authorized:
            await self._fail_task(
                task,
                code="AUTHORIZATION_RECHECK_REQUIRED",
                message="执行前授权复核未通过或未配置",
            )
            return True
        if handler is None:
            await self._fail_task(
                task,
                code="TASK_HANDLER_NOT_CONFIGURED",
                message=f"未配置 {task.task_type.value} 处理器",
            )
            return True
        try:
            # Handlers may checkpoint expensive provider stages with an
            # explicit commit.  A plain session keeps those checkpoints valid
            # while the final commit still happens here for simple handlers.
            async with self.database.session() as session:
                attached = await session.get(ProcessingTask, task.id)
                if (
                    attached is None
                    or attached.status != TaskStatus.RUNNING
                    or attached.lease_owner != self.worker_id
                    or attached.lease_expires_at is None
                    or (
                        attached.lease_expires_at.replace(tzinfo=UTC)
                        if attached.lease_expires_at.tzinfo is None
                        else attached.lease_expires_at.astimezone(UTC)
                    )
                    <= datetime.now(UTC)
                ):
                    return True
                await handler(session, attached)
                await session.commit()
        except Exception:
            logger.exception("task handler failed", extra={"task_id": str(task.id)})
            await self._fail_task(
                task,
                code="TASK_HANDLER_FAILED",
                message="处理器执行失败",
            )
        return True

    async def _fail_task(
        self,
        task: ProcessingTask,
        *,
        code: str,
        message: str,
    ) -> None:
        async with self.database.transaction() as session:
            attached = await session.get(ProcessingTask, task.id)
            if (
                attached is None
                or attached.status != TaskStatus.RUNNING
                or attached.lease_owner != self.worker_id
            ):
                return
            now = datetime.now(UTC)
            attached.status = TaskStatus.FAILED
            attached.error_code = code
            attached.error_message = message
            attached.provider_status = "failed"
            attached.finished_at = now
            attached.lease_owner = None
            attached.lease_expires_at = None
            attached.heartbeat_at = None

    async def run_forever(self, poll_interval_seconds: float) -> None:
        while True:
            processed = await self.run_once()
            if not processed:
                await asyncio.sleep(poll_interval_seconds)
