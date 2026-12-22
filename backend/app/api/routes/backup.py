from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_database,
    get_runtime_settings,
    get_session,
    require_owner_context,
)
from app.core.config import Settings
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.db.database import Database
from app.schemas.backup import (
    BackupCreate,
    BackupDeleteRequest,
    BackupListRead,
    BackupPasswordRequest,
    BackupRead,
    BackupRestorePreviewRead,
    BackupRestoreRead,
    BackupRestoreRequest,
    BackupVerifyRead,
)
from app.services.access import AccessContext
from app.services.backup import BackupService

router = APIRouter(prefix="/backups", tags=["backups"])
service = BackupService()


@router.post(
    "",
    response_model=SuccessResponse[BackupRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
)
async def create_backup(
    payload: BackupCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    database: Database = Depends(get_database),
    settings: Settings = Depends(get_runtime_settings),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[BackupRead]:
    return ok(
        request,
        await service.create(
            session,
            database=database,
            settings=settings,
            guard=request.app.state.portable_guard,
            context=context,
            password=payload.password.get_secret_value(),
        ),
    )


@router.get(
    "",
    response_model=SuccessResponse[BackupListRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def list_backups(
    request: Request,
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None, min_length=1, max_length=1024),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[BackupListRead]:
    return ok(
        request,
        await service.list(
            session,
            context=context,
            limit=limit,
            cursor=cursor,
        ),
    )


@router.post(
    "/{backup_id}/verify",
    response_model=SuccessResponse[BackupVerifyRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def verify_backup(
    backup_id: UUID,
    payload: BackupPasswordRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_runtime_settings),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[BackupVerifyRead]:
    return ok(
        request,
        await service.verify(
            session,
            context=context,
            backup_id=backup_id,
            password=payload.password.get_secret_value(),
            settings=settings,
            guard=request.app.state.portable_guard,
        ),
    )


@router.post(
    "/{backup_id}/restore/preview",
    response_model=SuccessResponse[BackupRestorePreviewRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def preview_backup_restore(
    backup_id: UUID,
    payload: BackupPasswordRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_runtime_settings),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[BackupRestorePreviewRead]:
    return ok(
        request,
        await service.preview_restore(
            session,
            context=context,
            backup_id=backup_id,
            password=payload.password.get_secret_value(),
            settings=settings,
            guard=request.app.state.portable_guard,
        ),
    )


@router.post(
    "/{backup_id}/restore",
    response_model=SuccessResponse[BackupRestoreRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def restore_backup(
    backup_id: UUID,
    payload: BackupRestoreRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    database: Database = Depends(get_database),
    settings: Settings = Depends(get_runtime_settings),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[BackupRestoreRead]:
    return ok(
        request,
        await service.restore(
            session,
            database=database,
            context=context,
            backup_id=backup_id,
            password=payload.password.get_secret_value(),
            preview_token=payload.preview_token,
            confirmed=payload.confirmed,
            settings=settings,
            guard=request.app.state.portable_guard,
        ),
    )


@router.delete(
    "/{backup_id}",
    response_model=SuccessResponse[BackupRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def delete_backup(
    backup_id: UUID,
    payload: BackupDeleteRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_runtime_settings),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[BackupRead]:
    return ok(
        request,
        await service.delete(
            session,
            context=context,
            backup_id=backup_id,
            confirmed=payload.confirmed,
            settings=settings,
            guard=request.app.state.portable_guard,
        ),
    )
