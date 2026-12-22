"""Handler-managed CORS.

API Gateway HTTP API has no CorsConfiguration in infra/template.yaml; this pure
ASGI middleware stamps CORS headers on every HTTP response (200, 204 preflight,
403, 404, 422, 500 ...). ``ALLOWED_ORIGINS`` is a comma-separated list; ``*``
(the default) allows any origin. With a locked list the request's ``Origin`` is
echoed only when it matches (plus ``Vary: Origin``); disallowed origins get no
``Access-Control-Allow-Origin`` header. Nothing sensitive is exposed
(no ``Access-Control-Allow-Credentials``, no ``Access-Control-Expose-Headers``).

It also turns an unhandled application exception into a clean 500
``{code: "INTERNAL", message}`` JSON response (no traceback or secret in the
body, only the exception class in logs) that still carries CORS headers —
Starlette's outer ``ServerErrorMiddleware`` sits outside user middleware, so
relying on it alone would drop CORS on 500s.
"""

from __future__ import annotations

import json
import logging

from app import config

logger = logging.getLogger("fogmode.api")

ALLOW_METHODS = "GET, POST, DELETE, OPTIONS"
ALLOW_HEADERS = "Content-Type, *"
MAX_AGE = "600"

_CORS_HEADER_NAMES = {
    b"access-control-allow-origin",
    b"access-control-allow-methods",
    b"access-control-allow-headers",
    b"access-control-max-age",
    b"vary",
}


def resolve_origin(origin: str | None) -> tuple[str | None, bool]:
    """Return ``(allow_origin_header_value, add_vary_origin)``."""
    allowed = config.allowed_origins()
    if "*" in allowed:
        return "*", False
    if origin and origin in allowed:
        return origin, True
    if not origin and allowed:
        # Non-browser clients (curl/tests) still see the CORS contract for the first allowed origin.
        return allowed[0], True
    return None, True


def _request_origin(scope: dict) -> str | None:
    for key, value in scope.get("headers", []):
        if key.lower() == b"origin":
            try:
                return value.decode("latin-1")
            except UnicodeDecodeError:  # pragma: no cover - defensive
                return None
    return None


class HandlerCORSMiddleware:
    """Pure ASGI middleware adding CORS headers to every response including errors."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        allow_origin, vary = resolve_origin(_request_origin(scope))
        response_started = False

        async def send_with_cors(message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
                headers = [
                    (key, value)
                    for key, value in message.get("headers", [])
                    if key.lower() not in _CORS_HEADER_NAMES
                ]
                if allow_origin is not None:
                    headers.append(
                        (b"access-control-allow-origin", allow_origin.encode("latin-1"))
                    )
                headers.append((b"access-control-allow-methods", ALLOW_METHODS.encode("latin-1")))
                headers.append((b"access-control-allow-headers", ALLOW_HEADERS.encode("latin-1")))
                headers.append((b"access-control-max-age", MAX_AGE.encode("latin-1")))
                if vary:
                    headers.append((b"vary", b"Origin"))
                message = {**message, "headers": headers}
            await send(message)

        # CORS preflight: the HTTP API routes OPTIONS /{proxy+} to this handler, so answer
        # every preflight here with 204 + CORS headers (never reaches the router).
        if str(scope.get("method", "")).upper() == "OPTIONS":
            await send_with_cors({"type": "http.response.start", "status": 204, "headers": []})
            await send_with_cors({"type": "http.response.body", "body": b""})
            return

        try:
            await self.app(scope, receive, send_with_cors)
        except Exception as exc:
            logger.error("unhandled error: %s", type(exc).__name__)
            if response_started:
                raise
            body = json.dumps(
                {"code": "INTERNAL", "message": "Internal server error."}
            ).encode("utf-8")
            await send_with_cors(
                {
                    "type": "http.response.start",
                    "status": 500,
                    "headers": [
                        (b"content-type", b"application/json"),
                        (b"content-length", str(len(body)).encode("latin-1")),
                    ],
                }
            )
            await send_with_cors({"type": "http.response.body", "body": body})


__all__ = ["ALLOW_HEADERS", "ALLOW_METHODS", "HandlerCORSMiddleware", "resolve_origin"]
