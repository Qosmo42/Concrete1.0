"""Permission-checked administrative wrappers for sensor lifecycle operations.

Only trusted AdminPrincipal values loaded by the external identity boundary
should reach these functions. The caller owns transaction commit/rollback.
"""
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy.orm import Session

from .admin_rbac import AdminPrincipal, authorize_admin_action
from .sensor_lifecycle import (
    revoke_sensor_credential,
    rotate_sensor_credential,
    set_sensor_active,
)


@dataclass(frozen=True)
class AdminOperationResult:
    allowed: bool
    reason: str
    changed: bool = False
    resource_id: UUID | None = None


def set_sensor_active_as_admin(
    session: Session,
    *,
    principal: AdminPrincipal,
    sensor_id: UUID,
    active: bool,
) -> AdminOperationResult:
    decision = authorize_admin_action(
        principal, tenant_id=principal.tenant_id, permission="sensors.manage"
    )
    if not decision.allowed:
        return AdminOperationResult(False, decision.reason)
    changed = set_sensor_active(
        session,
        tenant_id=principal.tenant_id,
        sensor_id=sensor_id,
        active=active,
        admin_user_id=principal.admin_user_id,
    )
    return AdminOperationResult(True, "authorized", changed=changed)


def revoke_sensor_credential_as_admin(
    session: Session,
    *,
    principal: AdminPrincipal,
    sensor_id: UUID,
    credential_id: UUID,
) -> AdminOperationResult:
    decision = authorize_admin_action(
        principal, tenant_id=principal.tenant_id, permission="sensors.manage"
    )
    if not decision.allowed:
        return AdminOperationResult(False, decision.reason)
    changed = revoke_sensor_credential(
        session,
        tenant_id=principal.tenant_id,
        sensor_id=sensor_id,
        credential_id=credential_id,
        admin_user_id=principal.admin_user_id,
    )
    return AdminOperationResult(True, "authorized", changed=changed)


def rotate_sensor_credential_as_admin(
    session: Session,
    *,
    principal: AdminPrincipal,
    sensor_id: UUID,
    old_credential_id: UUID,
    new_secret: str | bytes,
    new_label: str,
    expires_at: datetime | None = None,
) -> AdminOperationResult:
    decision = authorize_admin_action(
        principal, tenant_id=principal.tenant_id, permission="sensors.manage"
    )
    if not decision.allowed:
        return AdminOperationResult(False, decision.reason)
    replacement_id = rotate_sensor_credential(
        session,
        tenant_id=principal.tenant_id,
        sensor_id=sensor_id,
        old_credential_id=old_credential_id,
        new_secret=new_secret,
        new_label=new_label,
        expires_at=expires_at,
        admin_user_id=principal.admin_user_id,
    )
    return AdminOperationResult(
        True,
        "authorized",
        changed=replacement_id is not None,
        resource_id=replacement_id,
    )
