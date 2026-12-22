from __future__ import annotations

import ipaddress
import os
from urllib.parse import urlsplit

import httpx

from app.core.config import Settings
from app.core.errors import AppError


def _require_loopback_url(value: str) -> str:
    parsed = urlsplit(value)
    if parsed.scheme not in {"http", "https"} or parsed.hostname is None:
        raise AppError(
            code="BOOT_SESSION_INVALID",
            message="Boot session API URL is invalid.",
            status_code=401,
        )
    try:
        is_loopback = ipaddress.ip_address(parsed.hostname).is_loopback
    except ValueError:
        is_loopback = parsed.hostname.lower() == "localhost"
    if not is_loopback:
        raise AppError(
            code="BOOT_SESSION_INVALID",
            message="Boot session API must use the local loopback interface.",
            status_code=401,
        )
    return value.rstrip("/")


async def exchange_worker_boot_credential(settings: Settings) -> str | None:
    if settings.runtime_mode != "usb_license":
        return None
    credential = os.environ.pop("KNOWLEDGE_BOOT_CREDENTIAL", "")
    if not credential:
        raise AppError(
            code="BOOT_SESSION_REQUIRED",
            message="A one-time worker boot credential is required.",
            status_code=401,
        )
    base_url = _require_loopback_url(settings.boot_session_api_url)
    try:
        async with httpx.AsyncClient(timeout=5.0, trust_env=False) as client:
            response = await client.post(
                f"{base_url}{settings.api_v1_prefix}/boot-sessions/exchange",
                json={"component": "worker", "credential": credential},
            )
    except httpx.HTTPError as exc:
        raise AppError(
            code="BOOT_SESSION_INVALID",
            message="Worker boot credential exchange failed.",
            status_code=401,
        ) from exc
    try:
        payload = response.json()
        session_token = payload["data"]["session_token"]
    except (KeyError, TypeError, ValueError) as exc:
        raise AppError(
            code="BOOT_SESSION_INVALID",
            message="Worker boot credential exchange failed.",
            status_code=401,
        ) from exc
    if not response.is_success or not isinstance(session_token, str):
        raise AppError(
            code="BOOT_SESSION_INVALID",
            message="Worker boot credential exchange failed.",
            status_code=401,
        )
    return session_token


async def send_worker_heartbeat(
    settings: Settings,
    *,
    boot_session_token: str | None,
) -> None:
    base_url = _require_loopback_url(settings.boot_session_api_url)
    headers = (
        {"X-Boot-Session": boot_session_token}
        if boot_session_token is not None
        else {}
    )
    try:
        async with httpx.AsyncClient(timeout=5.0, trust_env=False) as client:
            response = await client.post(
                f"{base_url}{settings.api_v1_prefix}/runtime/worker-heartbeat",
                headers=headers,
            )
    except httpx.HTTPError as exc:
        raise AppError(
            code="WORKER_HEARTBEAT_FAILED",
            message="Worker heartbeat failed.",
            status_code=503,
        ) from exc
    if not response.is_success:
        raise AppError(
            code="WORKER_HEARTBEAT_FAILED",
            message="Worker heartbeat failed.",
            status_code=503,
        )
