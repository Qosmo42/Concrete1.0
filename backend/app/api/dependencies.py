from __future__ import annotations

import re
from collections.abc import AsyncIterator
from uuid import NAMESPACE_URL, UUID, uuid5

from fastapi import Cookie, Depends, Header, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.asr.base import AsrProvider
from app.core.config import Settings
from app.core.errors import AppError, PermissionDeniedError
from app.db.database import Database
from app.models.enums import Classification
from app.services.access import AccessContext, ActorRole
from app.services.authorization import AuthorizationService
from app.services.dev_auth import DevAuthService, extract_dev_session_token
from app.services.digital_avatar_auth import DigitalAvatarClaims
from app.services.model_gateway import ModelGateway

_IDEMPOTENCY_KEY = re.compile(r"^[A-Za-z0-9._:-]{8,255}$")


def get_database(request: Request) -> Database:
    return request.app.state.database


def get_runtime_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_model_gateway(request: Request) -> ModelGateway:
    return request.app.state.model_gateway


def get_asr_provider(request: Request) -> AsrProvider | None:
    return request.app.state.asr_provider


async def get_session(
    database: Database = Depends(get_database),
) -> AsyncIterator[AsyncSession]:
    async with database.session() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise


def _parse_uuid(value: str | None, *, header_name: str, required: bool) -> UUID | None:
    if value is None:
        if required:
            raise AppError(
                code="UNAUTHORIZED",
                message=f"缺少 {header_name} 身份头",
                status_code=401,
            )
        return None
    try:
        return UUID(value)
    except ValueError as exc:
        raise AppError(
            code="UNAUTHORIZED",
            message=f"{header_name} 格式无效",
            status_code=401,
        ) from exc


async def get_access_context(
    request: Request,
    vault_id_raw: str | None = Header(default=None, alias="X-Vault-ID"),
    actor_id_raw: str | None = Header(default=None, alias="X-Actor-ID"),
    actor_role_raw: str | None = Header(default=None, alias="X-Actor-Role"),
    project_id_raw: str | None = Header(default=None, alias="X-Project-ID"),
    ceiling_raw: str | None = Header(
        default=None,
        alias="X-Classification-Ceiling",
    ),
    authorization: str | None = Header(default=None, alias="Authorization"),
    dev_cookie: str | None = Cookie(default=None, alias="knowledge_dev_session"),
    session: AsyncSession = Depends(get_session),
) -> AccessContext:
    settings = request.app.state.settings
    avatar_prefix = "AvatarToken "
    if authorization and authorization.startswith(avatar_prefix):
        if not request.url.path.startswith(f"{settings.api_v1_prefix}/voice-qa"):
            raise AppError(
                code="DIGITAL_AVATAR_SCOPE_DENIED",
                message="The digital avatar token can only call Voice QA endpoints.",
                status_code=403,
            )
        raw_token = authorization[len(avatar_prefix) :]
        if not raw_token:
            raise AppError(
                code="DIGITAL_AVATAR_TOKEN_INVALID",
                message="The digital avatar authorization is invalid or expired.",
                status_code=401,
            )
        claims: DigitalAvatarClaims = request.app.state.digital_avatar_tokens.authenticate(
            raw_token
        )
        try:
            profile = await AuthorizationService().revalidate_session_profile(
                session,
                context=claims.original_context(request.state.request_id),
                profile_id=claims.authorization_profile_id,
                expected_version=claims.authorization_profile_version,
            )
        except AppError:
            request.app.state.digital_avatar_tokens.revoke(claims)
            raise
        if profile.project_id != claims.project_id:
            request.app.state.digital_avatar_tokens.revoke(claims)
            raise AppError(
                code="DIGITAL_AVATAR_SCOPE_INVALID",
                message="The digital avatar project authorization is invalid.",
                status_code=403,
            )
        request.state.digital_avatar_claims = claims
        return claims.restricted_context(request.state.request_id)
    if settings.runtime_mode == "usb_license":
        component = request.app.state.boot_sessions.validate_session(
            request.headers.get("X-Boot-Session")
        )
        snapshot = request.app.state.portable_guard.snapshot
        if snapshot.vault_id is None or snapshot.device_id is None:
            raise AppError(
                code="UNAUTHORIZED",
                message="Licensed device identity is unavailable.",
                status_code=401,
            )
        actor_role = ActorRole.WORKER if component == "worker" else ActorRole.OWNER
        actor_id = uuid5(
            NAMESPACE_URL,
            f"knowledge-vault:{snapshot.device_id}:{component}",
        )
        return AccessContext(
            vault_id=UUID(snapshot.vault_id),
            actor_id=actor_id,
            actor_role=actor_role,
            project_id=None,
            classification_ceiling=Classification.L3,
            request_id=request.state.request_id,
        )
    if settings.runtime_mode == "dev_local":
        token = extract_dev_session_token(
            authorization=authorization,
            cookie=dev_cookie,
        )
        if token is not None:
            return await DevAuthService().authenticate(
                session,
                settings=settings,
                token=token,
                request_id=request.state.request_id,
            )
        if settings.dev_auth_require_session:
            raise AppError(
                code="UNAUTHORIZED",
                message="请先登录本地开发账号。",
                status_code=401,
            )
    vault_id = _parse_uuid(vault_id_raw, header_name="X-Vault-ID", required=True)
    actor_id = _parse_uuid(actor_id_raw, header_name="X-Actor-ID", required=True)
    project_id = _parse_uuid(
        project_id_raw,
        header_name="X-Project-ID",
        required=False,
    )
    try:
        actor_role = ActorRole(actor_role_raw or "")
    except ValueError as exc:
        raise AppError(
            code="UNAUTHORIZED",
            message="X-Actor-Role 缺失或无效",
            status_code=401,
        ) from exc
    try:
        ceiling = Classification(ceiling_raw or "L0")
    except ValueError as exc:
        raise AppError(
            code="UNAUTHORIZED",
            message="X-Classification-Ceiling 无效",
            status_code=401,
        ) from exc
    assert vault_id is not None
    assert actor_id is not None
    return AccessContext(
        vault_id=vault_id,
        actor_id=actor_id,
        actor_role=actor_role,
        project_id=project_id,
        classification_ceiling=ceiling,
        request_id=request.state.request_id,
    )


def require_privileged_context(
    context: AccessContext = Depends(get_access_context),
) -> AccessContext:
    if context.actor_role not in {ActorRole.OWNER, ActorRole.SERVICE}:
        raise PermissionDeniedError("该操作仅允许主人或受信任控制服务执行")
    return context


def require_owner_context(
    context: AccessContext = Depends(get_access_context),
) -> AccessContext:
    if context.actor_role != ActorRole.OWNER:
        raise PermissionDeniedError("该操作必须由主人身份明确确认")
    return context


def require_worker_context(
    context: AccessContext = Depends(get_access_context),
) -> AccessContext:
    if context.actor_role not in {ActorRole.WORKER, ActorRole.SERVICE}:
        raise PermissionDeniedError("该操作仅允许 Worker 或受信任控制服务执行")
    return context


def require_index_writer_context(
    context: AccessContext = Depends(get_access_context),
) -> AccessContext:
    if context.actor_role not in {ActorRole.OWNER, ActorRole.WORKER, ActorRole.SERVICE}:
        raise PermissionDeniedError("该操作没有索引写入权限")
    return context


def require_idempotency_key(
    value: str = Header(
        alias="Idempotency-Key",
        min_length=8,
        max_length=255,
        pattern=r"^[A-Za-z0-9._:-]{8,255}$",
    ),
) -> str:
    if not _IDEMPOTENCY_KEY.fullmatch(value):
        raise AppError(
            code="INVALID_IDEMPOTENCY_KEY",
            message="Idempotency-Key 必须为 8-255 位安全字符",
            status_code=400,
        )
    return value


def require_worker_id(
    value: str | None = Header(default=None, alias="X-Worker-ID"),
) -> str:
    if value is None or not _IDEMPOTENCY_KEY.fullmatch(value):
        raise AppError(
            code="UNAUTHORIZED",
            message="X-Worker-ID 缺失或无效",
            status_code=401,
        )
    return value
