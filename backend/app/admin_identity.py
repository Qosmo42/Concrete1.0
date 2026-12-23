"""Resolve an administrator from already-verified external identity claims.

This module deliberately does not validate JWTs, signatures, issuer metadata,
audience, nonce, or token expiry. Those checks belong to a vetted OIDC
middleware/provider integration before this function is called.
"""
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from .admin_rbac import AdminPrincipal
from .persistence import AdminPermissionGrant, AdminUser


def load_admin_principal(
    session: Session,
    *,
    tenant_id: UUID,
    verified_issuer: str,
    verified_subject: str,
) -> AdminPrincipal | None:
    """Load active status, role and grants using trusted verified OIDC claims."""
    if (
        not isinstance(verified_issuer, str)
        or not verified_issuer.strip()
        or len(verified_issuer) > 255
        or not isinstance(verified_subject, str)
        or not verified_subject.strip()
        or len(verified_subject) > 255
    ):
        return None

    admin = session.scalar(
        select(AdminUser).where(
            AdminUser.tenant_id == tenant_id,
            AdminUser.identity_provider == verified_issuer,
            AdminUser.subject_id == verified_subject,
        )
    )
    if admin is None or not admin.active:
        return None

    grants = session.scalars(
        select(AdminPermissionGrant.permission).where(
            AdminPermissionGrant.tenant_id == tenant_id,
            AdminPermissionGrant.admin_user_id == admin.id,
        )
    ).all()
    return AdminPrincipal(
        admin_user_id=admin.id,
        tenant_id=admin.tenant_id,
        role=admin.role,
        custom_permissions=frozenset(grants),
        active=admin.active,
    )
