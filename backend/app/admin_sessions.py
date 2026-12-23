"""Server-side administrator sessions using hashed opaque bearer secrets.

Callers may issue sessions only after a trusted authentication boundary.
No HTTP routes, cookies, OIDC validation, or browser integration live here.
The caller owns transaction commit/rollback.
"""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from hmac import compare_digest
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from .admin_rbac import AdminPrincipal
from .csrf import generate_csrf_token
from .persistence import AdminPermissionGrant, AdminSession, AdminUser, AuditRecord


@dataclass(frozen=True)
class IssuedAdminSession:
    session_id: UUID
    bearer_token: str
    csrf_token: str


@dataclass(frozen=True)
class AdminSessionValidation:
    valid: bool
    reason: str
    principal: AdminPrincipal | None = None


def _utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _csrf_digest(token: str) -> bytes:
    if not isinstance(token, str) or not token or len(token) > 256:
        raise ValueError("Invalid CSRF token.")
    return hashlib.sha256(token.encode("utf-8")).digest()


def _token_digest(token: str) -> bytes:
    if not isinstance(token, str) or not token or len(token) > 512:
        raise ValueError("Invalid session token.")
    return hashlib.sha256(token.encode("utf-8")).digest()


def issue_admin_session(
    session: Session,
    *,
    authenticated_admin: AdminPrincipal,
    now: datetime | None = None,
    idle_timeout: timedelta = timedelta(minutes=30),
    absolute_timeout: timedelta = timedelta(hours=8),
) -> IssuedAdminSession:
    """Issue one opaque token after authentication; persist only its digest."""
    if not authenticated_admin.active:
        raise ValueError("Inactive administrators cannot receive sessions.")
    if idle_timeout <= timedelta(0) or absolute_timeout <= timedelta(0):
        raise ValueError("Session timeouts must be positive.")
    if idle_timeout > absolute_timeout:
        raise ValueError("Idle timeout cannot exceed absolute timeout.")

    admin = session.scalar(select(AdminUser).where(
        AdminUser.id == authenticated_admin.admin_user_id,
        AdminUser.tenant_id == authenticated_admin.tenant_id,
    ))
    if admin is None or not admin.active:
        raise ValueError("Administrator is unavailable.")

    current = _utc(now or datetime.now(timezone.utc))
    absolute_expiry = current + absolute_timeout
    idle_expiry = min(current + idle_timeout, absolute_expiry)
    token = secrets.token_urlsafe(32)
    csrf_token = generate_csrf_token()
    record = AdminSession(
        id=uuid4(),
        tenant_id=admin.tenant_id,
        admin_user_id=admin.id,
        token_hash=_token_digest(token),
        csrf_token_hash=_csrf_digest(csrf_token),
        created_at=current,
        last_seen_at=current,
        idle_expires_at=idle_expiry,
        expires_at=absolute_expiry,
        revoked_at=None,
    )
    session.add(record)
    session.flush()
    return IssuedAdminSession(
        session_id=record.id, bearer_token=token, csrf_token=csrf_token
    )


def validate_admin_session(
    session: Session,
    *,
    bearer_token: str,
    now: datetime | None = None,
    idle_timeout: timedelta = timedelta(minutes=30),
) -> AdminSessionValidation:
    """Validate, slide idle expiry, and reload current authorization from DB."""
    if idle_timeout <= timedelta(0):
        return AdminSessionValidation(False, "invalid_idle_timeout")
    try:
        digest = _token_digest(bearer_token)
    except ValueError:
        return AdminSessionValidation(False, "invalid_session")

    record = session.scalar(
        select(AdminSession).where(AdminSession.token_hash == digest)
    )
    if record is None or record.revoked_at is not None:
        return AdminSessionValidation(False, "invalid_session")

    current = _utc(now or datetime.now(timezone.utc))
    if current >= _utc(record.expires_at) or current >= _utc(record.idle_expires_at):
        record.revoked_at = current
        session.flush()
        return AdminSessionValidation(False, "session_expired")

    admin = session.scalar(select(AdminUser).where(
        AdminUser.id == record.admin_user_id,
        AdminUser.tenant_id == record.tenant_id,
    ))
    if admin is None or not admin.active:
        record.revoked_at = current
        session.flush()
        return AdminSessionValidation(False, "administrator_inactive")

    grants = session.scalars(select(AdminPermissionGrant.permission).where(
        AdminPermissionGrant.tenant_id == admin.tenant_id,
        AdminPermissionGrant.admin_user_id == admin.id,
    )).all()

    record.last_seen_at = current
    record.idle_expires_at = min(current + idle_timeout, _utc(record.expires_at))
    session.flush()

    return AdminSessionValidation(
        True,
        "authorized",
        AdminPrincipal(
            admin_user_id=admin.id,
            tenant_id=admin.tenant_id,
            role=admin.role,
            custom_permissions=frozenset(grants),
            active=admin.active,
        ),
    )


def revoke_admin_session(
    session: Session,
    *,
    bearer_token: str,
    now: datetime | None = None,
) -> bool:
    """Revoke a matching session; never persist or return its bearer secret."""
    try:
        digest = _token_digest(bearer_token)
    except ValueError:
        return False
    record = session.scalar(
        select(AdminSession).where(AdminSession.token_hash == digest)
    )
    if record is None or record.revoked_at is not None:
        return False
    current = _utc(now or datetime.now(timezone.utc))
    record.revoked_at = current
    session.add(AuditRecord(
        tenant_id=record.tenant_id,
        sensor_id=None,
        admin_user_id=record.admin_user_id,
        actor_type="administrator",
        action="admin.session_revoked",
        target_ref=f"admin-session:{record.id}",
        outcome="success",
        created_at=current,
        metadata_safe={},
    ))
    session.flush()
    return True



def validate_session_csrf_token(
    session: Session,
    *,
    session_id: UUID,
    presented_token: str,
    now: datetime | None = None,
) -> bool:
    """Validate a CSRF token against one live session; fail closed for legacy rows."""
    try:
        presented_digest = _csrf_digest(presented_token)
    except ValueError:
        return False
    record = session.get(AdminSession, session_id)
    if record is None or record.revoked_at is not None or record.csrf_token_hash is None:
        return False
    current = _utc(now or datetime.now(timezone.utc))
    if current >= _utc(record.expires_at) or current >= _utc(record.idle_expires_at):
        return False
    admin = session.scalar(select(AdminUser).where(
        AdminUser.id == record.admin_user_id,
        AdminUser.tenant_id == record.tenant_id,
    ))
    if admin is None or not admin.active:
        return False
    return compare_digest(record.csrf_token_hash, presented_digest)


def rotate_session_csrf_token(
    session: Session,
    *,
    session_id: UUID,
    now: datetime | None = None,
) -> str | None:
    """Rotate the synchronizer token for a live session; return it exactly once."""
    record = session.get(AdminSession, session_id)
    if record is None or record.revoked_at is not None:
        return None
    current = _utc(now or datetime.now(timezone.utc))
    if current >= _utc(record.expires_at) or current >= _utc(record.idle_expires_at):
        return None
    admin = session.scalar(select(AdminUser).where(
        AdminUser.id == record.admin_user_id,
        AdminUser.tenant_id == record.tenant_id,
    ))
    if admin is None or not admin.active:
        return None
    token = generate_csrf_token()
    record.csrf_token_hash = _csrf_digest(token)
    session.flush()
    return token
