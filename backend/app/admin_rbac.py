"""Deny-by-default authorization for tenant-scoped administrator actions.

This module does not authenticate administrators. Callers must construct an
AdminPrincipal from a trusted server-side identity and database records only.
"""
from dataclasses import dataclass
from typing import FrozenSet
from uuid import UUID


ROLE_PERMISSIONS: dict[str, FrozenSet[str]] = {
    "tenant_admin": frozenset({
        "admin.users.read", "admin.users.manage",
        "sensors.read", "sensors.manage",
        "events.read", "audit.read",
    }),
    "security_analyst": frozenset({
        "sensors.read", "events.read", "audit.read",
    }),
    "read_only": frozenset({
        "sensors.read", "events.read", "audit.read",
    }),
}

KNOWN_PERMISSIONS = frozenset({
    "admin.users.read", "admin.users.manage",
    "sensors.read", "sensors.manage",
    "events.read", "audit.read",
})


@dataclass(frozen=True)
class AdminPrincipal:
    """Trusted administrator claims loaded after authentication."""
    admin_user_id: UUID
    tenant_id: UUID
    role: str
    custom_permissions: FrozenSet[str] = frozenset()
    active: bool = True


@dataclass(frozen=True)
class AdminAuthorizationDecision:
    allowed: bool
    reason: str


def authorize_admin_action(
    principal: AdminPrincipal,
    *,
    tenant_id: UUID,
    permission: str,
) -> AdminAuthorizationDecision:
    """Authorize one action; never trust role or tenant from request input."""
    if not principal.active:
        return AdminAuthorizationDecision(False, "administrator_inactive")
    if principal.tenant_id != tenant_id:
        return AdminAuthorizationDecision(False, "tenant_mismatch")
    if permission not in KNOWN_PERMISSIONS:
        return AdminAuthorizationDecision(False, "unknown_permission")
    role_permissions = ROLE_PERMISSIONS.get(principal.role, frozenset())
    custom = principal.custom_permissions.intersection(KNOWN_PERMISSIONS)
    if permission not in role_permissions.union(custom):
        return AdminAuthorizationDecision(False, "permission_denied")
    return AdminAuthorizationDecision(True, "authorized")
