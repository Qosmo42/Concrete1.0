from __future__ import annotations

import asyncio
import ipaddress
import logging
import re
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from app.core.errors import AppError
from app.core.responses import ErrorBody, ErrorResponse, response_meta
from app.portable.errors import PortableAuthorizationError

logger = logging.getLogger(__name__)
_SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9._:-]{8,128}$")


def is_loopback_request(request: Request) -> bool:
    host = request.client.host if request.client is not None else ""
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return host == "testclient" and request.app.state.settings.environment == "test"


class RequestIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        supplied = request.headers.get("X-Request-ID", "")
        request.state.request_id = (
            supplied if _SAFE_REQUEST_ID.fullmatch(supplied) else str(uuid4())
        )
        response = await call_next(request)
        response.headers["X-Request-ID"] = request.state.request_id
        return response


class LoopbackRuntimeMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if not is_loopback_request(request):
            return _error_response(
                request,
                status_code=403,
                code="LOOPBACK_REQUIRED",
                message="This service accepts requests only from the local computer.",
            )
        return await call_next(request)


class PortableAuthorizationMiddleware(BaseHTTPMiddleware):
    """Central fail-closed gate for every licensed business endpoint.

    The API process is allowed to remain alive for diagnosis.  That does not
    make the business system ready: only this deliberately small allow-list is
    reachable until a fresh device validation succeeds.
    """

    _ALLOWED_PATHS = frozenset(
        {
            "/health",
            "/health/live",
            "/ready",
            "/version",
            "/api/v1/runtime/status",
            "/api/v1/runtime/mode",
            "/api/v1/diagnostics",
            # Boot issuance already requires the current authorized snapshot,
            # while Worker and Release client independently verify the signed
            # USB before exchanging. Re-hashing the full portable app here can
            # exhaust the short-lived one-time credential on real USB media.
            "/api/v1/boot-sessions",
            "/api/v1/boot-sessions/exchange",
        }
    )

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        guard = request.app.state.portable_guard
        settings = request.app.state.settings
        if settings.runtime_mode == "usb_license" and request.url.path not in self._ALLOWED_PATHS:
            try:
                await asyncio.to_thread(guard.validate_now)
                guard.apply_storage_paths()
            except PortableAuthorizationError as exc:
                request.app.state.digital_avatar_tokens.invalidate_all()
                return _error_response(
                    request,
                    status_code=503,
                    code=exc.code,
                    message=exc.safe_message,
                    retryable=True,
                )
        return await call_next(request)


class BootSessionMiddleware(BaseHTTPMiddleware):
    """Require an exchanged in-memory boot session for licensed business traffic."""

    _ALLOWED_PREFIXES = (
        "/health",
        "/ready",
        "/version",
        "/api/v1/runtime/status",
        "/api/v1/runtime/mode",
        "/api/v1/diagnostics",
        "/openapi.json",
        "/docs",
        "/redoc",
    )

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        settings = request.app.state.settings
        if settings.runtime_mode != "usb_license":
            return await call_next(request)
        if request.url.path.startswith("/api/v1/boot-sessions"):
            return await call_next(request)
        if request.url.path == "/api/v1/digital-avatar/tokens/exchange":
            return await call_next(request)
        if (
            request.url.path.startswith("/api/v1/voice-qa")
            and request.headers.get("Authorization", "").startswith("AvatarToken ")
        ):
            return await call_next(request)
        if request.url.path.startswith(self._ALLOWED_PREFIXES):
            return await call_next(request)
        try:
            request.app.state.boot_sessions.validate_session(
                request.headers.get("X-Boot-Session")
            )
        except AppError as exc:
            return _error_response(
                request,
                status_code=exc.status_code,
                code=exc.code,
                message=exc.message,
            )
        return await call_next(request)


def _error_response(
    request: Request,
    *,
    status_code: int,
    code: str,
    message: str,
    details: list[dict[str, object]] | dict[str, object] | None = None,
    retryable: bool = False,
) -> JSONResponse:
    body = ErrorResponse(
        error=ErrorBody(
            code=code,
            message=message,
            details=details,
            retryable=retryable,
        ),
        meta=response_meta(request),
    )
    return JSONResponse(status_code=status_code, content=body.model_dump(mode="json"))


def install_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        details = exc.details
        normalized: list[dict[str, object]] | dict[str, object] | None
        if details is None or isinstance(details, dict):
            normalized = details
        else:
            normalized = [dict(item) for item in details]
        return _error_response(
            request,
            status_code=exc.status_code,
            code=exc.code,
            message=exc.message,
            details=normalized,
            retryable=exc.retryable,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        if any(
            tuple(error["loc"]) == ("header", "Idempotency-Key")
            for error in exc.errors()
        ):
            return _error_response(
                request,
                status_code=400,
                code="INVALID_IDEMPOTENCY_KEY",
                message="Idempotency-Key 请求头缺失或格式无效",
            )
        details = [
            {
                "field": ".".join(str(part) for part in error["loc"]),
                "message": error["msg"],
                "type": error["type"],
            }
            for error in exc.errors()
        ]
        return _error_response(
            request,
            status_code=422,
            code="VALIDATION_ERROR",
            message="请求字段校验失败",
            details=details,
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(
        request: Request,
        exc: StarletteHTTPException,
    ) -> JSONResponse:
        code = "RESOURCE_NOT_FOUND" if exc.status_code == 404 else "HTTP_ERROR"
        message = "请求的资源不存在" if exc.status_code == 404 else "请求无法完成"
        return _error_response(
            request,
            status_code=exc.status_code,
            code=code,
            message=message,
        )

    @app.exception_handler(SQLAlchemyError)
    async def handle_database_error(
        request: Request,
        exc: SQLAlchemyError,
    ) -> JSONResponse:
        logger.exception(
            "database operation failed",
            extra={"request_id": getattr(request.state, "request_id", "unknown")},
        )
        return _error_response(
            request,
            status_code=503,
            code="DATABASE_UNAVAILABLE",
            message="数据库暂不可用",
            retryable=True,
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception(
            "unexpected request failure",
            extra={"request_id": getattr(request.state, "request_id", "unknown")},
        )
        return _error_response(
            request,
            status_code=500,
            code="INTERNAL_ERROR",
            message="服务内部错误",
        )
