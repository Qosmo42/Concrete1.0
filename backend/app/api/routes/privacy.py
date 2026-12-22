from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    get_runtime_settings,
    get_session,
    require_owner_context,
)
from app.core.config import Settings
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.schemas.privacy import (
    PrivacyCleanupExecute,
    PrivacyCleanupExecuteRead,
    PrivacyCleanupPreviewRead,
    PrivacySettingsPatch,
    PrivacySettingsRead,
)
from app.services.access import AccessContext
from app.services.privacy import PrivacyService
from app.services.voice_qa_storage import VoiceQaStorage

router = APIRouter(prefix="/privacy", tags=["privacy"])
service = PrivacyService()


@router.get(
    "/settings",
    response_model=SuccessResponse[PrivacySettingsRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def get_privacy_settings(
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[PrivacySettingsRead]:
    return ok(request, await service.get(session, context=context))


@router.patch(
    "/settings",
    response_model=SuccessResponse[PrivacySettingsRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def update_privacy_settings(
    payload: PrivacySettingsPatch,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
) -> SuccessResponse[PrivacySettingsRead]:
    return ok(
        request,
        await service.update(session, context=context, payload=payload),
    )


@router.post(
    "/cleanup/preview",
    response_model=SuccessResponse[PrivacyCleanupPreviewRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def preview_privacy_cleanup(
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[PrivacyCleanupPreviewRead]:
    return ok(
        request,
        await service.preview_cleanup(
            session,
            context=context,
            storage=VoiceQaStorage(settings),
            ttl_seconds=settings.privacy_cleanup_token_ttl_seconds,
        ),
    )


@router.post(
    "/cleanup/execute",
    response_model=SuccessResponse[PrivacyCleanupExecuteRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def execute_privacy_cleanup(
    payload: PrivacyCleanupExecute,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(require_owner_context),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[PrivacyCleanupExecuteRead]:
    return ok(
        request,
        await service.execute_cleanup(
            session,
            context=context,
            token=payload.cleanup_token,
            storage=VoiceQaStorage(settings),
        ),
    )
