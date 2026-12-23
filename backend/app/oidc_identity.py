"""Compose post-verification OIDC claim checks with tenant-scoped admin lookup.

The caller MUST supply claims only after Authlib (or another maintained OIDC
relying-party library) has verified the ID-token signature and crypto profile.
This adapter does not make network calls, exchange codes, or create sessions.
"""
from datetime import datetime
from typing import Any, Mapping
from uuid import UUID

from sqlalchemy.orm import Session

from .admin_identity import load_admin_principal
from .admin_rbac import AdminPrincipal
from .oidc_claims import validate_verified_id_token_claims


def resolve_verified_oidc_admin(
    session: Session,
    *,
    tenant_id: UUID,
    verified_claims: Mapping[str, Any],
    expected_issuer: str,
    client_id: str,
    expected_nonce_hash: bytes,
    now: datetime | None = None,
) -> AdminPrincipal | None:
    """Fail closed unless verified claims map to an active admin in this tenant."""
    try:
        identity = validate_verified_id_token_claims(
            verified_claims,
            expected_issuer=expected_issuer,
            client_id=client_id,
            expected_nonce_hash=expected_nonce_hash,
            now=now,
        )
    except (TypeError, ValueError):
        return None

    return load_admin_principal(
        session,
        tenant_id=tenant_id,
        verified_issuer=identity.issuer,
        verified_subject=identity.subject,
    )
