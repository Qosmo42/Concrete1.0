from __future__ import annotations

import hashlib
import hmac
import secrets
import threading
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

from app.core.errors import AppError

BootComponent = Literal["worker", "client"]


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _boot_error(code: str) -> AppError:
    messages = {
        "BOOT_SESSION_REQUIRED": "A local boot session is required.",
        "BOOT_SESSION_INVALID": "The boot session credential is invalid.",
        "BOOT_SESSION_EXPIRED": "The boot session credential has expired.",
        "BOOT_SESSION_REPLAYED": "The one-time boot credential was already used.",
    }
    return AppError(code=code, message=messages[code], status_code=401)


@dataclass(frozen=True, slots=True)
class BootSessionToken:
    token: str
    component: BootComponent
    expires_at: datetime


@dataclass(slots=True)
class _Credential:
    component: BootComponent
    expires_at: datetime
    consumed_at: datetime | None = None


@dataclass(slots=True)
class _Session:
    component: BootComponent
    expires_at: datetime


class BootSessionManager:
    """Process-local one-time boot credential exchange.

    Only SHA-256 digests are retained. Restarting the API drops every credential
    and exchanged session, which intentionally invalidates stale launchers.
    """

    def __init__(
        self,
        *,
        credential_ttl_seconds: int = 60,
        session_ttl_seconds: int = 43_200,
    ) -> None:
        self._credential_ttl = timedelta(seconds=credential_ttl_seconds)
        self._session_ttl = timedelta(seconds=session_ttl_seconds)
        self._credentials: dict[str, _Credential] = {}
        self._sessions: dict[str, _Session] = {}
        self._lock = threading.RLock()

    def issue(self, component: BootComponent, *, now: datetime | None = None) -> BootSessionToken:
        issued_at = now or _utc_now()
        raw_token = secrets.token_urlsafe(48)
        expires_at = issued_at + self._credential_ttl
        with self._lock:
            self._credentials[_token_digest(raw_token)] = _Credential(
                component=component,
                expires_at=expires_at,
            )
            self._purge(issued_at)
        return BootSessionToken(raw_token, component, expires_at)

    def exchange(
        self,
        credential: str,
        component: BootComponent,
        *,
        now: datetime | None = None,
    ) -> BootSessionToken:
        if not credential:
            raise _boot_error("BOOT_SESSION_REQUIRED")
        exchanged_at = now or _utc_now()
        digest = _token_digest(credential)
        with self._lock:
            record = next(
                (
                    candidate
                    for stored_digest, candidate in self._credentials.items()
                    if hmac.compare_digest(stored_digest, digest)
                ),
                None,
            )
            if record is None:
                raise _boot_error("BOOT_SESSION_INVALID")
            if record.consumed_at is not None:
                raise _boot_error("BOOT_SESSION_REPLAYED")
            if exchanged_at >= record.expires_at:
                raise _boot_error("BOOT_SESSION_EXPIRED")
            if record.component != component:
                raise _boot_error("BOOT_SESSION_INVALID")
            record.consumed_at = exchanged_at
            raw_session = secrets.token_urlsafe(48)
            session_expires_at = exchanged_at + self._session_ttl
            self._sessions[_token_digest(raw_session)] = _Session(
                component=component,
                expires_at=session_expires_at,
            )
            self._purge(exchanged_at)
        return BootSessionToken(raw_session, component, session_expires_at)

    def validate_session(
        self,
        token: str | None,
        *,
        component: BootComponent | None = None,
        now: datetime | None = None,
    ) -> BootComponent:
        if not token:
            raise _boot_error("BOOT_SESSION_REQUIRED")
        checked_at = now or _utc_now()
        digest = _token_digest(token)
        with self._lock:
            record = self._sessions.get(digest)
            if record is None:
                raise _boot_error("BOOT_SESSION_INVALID")
            if checked_at >= record.expires_at:
                raise _boot_error("BOOT_SESSION_EXPIRED")
            if component is not None and record.component != component:
                raise _boot_error("BOOT_SESSION_INVALID")
            return record.component

    def has_active_session(
        self,
        component: BootComponent,
        *,
        now: datetime | None = None,
    ) -> bool:
        checked_at = now or _utc_now()
        with self._lock:
            self._purge(checked_at)
            return any(
                record.component == component and record.expires_at > checked_at
                for record in self._sessions.values()
            )

    def _purge(self, now: datetime) -> None:
        replay_retention = self._credential_ttl
        self._credentials = {
            digest: record
            for digest, record in self._credentials.items()
            if record.expires_at + replay_retention > now
        }
        self._sessions = {
            digest: record
            for digest, record in self._sessions.items()
            if record.expires_at > now
        }
