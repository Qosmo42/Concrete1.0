"""FastAPI application entry point (``uv run fastapi dev app/main.py``).

All routes live under ``/api``; CORS is handler-managed via
``ALLOWED_ORIGINS`` and stamped on every response including 422/404/500 and the
explicit ``OPTIONS /{proxy+}`` preflight route. Error bodies are always
``{field?, code, message}`` with no tracebacks or secrets.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.cors import HandlerCORSMiddleware
from app.api.errors import ApiError
from app.api.routes import router as api_router
from app.engine import ENGINE_VERSION

logger = logging.getLogger("fogmode.api")


def _validation_field(exc: RequestValidationError) -> str:
    errors = exc.errors()
    if not errors:
        return "body"
    loc = list(errors[0].get("loc") or ())
    parts = [str(part) for part in loc if isinstance(part, (str, int))]
    if not parts:
        return "body"
    if parts[0] in ("body", "query", "path", "header") and len(parts) > 1:
        return ".".join(parts[1:])
    return parts[0]


def _error_response(status_code: int, body: dict[str, Any]) -> JSONResponse:
    return JSONResponse(status_code=status_code, content=body)


def create_app() -> FastAPI:
    app = FastAPI(
        title="Fog Mode API",
        version=ENGINE_VERSION,
        description=(
            "Connection-risk companion for two-leg Indian Railways winter journeys. "
            "Decision aid, not a guarantee; replay/demo data is synthetic."
        ),
        docs_url="/docs",
        redoc_url=None,
        openapi_url="/openapi.json",
    )
    app.add_middleware(HandlerCORSMiddleware)

    @app.exception_handler(ApiError)
    async def _handle_api_error(request: Request, exc: ApiError) -> JSONResponse:
        return _error_response(exc.status_code, exc.body())

    @app.exception_handler(RequestValidationError)
    async def _handle_validation(request: Request, exc: RequestValidationError) -> JSONResponse:
        errors = exc.errors()
        first_type = str(errors[0].get("type")) if errors else ""
        if first_type == "json_invalid":
            return _error_response(
                422,
                {
                    "field": "body",
                    "code": "INVALID_JSON",
                    "message": "Request body must be valid JSON.",
                },
            )
        message = "Invalid request."
        if errors:
            raw = errors[0].get("msg")
            if isinstance(raw, str) and raw:
                message = raw
        return _error_response(
            422,
            {
                "field": _validation_field(exc),
                "code": "VALIDATION_ERROR",
                "message": message,
            },
        )

    @app.exception_handler(StarletteHTTPException)
    async def _handle_http(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        status_code = int(exc.status_code)
        if status_code == 404:
            return _error_response(404, {"code": "NOT_FOUND", "message": "Not found."})
        if status_code == 405:
            return _error_response(
                405, {"code": "METHOD_NOT_ALLOWED", "message": "Method not allowed."}
            )
        detail = exc.detail if isinstance(exc.detail, str) and exc.detail else "Request failed."
        return _error_response(status_code, {"code": f"HTTP_{status_code}", "message": detail})

    @app.exception_handler(Exception)
    async def _handle_unexpected(request: Request, exc: Exception) -> JSONResponse:
        logger.error("unhandled error: %s", type(exc).__name__)
        return _error_response(500, {"code": "INTERNAL", "message": "Internal server error."})

    app.include_router(api_router)
    # OPTIONS /{proxy+} preflight is answered by HandlerCORSMiddleware (204 + CORS headers);
    # a catch-all route here would turn unknown paths' 404s into 405s.
    return app


app = create_app()


__all__ = ["app", "create_app"]
