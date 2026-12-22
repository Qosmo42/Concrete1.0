from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from app.boot.sessions import BootComponent, BootSessionManager
from app.core.errors import AppError
from app.core.middleware import is_loopback_request
from app.core.responses import SuccessResponse, ok
from app.portable.errors import PortableAuthorizationError

router = APIRouter(prefix="/boot-sessions", tags=["system"])


class BootCredentialsRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    worker_credential: str
    client_credential: str
    expires_at: datetime


class BootExchangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    component: Literal["worker", "client"]
    credential: str = Field(min_length=32, max_length=512)


class BootSessionRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    component: Literal["worker", "client"]
    session_token: str
    expires_at: datetime


def require_loopback(request: Request) -> None:
    if not is_loopback_request(request):
        raise AppError(
            code="BOOT_SESSION_INVALID",
            message="Boot session exchange is restricted to the local loopback interface.",
            status_code=403,
        )


def _manager(request: Request) -> BootSessionManager:
    return request.app.state.boot_sessions


@router.post("", response_model=SuccessResponse[BootCredentialsRead])
async def issue_boot_credentials(request: Request) -> SuccessResponse[BootCredentialsRead]:
    require_loopback(request)
    settings = request.app.state.settings
    if settings.runtime_mode == "usb_license":
        try:
            request.app.state.portable_guard.require_authorized()
        except PortableAuthorizationError as exc:
            raise AppError(
                code=exc.code,
                message=exc.safe_message,
                status_code=503,
                retryable=True,
            ) from exc
    manager = _manager(request)
    worker = manager.issue("worker")
    client = manager.issue("client")
    return ok(
        request,
        BootCredentialsRead(
            worker_credential=worker.token,
            client_credential=client.token,
            expires_at=min(worker.expires_at, client.expires_at),
        ),
    )


@router.post("/exchange", response_model=SuccessResponse[BootSessionRead])
async def exchange_boot_credential(
    payload: BootExchangeRequest,
    request: Request,
) -> SuccessResponse[BootSessionRead]:
    require_loopback(request)
    token = _manager(request).exchange(
        payload.credential,
        payload.component,
    )
    return ok(
        request,
        BootSessionRead(
            component=token.component,
            session_token=token.token,
            expires_at=token.expires_at,
        ),
    )


def validate_boot_session(request: Request, component: BootComponent | None = None) -> None:
    _manager(request).validate_session(
        request.headers.get("X-Boot-Session"),
        component=component,
    )
