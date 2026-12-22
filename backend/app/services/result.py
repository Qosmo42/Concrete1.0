from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ConflictError, NotFoundError
from app.models.enums import (
    IngestStatus,
    ResultKind,
    ResultStatus,
    TaskStatus,
    TaskType,
)
from app.models.meeting import Meeting
from app.models.processing import ProcessingResult, ProcessingTask
from app.schemas.processing import ProcessingResultCreate
from app.services.access import AccessContext, classification_rank
from app.services.audit import add_audit_event

_CITATIONS_REQUIRED = {
    ResultKind.TRANSCRIPT,
    ResultKind.DIARIZATION,
    ResultKind.SUMMARY,
    ResultKind.KNOWLEDGE_CANDIDATES,
    ResultKind.ANSWER,
}


class ProcessingResultService:
    async def get(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        result_id: UUID,
        for_update: bool = False,
    ) -> ProcessingResult:
        statement = sa.select(ProcessingResult).where(
            ProcessingResult.id == result_id,
            ProcessingResult.vault_id == context.vault_id,
        )
        if for_update:
            statement = statement.with_for_update()
        result = await session.scalar(statement)
        if result is None:
            raise NotFoundError("处理结果", result_id)
        return result

    async def list_for_task(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        task_id: UUID,
    ) -> list[ProcessingResult]:
        task_exists = await session.scalar(
            sa.select(ProcessingTask.id).where(
                ProcessingTask.id == task_id,
                ProcessingTask.vault_id == context.vault_id,
            )
        )
        if task_exists is None:
            raise NotFoundError("处理任务", task_id)
        return list(
            (
                await session.scalars(
                    sa.select(ProcessingResult)
                    .where(
                        ProcessingResult.vault_id == context.vault_id,
                        ProcessingResult.task_id == task_id,
                    )
                    .order_by(ProcessingResult.created_at.asc())
                )
            ).all()
        )

    async def publish(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        task_id: UUID,
        worker_id: str,
        payload: ProcessingResultCreate,
    ) -> ProcessingResult:
        task = await session.scalar(
            sa.select(ProcessingTask)
            .where(
                ProcessingTask.id == task_id,
                ProcessingTask.vault_id == context.vault_id,
            )
            .with_for_update()
        )
        if task is None:
            raise NotFoundError("处理任务", task_id)
        if task.task_type == TaskType.TRANSCRIBE:
            raise AppError(
                code="TRANSCRIPT_STORAGE_REQUIRED",
                message="转写任务必须先原子保存逐字稿分段，不能通过通用结果接口完成",
                status_code=409,
            )
        duplicate = await session.scalar(
            sa.select(ProcessingResult).where(
                ProcessingResult.task_id == task.id,
                ProcessingResult.kind == payload.kind,
                ProcessingResult.ciphertext_sha256 == payload.ciphertext_sha256,
            )
        )
        if duplicate is not None and task.status == TaskStatus.SUCCEEDED:
            return duplicate
        if task.status != TaskStatus.RUNNING or task.lease_owner != worker_id:
            raise ConflictError(
                code="TASK_LEASE_CONFLICT",
                message="任务未由当前 Worker 持有或已进入终态",
            )
        if payload.kind in _CITATIONS_REQUIRED and not payload.source_citations:
            raise AppError(
                code="RESULT_CITATIONS_REQUIRED",
                message="该结果类型必须携带可追溯来源",
                status_code=422,
            )
        meeting: Meeting | None = None
        if task.meeting_id is not None:
            meeting = await session.scalar(
                sa.select(Meeting)
                .where(
                    Meeting.id == task.meeting_id,
                    Meeting.vault_id == context.vault_id,
                )
                .with_for_update()
            )
            if meeting is None:
                raise NotFoundError("会议", task.meeting_id)
            duration_ms = (
                int((meeting.ended_at - meeting.started_at).total_seconds() * 1000)
                if meeting.ended_at is not None
                else None
            )
            for citation in payload.source_citations:
                if (
                    citation.meeting_id is not None
                    and citation.meeting_id != meeting.id
                ):
                    raise AppError(
                        code="RESULT_SOURCE_INVALID",
                        message="结果引用了任务会议之外的来源",
                        status_code=422,
                    )
                if classification_rank(citation.classification) < classification_rank(
                    meeting.classification
                ):
                    raise AppError(
                        code="RESULT_CLASSIFICATION_DOWNGRADE",
                        message="结果来源密级不得低于会议密级",
                        status_code=422,
                    )
                if (
                    duration_ms is not None
                    and citation.locator.end_ms is not None
                    and citation.locator.end_ms > duration_ms
                ):
                    raise AppError(
                        code="RESULT_SOURCE_INVALID",
                        message="结果来源时间范围超出会议时长",
                        status_code=422,
                    )
        result = ProcessingResult(
            vault_id=context.vault_id,
            task_id=task.id,
            kind=payload.kind,
            status=payload.status,
            schema_version=payload.schema_version,
            artifact_ref=payload.artifact_ref,
            artifact_version_id=payload.artifact_version_id,
            ciphertext_sha256=payload.ciphertext_sha256,
            artifact_size_bytes=payload.artifact_size_bytes,
            encryption_algorithm=payload.encryption_algorithm,
            source_citations=[
                citation.model_dump(mode="json")
                for citation in payload.source_citations
            ],
            overall_confidence=payload.overall_confidence,
            requires_review=payload.requires_review,
            ai_generated_fields=payload.ai_generated_fields,
            model_provider=payload.model_provider,
            model_name=payload.model_name,
            prompt_version=payload.prompt_version,
        )
        session.add(result)
        task.status = TaskStatus.SUCCEEDED
        task.progress = 100
        task.finished_at = datetime.now(UTC)
        task.lease_owner = None
        task.lease_expires_at = None
        task.heartbeat_at = None
        if meeting is not None:
            meeting.ingest_status = (
                IngestStatus.NEEDS_REVIEW
                if payload.requires_review
                else IngestStatus.COMPILED
            )
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="processing_result.published",
            resource_type="processing_result",
            resource_id=result.id,
            action="publish",
            authorization_decision_id=task.authorization_decision_id,
            metadata={
                "task_id": str(task.id),
                "kind": result.kind.value,
                "ciphertext_sha256": result.ciphertext_sha256,
            },
        )
        await session.commit()
        await session.refresh(result)
        return result

    async def review(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        result_id: UUID,
        approve: bool,
    ) -> ProcessingResult:
        result = await self.get(
            session,
            context=context,
            result_id=result_id,
            for_update=True,
        )
        target = ResultStatus.APPROVED if approve else ResultStatus.REJECTED
        if result.status == target:
            return result
        if result.status not in {ResultStatus.CANDIDATE, ResultStatus.NEEDS_REVIEW}:
            raise ConflictError(
                code="INVALID_STATE_TRANSITION",
                message="当前结果状态不能审核",
                details={"current": result.status.value, "target": target.value},
            )
        result.status = target
        result.reviewed_at = datetime.now(UTC)
        result.reviewed_by = context.actor_id
        if approve:
            task = await session.get(ProcessingTask, result.task_id)
            if task and task.meeting_id:
                pending_count = await session.scalar(
                    sa.select(sa.func.count())
                    .select_from(ProcessingResult)
                    .where(
                        ProcessingResult.task_id == task.id,
                        ProcessingResult.id != result.id,
                        ProcessingResult.status.in_(
                            [ResultStatus.CANDIDATE, ResultStatus.NEEDS_REVIEW]
                        ),
                    )
                )
                if not pending_count:
                    meeting = await session.get(Meeting, task.meeting_id)
                    if meeting and meeting.vault_id == context.vault_id:
                        meeting.ingest_status = IngestStatus.COMPILED
        add_audit_event(
            session,
            context=context,
            event_type=(
                "processing_result.approved"
                if approve
                else "processing_result.rejected"
            ),
            resource_type="processing_result",
            resource_id=result.id,
            action="approve" if approve else "reject",
        )
        await session.commit()
        await session.refresh(result)
        return result
