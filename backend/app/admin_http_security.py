"""Combined Origin and session-bound CSRF gate for admin mutations.

Call this from every cookie-authenticated state-changing route before invoking
any mutation service. Authentication and RBAC are separate mandatory checks.
"""
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy.orm import Session

from .admin_sessions import validate_session_csrf_token
from .csrf import is_trusted_origin


@dataclass(frozen=True)
class AdminRequestProtection:
    allowed: bool
    reason: str


def validate_admin_mutation_request(
    session: Session,
    *,
    session_id: UUID,
    origin: str | None,
    allowed_origins: set[str] | frozenset[str],
    csrf_token: str | None,
    now: datetime | None = None,
) -> AdminRequestProtection:
    """Require exact trusted Origin and a valid CSRF token for this session."""
    if not is_trusted_origin(origin=origin, allowed_origins=allowed_origins):
        return AdminRequestProtection(False, "untrusted_origin")
    if not validate_session_csrf_token(
        session,
        session_id=session_id,
        presented_token=csrf_token,
        now=now,
    ):
        return AdminRequestProtection(False, "csrf_validation_failed")
    return AdminRequestProtection(True, "request_protected")
