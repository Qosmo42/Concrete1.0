from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_access_context,
    get_session,
    require_idempotency_key,
    require_privileged_context,
    require_worker_context,
    require_worker_id,
)
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.models.enums import TaskStatus, TaskType
from app.schemas.processing import (
    ProcessingTaskCreate,
    ProcessingTaskListRead,
    ProcessingTaskRead,
    TaskClaimRequest,
    TaskFailureRequest,
)
from app.services.access import AccessContext
from app.services.task import ProcessingTaskService

router = APIRouter(prefix="/processing-tasks", tags=["processing-tasks"])
service = ProcessingTaskService()


@router.post(
    "",
    response_model=SuccessResponse[ProcessingTaskRead],
    status_code=status.HTTP_202_ACCEPTED,
    responses=COMMON_ERROR_RESPONSES,
    summary="以冻结快照创建处理任务",
)
async def create_processing_task(
    payload: ProcessingTaskCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
    idempotency_key: str = Depends(require_idempotency_key),
) -> SuccessResponse[ProcessingTaskRead]:
    task = await service.create(
        session,
        context=context,
        payload=payload,
        idempotency_key=idempotency_key,
    )
    return ok(request, ProcessingTaskRead.model_validate(task))


@router.get(
    "",
    response_model=SuccessResponse[ProcessingTaskListRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="列出处理任务",
)
async def list_processing_tasks(
    request: Request,
    meeting_id: UUID | None = None,
    project_id: UUID | None = None,
    task_type: TaskType | None = None,
    task_status: TaskStatus | None = Query(default=None, alias="status"),
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ProcessingTaskListRead]:
    page = await service.list(
        session,
        context=context,
        meeting_id=meeting_id,
        project_id=project_id,
        task_type=task_type,
        status=task_status,
        cursor=cursor,
        limit=limit,
    )
    return ok(request, page)


@router.get(
    "/{task_id}",
    response_model=SuccessResponse[ProcessingTaskRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="查询处理任务",
)
async def get_processing_task(
    task_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[ProcessingTaskRead]:
    task = await service.get(
        session,
        context=context,
        task_id=task_id,
    )
    return ok(request, ProcessingTaskRead.model_validate(task))


@router.post(
    "/{task_id}/cancel",
    response_model=SuccessResponse[ProcessingTaskRead],
    status_code=status.HTTP_202_ACCEPTED,
    responses=COMMON_ERROR_RESPONSES,
    summary="取消排队中的任务",
)
async def cancel_processing_task(
    task_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[ProcessingTaskRead]:
    task = await service.cancel(
        session,
        context=context,
        task_id=task_id,
    )
    return ok(request, ProcessingTaskRead.model_validate(task))


@router.post(
    "/{task_id}/retry",
    response_model=SuccessResponse[ProcessingTaskRead],
    status_code=status.HTTP_202_ACCEPTED,
    responses=COMMON_ERROR_RESPONSES,
    summary="显式重试失败任务",
)
async def retry_processing_task(
    task_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[ProcessingTaskRead]:
    task = await service.retry(
        session,
        context=context,
        task_id=task_id,
    )
    return ok(request, ProcessingTaskRead.model_validate(task))


@router.post(
    "/internal/claim",
    response_model=SuccessResponse[ProcessingTaskRead | None],
    responses=COMMON_ERROR_RESPONSES,
    summary="Worker 领取一个 PostgreSQL Job",
)
async def claim_processing_task(
    payload: TaskClaimRequest,
    request: Request,
    worker_id: str = Depends(require_worker_id),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_worker_context),
) -> SuccessResponse[ProcessingTaskRead | None]:
    task = await service.claim(
        session,
        context=context,
        worker_id=worker_id,
        lease_seconds=payload.lease_seconds,
    )
    return ok(
        request,
        ProcessingTaskRead.model_validate(task) if task is not None else None,
    )


@router.post(
    "/{task_id}/internal/fail",
    response_model=SuccessResponse[ProcessingTaskRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="Worker 报告任务失败或可重试错误",
)
async def fail_processing_task(
    payload: TaskFailureRequest,
    request: Request,
    task_id: UUID,
    worker_id: str = Depends(require_worker_id),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_worker_context),
) -> SuccessResponse[ProcessingTaskRead]:
    task = await service.fail(
        session,
        context=context,
        task_id=task_id,
        worker_id=worker_id,
        payload=payload,
    )
    return ok(request, ProcessingTaskRead.model_validate(task))
