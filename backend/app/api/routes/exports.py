from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_access_context,
    get_runtime_settings,
    get_session,
    require_idempotency_key,
    require_owner_context,
)
from app.core.config import Settings
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.schemas.exports import (
    ExportCreateRequest,
    ExportDeleteRead,
    ExportListRead,
    ExportPreviewRead,
    ExportPreviewRequest,
    ExportRead,
)
from app.services.access import AccessContext
from app.services.exports import ExportService

router = APIRouter(prefix="/exports", tags=["exports"])
service = ExportService()


@router.get(
    "",
    response_model=SuccessResponse[ExportListRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def list_exports(
    request: Request,
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None, min_length=1, max_length=1024),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[ExportListRead]:
    return ok(
        request,
        await service.list(session, context=context, limit=limit, cursor=cursor),
    )


@router.post(
    "/preview",
    response_model=SuccessResponse[ExportPreviewRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def preview_export(
    payload: ExportPreviewRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ExportPreviewRead]:
    return ok(request, await service.preview(session, context=context, payload=payload))


@router.post(
    "",
    response_model=SuccessResponse[ExportRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
)
async def create_export(
    payload: ExportCreateRequest,
    request: Request,
    idempotency_key: str = Depends(require_idempotency_key),
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_runtime_settings),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ExportRead]:
    return ok(
        request,
        await service.create(
            session,
            settings=settings,
            guard=request.app.state.portable_guard,
            context=context,
            payload=payload,
            idempotency_key=idempotency_key,
        ),
    )


@router.get(
    "/{export_id}",
    response_model=SuccessResponse[ExportRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def get_export(
    export_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ExportRead]:
    return ok(request, await service.get(session, context=context, export_id=export_id))


@router.get("/{export_id}/download", responses=COMMON_ERROR_RESPONSES)
async def download_export(
    export_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_runtime_settings),
    context: AccessContext = Depends(get_access_context),
) -> FileResponse:
    path, filename = await service.download_path(
        session,
        context=context,
        export_id=export_id,
        settings=settings,
        guard=request.app.state.portable_guard,
    )
    return FileResponse(
        path,
        media_type="application/octet-stream",
        filename=filename,
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.delete(
    "/{export_id}",
    response_model=SuccessResponse[ExportDeleteRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def delete_export(
    export_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_runtime_settings),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ExportDeleteRead]:
    return ok(
        request,
        await service.delete(
            session,
            context=context,
            export_id=export_id,
            settings=settings,
            guard=request.app.state.portable_guard,
        ),
    )
