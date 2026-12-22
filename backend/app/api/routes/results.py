from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_session,
    require_owner_context,
    require_privileged_context,
    require_worker_context,
    require_worker_id,
)
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.schemas.processing import ProcessingResultCreate, ProcessingResultRead
from app.services.access import AccessContext
from app.services.result import ProcessingResultService

router = APIRouter(tags=["results"])
service = ProcessingResultService()


@router.post(
    "/processing-tasks/{task_id}/results",
    response_model=SuccessResponse[ProcessingResultRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
    summary="Worker 发布重新加密的处理结果",
)
async def publish_result(
    payload: ProcessingResultCreate,
    request: Request,
    task_id: UUID,
    worker_id: str = Depends(require_worker_id),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_worker_context),
) -> SuccessResponse[ProcessingResultRead]:
    result = await service.publish(
        session,
        context=context,
        task_id=task_id,
        worker_id=worker_id,
        payload=payload,
    )
    return ok(request, ProcessingResultRead.model_validate(result))


@router.get(
    "/processing-tasks/{task_id}/results",
    response_model=SuccessResponse[list[ProcessingResultRead]],
    responses=COMMON_ERROR_RESPONSES,
    summary="列出任务结果元数据",
)
async def list_task_results(
    task_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[list[ProcessingResultRead]]:
    results = await service.list_for_task(
        session,
        context=context,
        task_id=task_id,
    )
    return ok(
        request,
        [ProcessingResultRead.model_validate(result) for result in results],
    )


@router.get(
    "/results/{result_id}",
    response_model=SuccessResponse[ProcessingResultRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="读取结果密文引用与来源元数据",
)
async def get_result(
    result_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[ProcessingResultRead]:
    result = await service.get(
        session,
        context=context,
        result_id=result_id,
    )
    return ok(request, ProcessingResultRead.model_validate(result))


@router.post(
    "/results/{result_id}/confirm",
    response_model=SuccessResponse[ProcessingResultRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="主人确认候选结果",
)
async def confirm_result(
    result_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[ProcessingResultRead]:
    result = await service.review(
        session,
        context=context,
        result_id=result_id,
        approve=True,
    )
    return ok(request, ProcessingResultRead.model_validate(result))


@router.post(
    "/results/{result_id}/reject",
    response_model=SuccessResponse[ProcessingResultRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="主人拒绝候选结果",
)
async def reject_result(
    result_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[ProcessingResultRead]:
    result = await service.review(
        session,
        context=context,
        result_id=result_id,
        approve=False,
    )
    return ok(request, ProcessingResultRead.model_validate(result))
