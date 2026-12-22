from __future__ import annotations

import hashlib
import re
import secrets
from datetime import UTC, datetime, timedelta

import sqlalchemy as sa
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from argon2.low_level import Type
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError
from app.models.dev_auth import DevSession, DevUser
from app.models.enums import Classification
from app.services.access import AccessContext, ActorRole

USERNAME_PATTERN = re.compile(r"^[a-z0-9][a-z0-9._-]{2,63}$")
PASSWORD_HASHER = PasswordHasher(
    time_cost=3,
    memory_cost=65_536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
    type=Type.ID,
)
_DUMMY_HASH = PASSWORD_HASHER.hash(secrets.token_urlsafe(32))


def normalize_username(value: str) -> str:
    username = value.strip().casefold()
    if not USERNAME_PATTERN.fullmatch(username):
        raise ValueError("username must contain 3-64 lowercase safe characters")
    return username


def validate_password(value: str) -> None:
    if len(value) < 12 or len(value) > 256:
        raise ValueError("password must contain 12-256 characters")


def hash_password(value: str) -> str:
    validate_password(value)
    return PASSWORD_HASHER.hash(value)


def _token_hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _auth_failed() -> AppError:
    return AppError(
        code="DEV_AUTH_FAILED",
        message="用户名或密码无效，或账号暂时不可用。",
        status_code=401,
    )


def _aware(value: datetime | None) -> datetime | None:
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)


class DevAuthService:
    async def login(
        self,
        session: AsyncSession,
        *,
        settings: Settings,
        username: str,
        password: str,
        now: datetime | None = None,
    ) -> tuple[DevUser, str, datetime]:
        if settings.runtime_mode != "dev_local" or settings.environment not in {
            "development",
            "test",
        }:
            raise AppError(
                code="DEV_AUTH_DISABLED",
                message="Local development authentication is unavailable.",
                status_code=404,
            )
        if settings.dev_vault_id is None:
            raise AppError(
                code="DEV_AUTH_CONFIGURATION_INVALID",
                message="Local development identity is not configured.",
                status_code=503,
            )
        checked_at = now or datetime.now(UTC)
        try:
            normalized = normalize_username(username)
        except ValueError:
            normalized = "invalid-user"
        user = await session.scalar(
            sa.select(DevUser).where(DevUser.username == normalized).with_for_update()
        )
        candidate_hash = user.password_hash if user is not None else _DUMMY_HASH
        valid_password = False
        try:
            valid_password = PASSWORD_HASHER.verify(candidate_hash, password)
        except (InvalidHashError, VerificationError, VerifyMismatchError):
            pass
        if (
            user is None
            or not user.enabled
            or (_aware(user.locked_until) is not None and _aware(user.locked_until) > checked_at)
            or not valid_password
        ):
            if user is not None and user.enabled and (
                _aware(user.locked_until) is None or _aware(user.locked_until) <= checked_at
            ):
                user.failed_attempts += 1
                if user.failed_attempts >= settings.dev_auth_max_failed_attempts:
                    user.locked_until = checked_at + timedelta(
                        seconds=settings.dev_auth_lock_seconds
                    )
                    user.failed_attempts = 0
                await session.commit()
            raise _auth_failed()

        user.failed_attempts = 0
        user.locked_until = None
        user.last_login_at = checked_at
        raw_token = secrets.token_urlsafe(48)
        expires_at = checked_at + timedelta(seconds=settings.dev_auth_session_ttl_seconds)
        session.add(
            DevSession(
                user_id=user.id,
                token_hash=_token_hash(raw_token),
                expires_at=expires_at,
            )
        )
        await session.commit()
        return user, raw_token, expires_at

    async def authenticate(
        self,
        session: AsyncSession,
        *,
        settings: Settings,
        token: str,
        request_id: str,
        now: datetime | None = None,
    ) -> AccessContext:
        checked_at = now or datetime.now(UTC)
        row = (
            await session.execute(
                sa.select(DevSession, DevUser)
                .join(DevUser, DevUser.id == DevSession.user_id)
                .where(
                    DevSession.token_hash == _token_hash(token),
                    DevSession.revoked_at.is_(None),
                    DevSession.expires_at > checked_at,
                    DevUser.enabled.is_(True),
                )
            )
        ).one_or_none()
        if row is None or settings.dev_vault_id is None:
            raise AppError(
                code="UNAUTHORIZED",
                message="登录会话无效或已过期。",
                status_code=401,
            )
        _, user = row
        return AccessContext(
            vault_id=settings.dev_vault_id,
            actor_id=user.id,
            actor_role=ActorRole(user.role),
            project_id=settings.dev_project_id,
            classification_ceiling=Classification(settings.dev_classification_ceiling),
            request_id=request_id,
        )

    async def logout(
        self,
        session: AsyncSession,
        *,
        token: str,
        now: datetime | None = None,
    ) -> None:
        record = await session.scalar(
            sa.select(DevSession).where(DevSession.token_hash == _token_hash(token))
        )
        if record is not None and record.revoked_at is None:
            record.revoked_at = now or datetime.now(UTC)
            await session.commit()


def extract_dev_session_token(*, authorization: str | None, cookie: str | None) -> str | None:
    prefix = "DevSession "
    if authorization and authorization.startswith(prefix):
        token = authorization[len(prefix) :]
        return token or None
    return cookie or None
