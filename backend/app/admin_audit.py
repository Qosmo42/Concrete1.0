"""Tenant-scoped, permission-checked audit history access."""
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from .admin_rbac import AdminPrincipal, authorize_admin_action
from .persistence import AuditRecord


@dataclass(frozen=True)
class AuditEntry:
    id: UUID
    actor_type: str
    admin_user_id: UUID | None
    sensor_id: UUID | None
    action: str
    target_ref: str
    outcome: str
    created_at: datetime


@dataclass(frozen=True)
class AuditQueryResult:
    allowed: bool
    reason: str
    entries: tuple[AuditEntry, ...] = ()


def list_audit_history(
    session: Session,
    *,
    principal: AdminPrincipal,
    page_size: int = 50,
    offset: int = 0,
) -> AuditQueryResult:
    """Return a bounded page of audit metadata for the principal's tenant."""
    decision = authorize_admin_action(
        principal,
        tenant_id=principal.tenant_id,
        permission="audit.read",
    )
    if not decision.allowed:
        return AuditQueryResult(False, decision.reason)
    if (
        isinstance(page_size, bool)
        or not isinstance(page_size, int)
        or page_size < 1
        or page_size > 100
        or isinstance(offset, bool)
        or not isinstance(offset, int)
        or offset < 0
    ):
        return AuditQueryResult(False, "invalid_pagination")

    rows = session.scalars(
        select(AuditRecord)
        .where(AuditRecord.tenant_id == principal.tenant_id)
        .order_by(AuditRecord.created_at.desc(), AuditRecord.id.desc())
        .offset(offset)
        .limit(page_size)
    ).all()
    entries = tuple(
        AuditEntry(
            id=row.id,
            actor_type=row.actor_type,
            admin_user_id=row.admin_user_id,
            sensor_id=row.sensor_id,
            action=row.action,
            target_ref=row.target_ref,
            outcome=row.outcome,
            created_at=row.created_at,
        )
        for row in rows
    )
    return AuditQueryResult(True, "authorized", entries)
