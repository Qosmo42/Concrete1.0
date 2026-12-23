"""Outbound HTTP execution with SSRF protection, timeouts and history recording."""

from __future__ import annotations

import base64
import json
import sqlite3
import time
from typing import Any
from urllib.parse import parse_qsl, urlencode

import httpx

from backend import __version__
from backend.core.database import utcnow
from backend.core.errors import (
    InvalidTargetError,
    RequestExecutionError,
    UnsafeTargetError,
    ValidationError,
)
from backend.core.security import mask_headers, mask_url, validate_target_url
from backend.models.entities import ExecutionResult, HeaderItem, RequestSpec
from backend.services import store
from backend.services.text import join_url, truncate_body

MAX_DISPLAY_BODY_CHARS = 400_000


def build_outbound(spec: RequestSpec) -> tuple[str, dict[str, str], bytes | None]:
    """Resolve a :class:`RequestSpec` into ``(url, headers, body_bytes)``.

    Shared by the executor and the code generator so generated clients send the
    exact same request the Request Builder would send.
    """
    url = join_url(spec.url, [q.model_dump() for q in spec.query if q.key.strip()])

    headers: dict[str, str] = {}
    for item in spec.headers:
        key = str(item.key).strip()
        if item.enabled and key:
            headers[key] = str(item.value)

    def has_header(name: str) -> bool:
        return any(existing.lower() == name.lower() for existing in headers)

    auth = spec.auth
    if auth.type == "bearer" and auth.token and not has_header("Authorization"):
        headers["Authorization"] = f"Bearer {auth.token}"
    elif auth.type == "basic" and (auth.username or auth.password):
        encoded = base64.b64encode(f"{auth.username}:{auth.password}".encode("utf-8")).decode("ascii")
        headers = {k: v for k, v in headers.items() if k.lower() != "authorization"}
        headers["Authorization"] = f"Basic {encoded}"
    elif auth.type == "api_key" and auth.api_key_name and auth.api_key_value:
        if auth.api_key_in == "query":
            url = join_url(url, [{"key": auth.api_key_name, "value": auth.api_key_value, "enabled": True}])
        else:
            headers[auth.api_key_name] = auth.api_key_value

    raw_body = spec.body or ""
    body_type = spec.body_type if raw_body.strip() else "none"
    content: bytes | None = None
    if spec.method == "HEAD" or body_type == "none":
        content = None
    elif body_type == "json":
        try:
            json.loads(raw_body)
        except ValueError as exc:
            raise ValidationError(f"The JSON body is not valid JSON: {exc}") from exc
        content = raw_body.encode("utf-8")
        if not has_header("Content-Type"):
            headers["Content-Type"] = "application/json"
    elif body_type == "form":
        text = raw_body.strip()
        pairs: list[tuple[str, str]] = []
        if text.startswith("{"):
            try:
                data = json.loads(text)
            except ValueError as exc:
                raise ValidationError(f"The form body is not valid JSON: {exc}") from exc
            if not isinstance(data, dict):
                raise ValidationError("A JSON form body must be an object of field names and values.")
            pairs = [
                (str(key), value if isinstance(value, str) else json.dumps(value))
                for key, value in data.items()
            ]
        else:
            source = text.lstrip("?").replace("\n", "&")
            if "=" not in source:
                raise ValidationError("Form bodies must look like key=value&key2=value2.")
            pairs = parse_qsl(source, keep_blank_values=True)
            if not pairs:
                raise ValidationError("Form bodies must look like key=value&key2=value2.")
        content = urlencode(pairs).encode("utf-8")
        if not has_header("Content-Type"):
            headers["Content-Type"] = "application/x-www-form-urlencoded"
    elif body_type == "raw":
        content = raw_body.encode("utf-8")

    return url, headers, content


def _decode_body(raw: bytes, content_type: str) -> str:
    charset = "utf-8"
    for part in (content_type or "").split(";")[1:]:
        if "=" in part:
            key, value = part.split("=", 1)
            if key.strip().lower() == "charset" and value.strip():
                charset = value.strip().strip("\"'")
    try:
        return raw.decode(charset, errors="replace")
    except LookupError:
        return raw.decode("utf-8", errors="replace")


def _maybe_json(text: str, content_type: str) -> Any:
    stripped = text.strip()
    if not stripped or stripped[0] not in "{[":
        return None
    if content_type and "json" not in content_type.lower() and "javascript" not in content_type.lower():
        # Some servers mislabel JSON; still try to parse object/array payloads.
        pass
    try:
        return json.loads(stripped)
    except ValueError:
        return None


def execute_request(
    spec: RequestSpec,
    *,
    allow_private: bool = False,
    timeout: float = 15.0,
    max_response_bytes: int = 2 * 1024 * 1024,
) -> ExecutionResult:
    """Execute a request once. Raises typed errors for blocked/failed targets."""
    url, headers, content = build_outbound(spec)
    validate_target_url(url, allow_private=allow_private)  # raises InvalidTargetError / UnsafeTargetError
    headers.setdefault("User-Agent", f"MYRIAD-APIXTRACT/{__version__}")
    timeout = max(1.0, min(float(timeout), 120.0))

    started = time.perf_counter()
    try:
        with httpx.Client(
            timeout=httpx.Timeout(timeout, connect=min(timeout, 10.0)),
            follow_redirects=False,
        ) as client:
            with client.stream(spec.method, url, headers=headers, content=content) as response:
                chunks: list[bytes] = []
                size = 0
                truncated = False
                if spec.method != "HEAD":
                    for chunk in response.iter_bytes():
                        if not chunk:
                            continue
                        remaining = max_response_bytes - size
                        if len(chunk) > remaining:
                            chunks.append(chunk[:remaining])
                            size += remaining
                            truncated = True
                            break
                        chunks.append(chunk)
                        size += len(chunk)
                duration_ms = (time.perf_counter() - started) * 1000
                raw = b"".join(chunks)
                content_type = response.headers.get("content-type", "")
                text = _decode_body(raw, content_type)
                if len(text) > MAX_DISPLAY_BODY_CHARS:
                    text = text[:MAX_DISPLAY_BODY_CHARS]
                    truncated = True
                response_headers = [
                    HeaderItem(key=key, value=value)
                    for key, value in response.headers.multi_items()
                ]
                return ExecutionResult(
                    method=spec.method,
                    url=mask_url(url),
                    status_code=int(response.status_code),
                    headers=[HeaderItem(**item) for item in mask_headers([h.model_dump() for h in response_headers])],
                    body=text,
                    json_body=_maybe_json(text, content_type),
                    content_type=content_type,
                    duration_ms=round(duration_ms, 2),
                    size_bytes=size,
                    truncated=truncated,
                    received_at=utcnow(),
                )
    except httpx.TimeoutException as exc:
        raise RequestExecutionError(
            f"Request timed out after {timeout:g}s.", status_code=504, code="timeout"
        ) from exc
    except httpx.HTTPError as exc:
        message = mask_url(str(exc)) or type(exc).__name__
        raise RequestExecutionError(f"Request failed: {message}") from exc
    except (httpx.InvalidURL, ValueError) as exc:
        raise InvalidTargetError(f"Invalid request URL: {mask_url(str(exc))}") from exc


def execute_and_record(
    conn: sqlite3.Connection,
    spec: RequestSpec,
    *,
    allow_private: bool,
    timeout: float,
    max_response_bytes: int,
) -> ExecutionResult:
    """Execute a request and persist a masked history entry (success or failure)."""
    snapshot = store.history_request_snapshot(spec)
    masked_url = mask_url(
        join_url(spec.url, [q.model_dump() for q in spec.query if q.key.strip()])
    )
    started = time.perf_counter()
    try:
        result = execute_request(
            spec,
            allow_private=allow_private,
            timeout=timeout,
            max_response_bytes=max_response_bytes,
        )
    except Exception as exc:
        duration_ms = (time.perf_counter() - started) * 1000
        message = getattr(exc, "message", None) or str(exc) or type(exc).__name__
        # Blocked requests are never sent and are not recorded as traffic.
        if not isinstance(exc, (InvalidTargetError, UnsafeTargetError)):
            store.insert_history(
                conn,
                method=spec.method,
                url=masked_url,
                request_snapshot=snapshot,
                status_code=None,
                duration_ms=duration_ms,
                size_bytes=0,
                response_headers=[],
                response_body="",
                response_content_type="",
                error=message,
            )
            conn.commit()
        raise

    history_id = store.insert_history(
        conn,
        method=spec.method,
        url=result.url,
        request_snapshot=snapshot,
        status_code=result.status_code,
        duration_ms=result.duration_ms,
        size_bytes=result.size_bytes,
        response_headers=[h.model_dump() for h in result.headers],
        response_body=result.body,
        response_content_type=result.content_type,
    )
    conn.commit()
    result.history_id = history_id
    return result
