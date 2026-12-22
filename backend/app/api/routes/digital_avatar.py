from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_access_context, get_session
from app.core.errors import AppError
from app.core.middleware import is_loopback_request
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.schemas.digital_avatar import (
    DigitalAvatarGrantCreate,
    DigitalAvatarGrantRead,
    DigitalAvatarRefreshCreate,
    DigitalAvatarTokenExchange,
    DigitalAvatarTokenRead,
)
from app.services.access import AccessContext, classification_rank
from app.services.authorization import AuthorizationService

router = APIRouter(prefix="/digital-avatar", tags=["digital-avatar"])
logger = logging.getLogger(__name__)


def _require_loopback(request: Request) -> None:
    if not is_loopback_request(request):
        raise AppError(
            code="DIGITAL_AVATAR_LOOPBACK_REQUIRED",
            message="Digital avatar credentials can only be requested over loopback.",
            status_code=403,
        )


@router.post(
    "/grants",
    response_model=SuccessResponse[DigitalAvatarGrantRead],
    status_code=status.HTTP_201_CREATED,
    responses=COMMON_ERROR_RESPONSES,
)
async def create_digital_avatar_grant(
    payload: DigitalAvatarGrantCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[DigitalAvatarGrantRead]:
    _require_loopback(request)
    profile = await AuthorizationService().require_active_profile(
        session,
        context=context,
        profile_id=payload.authorization_profile_id,
    )
    if profile.project_id != payload.project_id:
        raise AppError(
            code="DIGITAL_AVATAR_SCOPE_INVALID",
            message="The authorization card belongs to a different project.",
            status_code=409,
        )
    classification_ceiling = (
        profile.classification_max
        if classification_rank(profile.classification_max)
        <= classification_rank(context.classification_ceiling)
        else context.classification_ceiling
    )
    ttl = request.app.state.settings.digital_avatar_grant_ttl_seconds
    issued_at = datetime.now(UTC)
    credential, _ = request.app.state.digital_avatar_tokens.issue_grant(
        context=context,
        project_id=profile.project_id,
        authorization_profile_id=profile.id,
        authorization_profile_version=profile.row_version,
        classification_ceiling=classification_ceiling,
        ttl_seconds=ttl,
        runtime_id=payload.runtime_id,
        refresh_grace_seconds=(
            request.app.state.settings.digital_avatar_token_refresh_grace_seconds
        ),
    )
    logger.info(
        "digital avatar grant issued runtime_id=%s issued_at=%s expires_at=%s",
        payload.runtime_id,
        issued_at.isoformat(),
        (issued_at + timedelta(seconds=ttl)).isoformat(),
    )
    return ok(
        request,
        DigitalAvatarGrantRead(
            credential=credential,
            issued_at=issued_at,
            expires_at=issued_at + timedelta(seconds=ttl),
            runtime_id=payload.runtime_id,
            project_id=profile.project_id,
            authorization_profile_id=profile.id,
            authorization_profile_version=profile.row_version,
        ),
    )


@router.post(
    "/runtime/{runtime_id}/refresh",
    response_model=SuccessResponse[DigitalAvatarGrantRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def refresh_digital_avatar_runtime(
    runtime_id: UUID,
    payload: DigitalAvatarRefreshCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    context: AccessContext = Depends(get_access_context),
) -> SuccessResponse[DigitalAvatarGrantRead]:
    _require_loopback(request)
    ttl = request.app.state.settings.digital_avatar_grant_ttl_seconds
    credential, original_claims, _ = request.app.state.digital_avatar_tokens.issue_refresh_grant(
        runtime_id=runtime_id,
        context=context,
        project_id=payload.project_id,
        authorization_profile_id=payload.authorization_profile_id,
        authorization_profile_version=payload.authorization_profile_version,
        ttl_seconds=ttl,
    )
    try:
        profile = await AuthorizationService().revalidate_session_profile(
            session,
            context=original_claims.original_context(request.state.request_id),
            profile_id=payload.authorization_profile_id,
            expected_version=payload.authorization_profile_version,
        )
        if profile.project_id != payload.project_id:
            raise AppError(
                code="DIGITAL_AVATAR_SCOPE_INVALID",
                message="The digital avatar runtime project has changed.",
                status_code=403,
            )
    except AppError:
        request.app.state.digital_avatar_tokens.revoke_runtime(runtime_id)
        raise
    issued_at = datetime.now(UTC)
    expires_at = issued_at + timedelta(seconds=ttl)
    logger.info(
        "digital avatar refresh credential issued runtime_id=%s issued_at=%s expires_at=%s",
        runtime_id,
        issued_at.isoformat(),
        expires_at.isoformat(),
    )
    return ok(
        request,
        DigitalAvatarGrantRead(
            credential=credential,
            issued_at=issued_at,
            expires_at=expires_at,
            runtime_id=runtime_id,
            project_id=profile.project_id,
            authorization_profile_id=profile.id,
            authorization_profile_version=profile.row_version,
        ),
    )


@router.post(
    "/tokens/exchange",
    response_model=SuccessResponse[DigitalAvatarTokenRead],
    responses=COMMON_ERROR_RESPONSES,
)
async def exchange_digital_avatar_token(
    payload: DigitalAvatarTokenExchange,
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> SuccessResponse[DigitalAvatarTokenRead]:
    _require_loopback(request)
    ttl = request.app.state.settings.digital_avatar_token_ttl_seconds
    token, claims = request.app.state.digital_avatar_tokens.exchange(
        payload.credential,
        ttl_seconds=ttl,
    )
    try:
        await AuthorizationService().revalidate_session_profile(
            session,
            context=claims.original_context(request.state.request_id),
            profile_id=claims.authorization_profile_id,
            expected_version=claims.authorization_profile_version,
        )
    except AppError:
        request.app.state.digital_avatar_tokens.revoke(claims)
        raise
    return ok(
        request,
        DigitalAvatarTokenRead(
            token=token,
            issued_at=claims.issued_at,
            expires_at=claims.expires_at,
            runtime_id=claims.runtime_id,
        ),
    )
