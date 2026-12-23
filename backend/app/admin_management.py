"""Tenant-scoped administrator lifecycle and custom permission management.

These service functions require a trusted AdminPrincipal produced after
external identity validation. They do not authenticate users or expose routes.
The caller owns transaction commit/rollback.
"""
from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from .admin_rbac import AdminPrincipal, KNOWN_PERMISSIONS, authorize_admin_action
from .persistence import AdminPermissionGrant, AdminSession, AdminUser, AuditRecord

@dataclass(frozen=True)
class AdminManagementResult:
    allowed: bool
    reason: str
    changed: bool = False


def _authorized(principal: AdminPrincipal):
    return authorize_admin_action(
        principal,
        tenant_id=principal.tenant_id,
        permission="admin.users.manage",
    )


def _record(
    session: Session,
    *,
    principal: AdminPrincipal,
    action: str,
    target_id: UUID,
    outcome: str = "success",
    metadata_safe: dict | None = None,
) -> None:
    session.add(AuditRecord(
        tenant_id=principal.tenant_id,
        sensor_id=None,
        admin_user_id=principal.admin_user_id,
        actor_type="administrator",
        action=action,
        target_ref=f"admin:{target_id}",
        outcome=outcome,
        created_at=datetime.now(timezone.utc),
        metadata_safe=metadata_safe or {},
    ))


def set_admin_active(
    session: Session,
    *,
    principal: AdminPrincipal,
    target_admin_id: UUID,
    active: bool,
) -> AdminManagementResult:
    decision = _authorized(principal)
    if not decision.allowed:
        return AdminManagementResult(False, decision.reason)
    if not isinstance(active, bool):
        return AdminManagementResult(False, "invalid_active_state")
    if target_admin_id == principal.admin_user_id and not active:
        return AdminManagementResult(False, "self_deactivation_forbidden")
    target = session.scalar(select(AdminUser).where(
        AdminUser.tenant_id == principal.tenant_id,
        AdminUser.id == target_admin_id,
    ))
    if target is None:
        return AdminManagementResult(True, "target_not_found")
    if target.active == active:
        return AdminManagementResult(True, "no_change")
    target.active = active
    if not active:
        revoked_at = datetime.now(timezone.utc)
        active_sessions = session.scalars(select(AdminSession).where(
            AdminSession.tenant_id == principal.tenant_id,
            AdminSession.admin_user_id == target.id,
            AdminSession.revoked_at.is_(None),
        )).all()
        for admin_session in active_sessions:
            admin_session.revoked_at = revoked_at
    _record(
        session, principal=principal, target_id=target.id,
        action="admin.activated" if active else "admin.deactivated",
        metadata_safe={"active": active},
    )
    session.flush()
    return AdminManagementResult(True, "authorized", True)


def grant_admin_permission(
    session: Session,
    *,
    principal: AdminPrincipal,
    target_admin_id: UUID,
    permission: str,
) -> AdminManagementResult:
    decision = _authorized(principal)
    if not decision.allowed:
        return AdminManagementResult(False, decision.reason)
    if permission not in KNOWN_PERMISSIONS:
        return AdminManagementResult(False, "unknown_permission")
    target = session.scalar(select(AdminUser).where(
        AdminUser.tenant_id == principal.tenant_id,
        AdminUser.id == target_admin_id,
    ))
    if target is None:
        return AdminManagementResult(True, "target_not_found")
    existing = session.scalar(select(AdminPermissionGrant).where(
        AdminPermissionGrant.tenant_id == principal.tenant_id,
        AdminPermissionGrant.admin_user_id == target.id,
        AdminPermissionGrant.permission == permission,
    ))
    if existing is not None:
        return AdminManagementResult(True, "no_change")
    session.add(AdminPermissionGrant(
        tenant_id=principal.tenant_id,
        admin_user_id=target.id,
        permission=permission,
    ))
    _record(
        session, principal=principal, target_id=target.id,
        action="admin.permission_granted",
        metadata_safe={"permission": permission},
    )
    session.flush()
    return AdminManagementResult(True, "authorized", True)


def revoke_admin_permission(
    session: Session,
    *,
    principal: AdminPrincipal,
    target_admin_id: UUID,
    permission: str,
) -> AdminManagementResult:
    decision = _authorized(principal)
    if not decision.allowed:
        return AdminManagementResult(False, decision.reason)
    if permission not in KNOWN_PERMISSIONS:
        return AdminManagementResult(False, "unknown_permission")
    grant = session.scalar(select(AdminPermissionGrant).where(
        AdminPermissionGrant.tenant_id == principal.tenant_id,
        AdminPermissionGrant.admin_user_id == target_admin_id,
        AdminPermissionGrant.permission == permission,
    ))
    if grant is None:
        return AdminManagementResult(True, "target_not_found")
    session.delete(grant)
    _record(
        session, principal=principal, target_id=target_admin_id,
        action="admin.permission_revoked",
        metadata_safe={"permission": permission},
    )
    session.flush()
    return AdminManagementResult(True, "authorized", True)
