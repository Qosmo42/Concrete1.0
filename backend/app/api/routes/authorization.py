from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_access_context, get_session
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.models.enums import AuthorizationProfileStatus
from app.schemas.authorization import (
    ProjectAuthorizationCreate,
    ProjectAuthorizationListRead,
    ProjectAuthorizationPatch,
    ProjectAuthorizationPreviewRead,
    ProjectAuthorizationRead,
    ProjectAuthorizationVersionRequest,
)
from app.services.access import AccessContext
from app.services.authorization import AuthorizationService

router = APIRouter(prefix="/project-authorizations", tags=["project-authorizations"])
service = AuthorizationService()


@router.post(
    "",
    response_model=SuccessResponse[ProjectAuthorizationRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
)
async def create_project_authorization(
    payload: ProjectAuthorizationCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ProjectAuthorizationRead]:
    return ok(
        request,
        await service.create(session, context=context, payload=payload),
    )


@router.get(
    "",
    response_model=SuccessResponse[ProjectAuthorizationListRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def list_project_authorizations(
    request: Request,
    project_id: UUID | None = None,
    profile_status: AuthorizationProfileStatus | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(default=None, min_length=1, max_length=1024),
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ProjectAuthorizationListRead]:
    return ok(
        request,
        await service.list(
            session,
            context=context,
            project_id=project_id,
            status=profile_status,
            limit=limit,
            cursor=cursor,
        ),
    )


@router.get(
    "/{profile_id}",
    response_model=SuccessResponse[ProjectAuthorizationRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def get_project_authorization(
    profile_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ProjectAuthorizationRead]:
    return ok(
        request,
        await service.get(session, context=context, profile_id=profile_id),
    )


@router.patch(
    "/{profile_id}",
    response_model=SuccessResponse[ProjectAuthorizationRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def update_project_authorization(
    profile_id: UUID,
    payload: ProjectAuthorizationPatch,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ProjectAuthorizationRead]:
    return ok(
        request,
        await service.update(
            session,
            context=context,
            profile_id=profile_id,
            payload=payload,
        ),
    )


async def _set_status(
    *,
    profile_id: UUID,
    payload: ProjectAuthorizationVersionRequest,
    request: Request,
    session: AsyncSession,
    context: AccessContext,
    target: AuthorizationProfileStatus,
) -> SuccessResponse[ProjectAuthorizationRead]:
    return ok(
        request,
        await service.set_status(
            session,
            context=context,
            profile_id=profile_id,
            expected_version=payload.expected_version,
            target=target,
        ),
    )


@router.post(
    "/{profile_id}/activate",
    response_model=SuccessResponse[ProjectAuthorizationRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def activate_project_authorization(
    profile_id: UUID,
    payload: ProjectAuthorizationVersionRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ProjectAuthorizationRead]:
    return await _set_status(
        profile_id=profile_id,
        payload=payload,
        request=request,
        session=session,
        context=context,
        target=AuthorizationProfileStatus.ACTIVE,
    )


@router.post(
    "/{profile_id}/deactivate",
    response_model=SuccessResponse[ProjectAuthorizationRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def deactivate_project_authorization(
    profile_id: UUID,
    payload: ProjectAuthorizationVersionRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ProjectAuthorizationRead]:
    return await _set_status(
        profile_id=profile_id,
        payload=payload,
        request=request,
        session=session,
        context=context,
        target=AuthorizationProfileStatus.INACTIVE,
    )


@router.delete(
    "/{profile_id}",
    response_model=SuccessResponse[ProjectAuthorizationRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def delete_project_authorization(
    profile_id: UUID,
    payload: ProjectAuthorizationVersionRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ProjectAuthorizationRead]:
    return ok(
        request,
        await service.delete(
            session,
            context=context,
            profile_id=profile_id,
            expected_version=payload.expected_version,
        ),
    )


@router.post(
    "/{profile_id}/preview",
    response_model=SuccessResponse[ProjectAuthorizationPreviewRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def preview_project_authorization(
    profile_id: UUID,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[ProjectAuthorizationPreviewRead]:
    return ok(
        request,
        await service.preview(session, context=context, profile_id=profile_id),
    )
