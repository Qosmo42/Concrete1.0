from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

import sqlalchemy as sa
from fastapi import FastAPI

from app.api.router import api_router
from app.api.routes.boot import router as boot_router
from app.api.routes.dev_auth import router as dev_auth_router
from app.api.routes.system import router as system_router
from app.asr import AsrProvider, build_asr_provider
from app.boot.sessions import BootSessionManager
from app.core.config import Settings, get_settings
from app.core.middleware import (
    BootSessionMiddleware,
    LoopbackRuntimeMiddleware,
    PortableAuthorizationMiddleware,
    RequestIdMiddleware,
    install_exception_handlers,
)
from app.core.security import install_sensitive_log_filters
from app.db.database import Database
from app.models.dev_auth import DevSession
from app.portable.errors import PortableAuthorizationError
from app.portable.runtime import PortableRuntimeGuard, build_runtime_guard
from app.services.digital_avatar_auth import DigitalAvatarTokenManager
from app.services.model_gateway import ModelGateway, build_model_gateway
from app.tts import TtsProvider, build_tts_provider

OPENAPI_TAGS = [
    {"name": "audio-files", "description": "会议音频直传、校验、存储与转写触发"},
    {"name": "system", "description": "存活、就绪与版本信息"},
    {"name": "meetings", "description": "会议元数据与聚合状态"},
    {"name": "people", "description": "Project-scoped people and meeting appearances"},
    {
        "name": "uploads",
        "description": "密文分片登记、完整性校验与不可变清单冻结",
    },
    {"name": "processing-tasks", "description": "PostgreSQL Job 与 Worker 租约"},
    {"name": "results", "description": "加密结果引用、来源与人工确认"},
    {
        "name": "knowledge",
        "description": "权限前置的向量检索与临时最小上下文问答",
    },
]


def _build_database(settings: Settings) -> Database:
    options: dict[str, object] = {}
    if not settings.is_sqlite:
        options.update(
            pool_size=settings.database_pool_size,
            max_overflow=settings.database_max_overflow,
        )
    return Database(
        settings.database_url,
        echo=settings.database_echo,
        **options,
    )


def create_app(
    settings: Settings | None = None,
    *,
    database: Database | None = None,
    model_gateway: ModelGateway | None = None,
    asr_provider: AsrProvider | None = None,
    tts_provider: TtsProvider | None = None,
    portable_guard: PortableRuntimeGuard | None = None,
) -> FastAPI:
    runtime_settings = settings or get_settings()
    runtime_database = database or _build_database(runtime_settings)
    runtime_gateway = model_gateway or build_model_gateway(runtime_settings)
    runtime_asr_provider = asr_provider or build_asr_provider(runtime_settings)
    runtime_tts_provider = tts_provider or build_tts_provider(runtime_settings)
    runtime_portable_guard = portable_guard or build_runtime_guard(runtime_settings)
    install_sensitive_log_filters()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        recheck_task: asyncio.Task[None] | None = None
        if runtime_settings.runtime_mode == "usb_license":
            try:
                await asyncio.to_thread(runtime_portable_guard.validate_now)
                runtime_portable_guard.apply_storage_paths()
            except PortableAuthorizationError:
                pass

            async def recheck_portable_authorization() -> None:
                while True:
                    await asyncio.sleep(runtime_settings.usb_recheck_interval_seconds)
                    try:
                        await asyncio.to_thread(runtime_portable_guard.validate_now)
                        runtime_portable_guard.apply_storage_paths()
                    except PortableAuthorizationError:
                        app.state.digital_avatar_tokens.invalidate_all()
                        continue

            recheck_task = asyncio.create_task(recheck_portable_authorization())
        if runtime_settings.auto_create_schema:
            await runtime_database.create_all()
        if runtime_settings.runtime_mode == "dev_local" and runtime_settings.environment in {
            "development",
            "test",
        }:
            # Development sessions are deliberately process-scoped. Revoking
            # every persisted session during startup prevents a cookie issued
            # by an older API process from surviving a restart.
            async with runtime_database.transaction() as session:
                await session.execute(
                    sa.update(DevSession)
                    .where(DevSession.revoked_at.is_(None))
                    .values(revoked_at=datetime.now(UTC))
                )
        try:
            yield
        finally:
            if recheck_task is not None:
                recheck_task.cancel()
                await asyncio.gather(recheck_task, return_exceptions=True)
            await runtime_database.dispose()

    application = FastAPI(
        title=runtime_settings.app_name,
        version=runtime_settings.app_version,
        description=(
            "个人知识库的内部 AI 处理与控制 API 初稿。"
            "服务遵循原始证据不可变、权限先于检索/回答、PostgreSQL 不保存知识明文的边界。"
        ),
        openapi_tags=OPENAPI_TAGS,
        openapi_url="/openapi.json",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )
    application.state.settings = runtime_settings
    application.state.database = runtime_database
    application.state.model_gateway = runtime_gateway
    application.state.asr_provider = runtime_asr_provider
    application.state.tts_provider = runtime_tts_provider
    application.state.portable_guard = runtime_portable_guard
    application.state.boot_sessions = BootSessionManager(
        credential_ttl_seconds=runtime_settings.boot_credential_ttl_seconds,
        session_ttl_seconds=runtime_settings.boot_session_ttl_seconds,
    )
    application.state.digital_avatar_tokens = DigitalAvatarTokenManager()
    application.state.worker_last_heartbeat_monotonic = None
    application.add_middleware(BootSessionMiddleware)
    application.add_middleware(PortableAuthorizationMiddleware)
    application.add_middleware(LoopbackRuntimeMiddleware)
    application.add_middleware(RequestIdMiddleware)
    install_exception_handlers(application)
    application.include_router(system_router)
    application.include_router(boot_router, prefix=runtime_settings.api_v1_prefix)
    if runtime_settings.runtime_mode == "dev_local" and runtime_settings.environment in {
        "development",
        "test",
    }:
        application.include_router(
            dev_auth_router,
            prefix=runtime_settings.api_v1_prefix,
        )
    application.include_router(
        api_router,
        prefix=runtime_settings.api_v1_prefix,
    )
    return application


app = create_app()
