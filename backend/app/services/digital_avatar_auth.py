from __future__ import annotations

import hashlib
import secrets
import threading
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from uuid import UUID

from app.core.errors import AppError
from app.models.enums import Classification
from app.services.access import AccessContext, ActorRole


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _invalid_token() -> AppError:
    return AppError(
        code="DIGITAL_AVATAR_TOKEN_INVALID",
        message="The digital avatar authorization is invalid or expired.",
        status_code=401,
    )


def _expired_token() -> AppError:
    return AppError(
        code="DIGITAL_AVATAR_TOKEN_EXPIRED",
        message="The digital avatar authorization has expired.",
        status_code=401,
    )


@dataclass(slots=True)
class DigitalAvatarClaims:
    token_digest: str
    vault_id: UUID
    actor_id: UUID
    actor_role: ActorRole
    project_id: UUID
    authorization_profile_id: UUID
    authorization_profile_version: int
    classification_ceiling: Classification
    runtime_id: UUID | None
    issued_at: datetime
    expires_at: datetime
    expires_at_monotonic: float
    refresh_until_monotonic: float
    voice_session_ids: set[UUID] = field(default_factory=set)

    def original_context(self, request_id: str) -> AccessContext:
        return AccessContext(
            vault_id=self.vault_id,
            actor_id=self.actor_id,
            actor_role=self.actor_role,
            project_id=self.project_id,
            classification_ceiling=self.classification_ceiling,
            request_id=request_id,
        )

    def restricted_context(self, request_id: str) -> AccessContext:
        # The endpoint allow-list is the primary capability boundary.  SERVICE
        # preserves the profile's L2/L3 ceiling while the route layer binds all
        # sessions and turns to this token's single configured project.
        return AccessContext(
            vault_id=self.vault_id,
            actor_id=self.actor_id,
            actor_role=ActorRole.SERVICE,
            project_id=self.project_id,
            classification_ceiling=self.classification_ceiling,
            request_id=request_id,
        )


@dataclass(frozen=True, slots=True)
class _Grant:
    vault_id: UUID
    actor_id: UUID
    actor_role: ActorRole
    project_id: UUID
    authorization_profile_id: UUID
    authorization_profile_version: int
    classification_ceiling: Classification
    runtime_id: UUID | None
    issued_at: datetime
    expires_at: datetime
    expires_at_monotonic: float
    refresh_grace_seconds: int
    voice_session_ids: frozenset[UUID] = frozenset()


class DigitalAvatarTokenManager:
    """Process-local, hashed capability storage for the digital avatar bridge."""

    def __init__(self) -> None:
        self._grants: dict[str, _Grant] = {}
        self._tokens: dict[str, DigitalAvatarClaims] = {}
        self._runtime_grants: dict[UUID, str] = {}
        self._runtime_tokens: dict[UUID, str] = {}
        self._lock = threading.Lock()

    def issue_grant(
        self,
        *,
        context: AccessContext,
        project_id: UUID,
        authorization_profile_id: UUID,
        authorization_profile_version: int,
        classification_ceiling: Classification,
        ttl_seconds: int,
        runtime_id: UUID | None = None,
        refresh_grace_seconds: int = 120,
    ) -> tuple[str, int]:
        credential = secrets.token_urlsafe(48)
        now = datetime.now(UTC)
        expires_at_monotonic = time.monotonic() + ttl_seconds
        grant = _Grant(
            vault_id=context.vault_id,
            actor_id=context.actor_id,
            actor_role=context.actor_role,
            project_id=project_id,
            authorization_profile_id=authorization_profile_id,
            authorization_profile_version=authorization_profile_version,
            classification_ceiling=classification_ceiling,
            runtime_id=runtime_id,
            issued_at=now,
            expires_at=now + timedelta(seconds=ttl_seconds),
            expires_at_monotonic=expires_at_monotonic,
            refresh_grace_seconds=refresh_grace_seconds,
        )
        with self._lock:
            self._purge_locked()
            credential_digest = _digest(credential)
            if runtime_id is not None and (
                runtime_id in self._runtime_grants
                or runtime_id in self._runtime_tokens
            ):
                raise AppError(
                    code="DIGITAL_AVATAR_RUNTIME_CONFLICT",
                    message="The digital avatar runtime already has an authorization.",
                    status_code=409,
                )
            self._grants[credential_digest] = grant
            if runtime_id is not None:
                self._runtime_grants[runtime_id] = credential_digest
        return credential, ttl_seconds

    def exchange(self, credential: str, *, ttl_seconds: int) -> tuple[str, DigitalAvatarClaims]:
        grant_digest = _digest(credential)
        with self._lock:
            self._purge_locked()
            grant = self._grants.pop(grant_digest, None)
            if grant is None or grant.expires_at_monotonic <= time.monotonic():
                raise AppError(
                    code="DIGITAL_AVATAR_GRANT_INVALID",
                    message="The one-time digital avatar credential is invalid or expired.",
                    status_code=401,
                )
            if grant.runtime_id is not None:
                current_grant = self._runtime_grants.get(grant.runtime_id)
                if current_grant != grant_digest:
                    raise AppError(
                        code="DIGITAL_AVATAR_GRANT_INVALID",
                        message="The one-time digital avatar credential is invalid or expired.",
                        status_code=401,
                    )
                self._runtime_grants.pop(grant.runtime_id, None)
            token = secrets.token_urlsafe(48)
            token_digest = _digest(token)
            issued_at = datetime.now(UTC)
            claims = DigitalAvatarClaims(
                token_digest=token_digest,
                vault_id=grant.vault_id,
                actor_id=grant.actor_id,
                actor_role=grant.actor_role,
                project_id=grant.project_id,
                authorization_profile_id=grant.authorization_profile_id,
                authorization_profile_version=grant.authorization_profile_version,
                classification_ceiling=grant.classification_ceiling,
                runtime_id=grant.runtime_id,
                issued_at=issued_at,
                expires_at=issued_at + timedelta(seconds=ttl_seconds),
                expires_at_monotonic=time.monotonic() + ttl_seconds,
                refresh_until_monotonic=(
                    time.monotonic() + ttl_seconds + grant.refresh_grace_seconds
                ),
                voice_session_ids=set(grant.voice_session_ids),
            )
            self._tokens[token_digest] = claims
            if grant.runtime_id is not None:
                previous_digest = self._runtime_tokens.get(grant.runtime_id)
                if previous_digest is not None:
                    self._tokens.pop(previous_digest, None)
                self._runtime_tokens[grant.runtime_id] = token_digest
        return token, claims

    def authenticate(self, token: str) -> DigitalAvatarClaims:
        token_digest = _digest(token)
        with self._lock:
            self._purge_locked()
            claims = self._tokens.get(token_digest)
            if claims is None:
                raise _invalid_token()
            if claims.expires_at_monotonic <= time.monotonic():
                raise _expired_token()
            return claims

    def issue_refresh_grant(
        self,
        *,
        runtime_id: UUID,
        context: AccessContext,
        project_id: UUID,
        authorization_profile_id: UUID,
        authorization_profile_version: int,
        ttl_seconds: int,
    ) -> tuple[str, DigitalAvatarClaims, int]:
        """Rotate a runtime token into a one-time credential.

        Removing the old digest before returning makes the old token invalid
        immediately.  The replacement inherits only the already-bound voice
        sessions and cannot change project, card, version, actor, or vault.
        """

        credential = secrets.token_urlsafe(48)
        credential_digest = _digest(credential)
        with self._lock:
            self._purge_locked()
            token_digest = self._runtime_tokens.get(runtime_id)
            claims = self._tokens.get(token_digest or "")
            if claims is None or claims.runtime_id != runtime_id:
                raise _invalid_token()
            if claims.refresh_until_monotonic <= time.monotonic():
                self._tokens.pop(claims.token_digest, None)
                self._runtime_tokens.pop(runtime_id, None)
                raise _expired_token()
            if (
                claims.vault_id != context.vault_id
                or claims.actor_id != context.actor_id
                or claims.actor_role != context.actor_role
                or claims.project_id != project_id
                or claims.authorization_profile_id != authorization_profile_id
                or claims.authorization_profile_version
                != authorization_profile_version
            ):
                raise AppError(
                    code="DIGITAL_AVATAR_SCOPE_INVALID",
                    message="The digital avatar runtime scope has changed.",
                    status_code=403,
                )
            now = datetime.now(UTC)
            expires_at_monotonic = time.monotonic() + ttl_seconds
            self._tokens.pop(claims.token_digest, None)
            self._runtime_tokens.pop(runtime_id, None)
            self._grants[credential_digest] = _Grant(
                vault_id=claims.vault_id,
                actor_id=claims.actor_id,
                actor_role=claims.actor_role,
                project_id=claims.project_id,
                authorization_profile_id=claims.authorization_profile_id,
                authorization_profile_version=claims.authorization_profile_version,
                classification_ceiling=claims.classification_ceiling,
                runtime_id=runtime_id,
                issued_at=now,
                expires_at=now + timedelta(seconds=ttl_seconds),
                expires_at_monotonic=expires_at_monotonic,
                refresh_grace_seconds=max(
                    0,
                    int(claims.refresh_until_monotonic - claims.expires_at_monotonic),
                ),
                voice_session_ids=frozenset(claims.voice_session_ids),
            )
            self._runtime_grants[runtime_id] = credential_digest
        return credential, claims, ttl_seconds

    def bind_voice_session(self, claims: DigitalAvatarClaims, session_id: UUID) -> None:
        with self._lock:
            current = self._tokens.get(claims.token_digest)
            if current is None or current is not claims:
                raise _invalid_token()
            current.voice_session_ids.add(session_id)

    def require_voice_session(self, claims: DigitalAvatarClaims, session_id: UUID) -> None:
        with self._lock:
            current = self._tokens.get(claims.token_digest)
            if (
                current is None
                or current is not claims
                or session_id not in current.voice_session_ids
            ):
                raise AppError(
                    code="DIGITAL_AVATAR_SESSION_SCOPE_DENIED",
                    message="The voice session is outside this digital avatar authorization.",
                    status_code=404,
                )

    def revoke(self, claims: DigitalAvatarClaims) -> None:
        with self._lock:
            self._tokens.pop(claims.token_digest, None)
            if (
                claims.runtime_id is not None
                and self._runtime_tokens.get(claims.runtime_id) == claims.token_digest
            ):
                self._runtime_tokens.pop(claims.runtime_id, None)

    def revoke_runtime(self, runtime_id: UUID) -> None:
        with self._lock:
            token_digest = self._runtime_tokens.pop(runtime_id, None)
            if token_digest is not None:
                self._tokens.pop(token_digest, None)
            grant_digest = self._runtime_grants.pop(runtime_id, None)
            if grant_digest is not None:
                self._grants.pop(grant_digest, None)

    def invalidate_all(self) -> None:
        with self._lock:
            self._grants.clear()
            self._tokens.clear()
            self._runtime_grants.clear()
            self._runtime_tokens.clear()

    def _purge_locked(self) -> None:
        now = time.monotonic()
        self._grants = {
            key: value
            for key, value in self._grants.items()
            if value.expires_at_monotonic > now
        }
        active_grants = set(self._grants)
        self._runtime_grants = {
            runtime_id: digest
            for runtime_id, digest in self._runtime_grants.items()
            if digest in active_grants
        }
        self._tokens = {
            key: value
            for key, value in self._tokens.items()
            if (
                value.expires_at_monotonic > now
                or value.refresh_until_monotonic > now
            )
        }
        active_tokens = set(self._tokens)
        self._runtime_tokens = {
            runtime_id: digest
            for runtime_id, digest in self._runtime_tokens.items()
            if digest in active_tokens
        }
