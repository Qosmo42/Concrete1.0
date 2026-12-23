"""Post-verification administrator session establishment service.

Only call this after the maintained OIDC relying-party library has verified
the ID-token signature and the application has validated issuer, audience,
time claims, nonce, and PKCE transaction context. This module accepts the
typed identity produced by oidc_claims and never reads request-supplied
identity, email, tenant, role, or permission values.
"""
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy.orm import Session

from .admin_identity import load_admin_principal
from .admin_sessions import IssuedAdminSession, issue_admin_session
from .oidc_claims import VerifiedOIDCIdentity
from .oidc_pre_auth import OIDCLoginCallbackContext


@dataclass(frozen=True)
class AdminLoginResult:
    session: IssuedAdminSession
    tenant_id: UUID


def establish_admin_session_after_oidc(
    session: Session,
    *,
    transaction: OIDCLoginCallbackContext,
    verified_identity: VerifiedOIDCIdentity,
    now: datetime | None = None,
) -> AdminLoginResult | None:
    """Resolve tenant membership and issue a new session, failing closed."""
    if not isinstance(transaction, OIDCLoginCallbackContext):
        return None
    if not isinstance(verified_identity, VerifiedOIDCIdentity):
        return None
    principal = load_admin_principal(
        session,
        tenant_id=transaction.tenant_id,
        verified_issuer=verified_identity.issuer,
        verified_subject=verified_identity.subject,
    )
    if principal is None:
        return None
    issued = issue_admin_session(
        session,
        authenticated_admin=principal,
        now=now,
    )
    return AdminLoginResult(session=issued, tenant_id=transaction.tenant_id)
