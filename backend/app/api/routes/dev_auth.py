from __future__ import annotations

from datetime import datetime

import sqlalchemy as sa
from fastapi import APIRouter, Cookie, Depends, Header, Request, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_runtime_settings, get_session
from app.api.routes.boot import require_loopback
from app.core.config import Settings
from app.core.errors import AppError
from app.core.responses import SuccessResponse, ok
from app.models.dev_auth import DevSession, DevUser
from app.services.dev_auth import DevAuthService, extract_dev_session_token

router = APIRouter(prefix="/dev-auth", tags=["dev-auth"])
service = DevAuthService()
COOKIE_NAME = "knowledge_dev_session"


class DevLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=128)
    password: SecretStr


class DevLoginRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: str
    username: str
    role: str
    expires_at: datetime


class DevLogoutRead(BaseModel):
    logged_out: bool


def _request_token(
    *,
    authorization: str | None,
    cookie: str | None,
) -> str:
    token = extract_dev_session_token(authorization=authorization, cookie=cookie)
    if token is None:
        raise AppError(
            code="UNAUTHORIZED",
            message="登录会话无效或已过期。",
            status_code=401,
        )
    return token


@router.post("/login", response_model=SuccessResponse[DevLoginRead])
async def login(
    payload: DevLoginRequest,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[DevLoginRead]:
    require_loopback(request)
    user, token, expires_at = await service.login(
        session,
        settings=settings,
        username=payload.username,
        password=payload.password.get_secret_value(),
    )
    response.set_cookie(
        COOKIE_NAME,
        token,
        httponly=True,
        secure=False,
        samesite="strict",
        expires=expires_at,
        path=settings.api_v1_prefix,
    )
    return ok(
        request,
        DevLoginRead(
            user_id=str(user.id),
            username=user.username,
            role=user.role,
            expires_at=expires_at,
        ),
    )


@router.post("/logout", response_model=SuccessResponse[DevLogoutRead])
async def logout(
    request: Request,
    response: Response,
    authorization: str | None = Header(default=None, alias="Authorization"),
    cookie: str | None = Cookie(default=None, alias=COOKIE_NAME),
    session: AsyncSession = Depends(get_session),
) -> SuccessResponse[DevLogoutRead]:
    require_loopback(request)
    token = _request_token(authorization=authorization, cookie=cookie)
    await service.logout(session, token=token)
    response.delete_cookie(COOKIE_NAME, path=request.app.state.settings.api_v1_prefix)
    return ok(request, DevLogoutRead(logged_out=True))


@router.get("/session", response_model=SuccessResponse[DevLoginRead])
async def current_session(
    request: Request,
    authorization: str | None = Header(default=None, alias="Authorization"),
    cookie: str | None = Cookie(default=None, alias=COOKIE_NAME),
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[DevLoginRead]:
    require_loopback(request)
    token = _request_token(authorization=authorization, cookie=cookie)
    context = await service.authenticate(
        session,
        settings=settings,
        token=token,
        request_id=request.state.request_id,
    )
    user = await session.scalar(sa.select(DevUser).where(DevUser.id == context.actor_id))
    if user is None:
        raise AppError(code="UNAUTHORIZED", message="登录会话无效或已过期。", status_code=401)
    # Authentication already verified that an unexpired session exists. Return
    # the maximum configured horizon without disclosing the session token.
    active_session = await session.scalar(
        sa.select(DevSession)
        .where(
            DevSession.user_id == user.id,
            DevSession.revoked_at.is_(None),
        )
        .order_by(DevSession.expires_at.desc())
    )
    assert active_session is not None
    return ok(
        request,
        DevLoginRead(
            user_id=str(user.id),
            username=user.username,
            role=user.role,
            expires_at=active_session.expires_at,
        ),
    )
