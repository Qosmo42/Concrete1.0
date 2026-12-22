from __future__ import annotations

import asyncio
import time
from datetime import UTC, datetime
from typing import Literal

import sqlalchemy as sa
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from app.api.dependencies import get_database, get_runtime_settings
from app.core.config import Settings
from app.core.errors import AppError, ServiceUnavailableError
from app.core.responses import COMMON_ERROR_RESPONSES, SuccessResponse, ok
from app.db.database import Database
from app.portable.diagnostics import run_portable_diagnostics
from app.portable.errors import PortableAuthorizationError
from app.portable.runtime import PortableRuntimeGuard
from app.release import MIGRATION_REVISION

router = APIRouter(tags=["system"])


class HealthData(BaseModel):
    status: Literal["ok"]
    database: Literal["ok"]
    checked_at: datetime


class LivenessData(BaseModel):
    status: Literal["ok"]


class VersionData(BaseModel):
    service: str
    version: str
    api_version: str
    build_sha: str
    environment: str


class RuntimeStatusData(BaseModel):
    process_status: Literal["running"]
    runtime_mode: Literal["usb_license", "dev_local"]
    authorized: bool
    business_ready: bool
    knowledge_vault_available: bool
    worker_available: bool
    mimo_asr_configured: bool
    mimo_llm_configured: bool
    mimo_tts_configured: bool
    digital_avatar_authorization_available: bool
    error_code: str | None
    checked_at: datetime


class WorkerHeartbeatData(BaseModel):
    accepted: Literal[True]


class RuntimeModeData(BaseModel):
    runtime_mode: Literal["usb_license", "dev_local"]
    portable_authorization_required: bool


class DiagnosticsData(BaseModel):
    status: str
    checked_at: str
    checks: list[dict[str, str | None]]


@router.get(
    "/health",
    response_model=SuccessResponse[HealthData],
    responses=COMMON_ERROR_RESPONSES,
    summary="数据库就绪检查",
)
async def health(
    request: Request,
    database: Database = Depends(get_database),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[HealthData]:
    try:
        healthy = await asyncio.wait_for(
            database.ping(),
            timeout=settings.database_health_timeout_seconds,
        )
    except TimeoutError:
        healthy = False
    if not healthy:
        raise ServiceUnavailableError(
            code="DATABASE_UNAVAILABLE",
            message="数据库就绪检查失败",
        )
    return ok(
        request,
        HealthData(
            status="ok",
            database="ok",
            checked_at=datetime.now(UTC),
        ),
    )


@router.get(
    "/ready",
    response_model=SuccessResponse[HealthData],
    responses=COMMON_ERROR_RESPONSES,
    summary="Database readiness check",
)
async def readiness(
    request: Request,
    database: Database = Depends(get_database),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[HealthData]:
    guard: PortableRuntimeGuard = request.app.state.portable_guard
    snapshot = guard.snapshot
    if settings.runtime_mode == "usb_license" and not snapshot.authorized:
        try:
            await asyncio.to_thread(guard.validate_now)
            guard.apply_storage_paths()
            snapshot = guard.snapshot
        except PortableAuthorizationError as exc:
            error = exc
        else:
            error = None
        if error is not None:
            raise ServiceUnavailableError(code=error.code, message=error.safe_message)
    worker_session_ready = request.app.state.boot_sessions.has_active_session("worker")
    if settings.runtime_mode == "usb_license" and not worker_session_ready:
        raise AppError(
            code="BOOT_SESSION_REQUIRED",
            message="Worker boot session has not been established.",
            status_code=503,
            retryable=True,
        )
    if settings.environment in {"staging", "production"}:
        async with database.session() as session:
            revision = await session.scalar(
                sa.text("SELECT version_num FROM alembic_version")
            )
        if revision != MIGRATION_REVISION:
            raise ServiceUnavailableError(
                code="DATABASE_MIGRATION_REQUIRED",
                message="The database migration revision does not match this release.",
            )
    return await health(request, database, settings)


@router.get(
    "/health/live",
    response_model=SuccessResponse[LivenessData],
    summary="进程存活检查",
)
async def liveness(request: Request) -> SuccessResponse[LivenessData]:
    return ok(request, LivenessData(status="ok"))


@router.post(
    "/api/v1/runtime/worker-heartbeat",
    response_model=SuccessResponse[WorkerHeartbeatData],
    summary="Record a loopback worker liveness heartbeat",
)
async def worker_heartbeat(
    request: Request,
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[WorkerHeartbeatData]:
    if settings.runtime_mode == "usb_license":
        request.app.state.boot_sessions.validate_session(
            request.headers.get("X-Boot-Session"),
            component="worker",
        )
    request.app.state.worker_last_heartbeat_monotonic = time.monotonic()
    return ok(request, WorkerHeartbeatData(accepted=True))


@router.get(
    "/api/v1/runtime/status",
    response_model=SuccessResponse[RuntimeStatusData],
    summary="Report process and portable authorization state",
)
async def runtime_status(
    request: Request,
    database: Database = Depends(get_database),
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[RuntimeStatusData]:
    guard: PortableRuntimeGuard = request.app.state.portable_guard
    if settings.runtime_mode == "usb_license" and not guard.snapshot.authorized:
        try:
            await asyncio.to_thread(guard.validate_now)
            guard.apply_storage_paths()
        except PortableAuthorizationError:
            pass
    snapshot = guard.snapshot
    worker_last_heartbeat = getattr(
        request.app.state,
        "worker_last_heartbeat_monotonic",
        None,
    )
    worker_heartbeat_fresh = bool(
        isinstance(worker_last_heartbeat, (int, float))
        and time.monotonic() - worker_last_heartbeat
        <= max(10.0, settings.worker_poll_interval_seconds * 3.0)
    )
    worker_ready = bool(
        worker_heartbeat_fresh
        and (
            settings.runtime_mode != "usb_license"
            or request.app.state.boot_sessions.has_active_session("worker")
        )
    )
    try:
        knowledge_vault_available = await asyncio.wait_for(
            database.ping(), timeout=settings.database_health_timeout_seconds
        )
    except TimeoutError:
        knowledge_vault_available = False
    mimo_asr_configured = bool(
        settings.asr_provider in {"mimo_asr", "xiaomi_mimo"}
        and settings.asr_endpoint
        and settings.effective_mimo_api_key
        and settings.asr_model
    )
    mimo_llm_configured = bool(
        settings.model_provider == "xiaomi_mimo"
        and settings.model_base_url
        and settings.effective_mimo_api_key
        and settings.chat_model
    )
    mimo_tts_configured = bool(
        settings.tts_provider in {"mimo_tts", "xiaomi_mimo"}
        and settings.tts_endpoint
        and settings.effective_tts_api_key
        and settings.tts_model
        and settings.tts_format == "wav"
    )
    digital_avatar_authorization_available = bool(
        snapshot.authorized and knowledge_vault_available
    )
    business_ready = bool(
        snapshot.authorized and worker_ready and knowledge_vault_available
    )
    return ok(
        request,
        RuntimeStatusData(
            process_status="running",
            runtime_mode=settings.runtime_mode,
            authorized=snapshot.authorized,
            business_ready=business_ready,
            knowledge_vault_available=knowledge_vault_available,
            worker_available=worker_ready,
            mimo_asr_configured=mimo_asr_configured,
            mimo_llm_configured=mimo_llm_configured,
            mimo_tts_configured=mimo_tts_configured,
            digital_avatar_authorization_available=(
                digital_avatar_authorization_available
            ),
            error_code=snapshot.error_code,
            checked_at=snapshot.checked_at,
        ),
    )


@router.get(
    "/api/v1/runtime/mode",
    response_model=SuccessResponse[RuntimeModeData],
    summary="Return the safe client startup mode",
)
async def runtime_mode(
    request: Request,
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[RuntimeModeData]:
    return ok(
        request,
        RuntimeModeData(
            runtime_mode=settings.runtime_mode,
            portable_authorization_required=settings.runtime_mode == "usb_license",
        ),
    )


@router.get(
    "/api/v1/diagnostics",
    response_model=SuccessResponse[DiagnosticsData],
    summary="Run redacted portable diagnostics",
)
async def diagnostics(
    request: Request,
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[DiagnosticsData]:
    report = await run_portable_diagnostics(
        settings=settings,
        guard=request.app.state.portable_guard,
        check_database=False,
    )
    return ok(request, DiagnosticsData.model_validate(report.as_dict()))


@router.get(
    "/version",
    response_model=SuccessResponse[VersionData],
    summary="服务版本",
)
async def version(
    request: Request,
    settings: Settings = Depends(get_runtime_settings),
) -> SuccessResponse[VersionData]:
    return ok(
        request,
        VersionData(
            service=settings.app_name,
            version=settings.app_version,
            api_version="v1",
            build_sha=settings.build_sha,
            environment=settings.environment,
        ),
    )
