from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Path, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_session,
    require_idempotency_key,
    require_privileged_context,
)
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.schemas.upload import (
    UploadCreate,
    UploadFreezeRequest,
    UploadPartComplete,
    UploadPartRead,
    UploadRead,
)
from app.services.access import AccessContext
from app.services.upload import UploadService

router = APIRouter(prefix="/uploads", tags=["uploads"])
service = UploadService()


@router.post(
    "",
    response_model=SuccessResponse[UploadRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
    summary="创建密文分片上传会话",
)
async def create_upload(
    payload: UploadCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
    idempotency_key: str = Depends(require_idempotency_key),
) -> SuccessResponse[UploadRead]:
    upload = await service.create(
        session,
        context=context,
        payload=payload,
        idempotency_key=idempotency_key,
    )
    return ok(request, UploadRead.model_validate(upload))


@router.get(
    "/{upload_id}",
    response_model=SuccessResponse[UploadRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="查询上传与分片进度",
)
async def get_upload(
    upload_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[UploadRead]:
    upload = await service.get(
        session,
        context=context,
        upload_id=upload_id,
    )
    return ok(request, UploadRead.model_validate(upload))


@router.post(
    "/{upload_id}/parts/{part_number}/complete",
    response_model=SuccessResponse[UploadPartRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="幂等登记一个已上传密文分片",
)
async def complete_upload_part(
    payload: UploadPartComplete,
    request: Request,
    upload_id: UUID,
    part_number: int = Path(ge=1),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[UploadPartRead]:
    part = await service.complete_part(
        session,
        context=context,
        upload_id=upload_id,
        part_number=part_number,
        payload=payload,
    )
    return ok(request, UploadPartRead.model_validate(part))


@router.post(
    "/{upload_id}/freeze",
    response_model=SuccessResponse[UploadRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="校验并原子冻结上传清单",
    description=(
        "冻结等价于 finalize/seal：分片清单和对象版本从此不可变。"
        "它不表示法律留置，也不替代显式删除/保留策略。"
    ),
)
async def freeze_upload(
    payload: UploadFreezeRequest,
    request: Request,
    upload_id: UUID,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[UploadRead]:
    upload = await service.freeze(
        session,
        context=context,
        upload_id=upload_id,
        payload=payload,
    )
    return ok(request, UploadRead.model_validate(upload))


@router.post(
    "/{upload_id}/abort",
    response_model=SuccessResponse[UploadRead],
    responses=COMMON_ERROR_RESPONSES,
    summary="终止尚未冻结的上传",
)
async def abort_upload(
    upload_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_privileged_context),
) -> SuccessResponse[UploadRead]:
    upload = await service.abort(
        session,
        context=context,
        upload_id=upload_id,
    )
    return ok(request, UploadRead.model_validate(upload))
