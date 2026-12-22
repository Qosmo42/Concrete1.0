from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditEvent
from app.models.enums import Classification
from app.services.access import AccessContext


def add_audit_event(
    session: AsyncSession,
    *,
    context: AccessContext,
    event_type: str,
    resource_type: str,
    resource_id: UUID | None,
    action: str,
    outcome: str = "success",
    classification: Classification | None = None,
    authorization_decision_id: UUID | None = None,
    metadata: dict[str, Any] | None = None,
) -> AuditEvent:
    event = AuditEvent(
        vault_id=context.vault_id,
        event_type=event_type,
        actor_id=context.actor_id,
        actor_type=context.actor_role.value,
        resource_type=resource_type,
        resource_id=resource_id,
        action=action,
        outcome=outcome,
        classification=classification,
        authorization_decision_id=authorization_decision_id,
        request_id=context.request_id,
        event_metadata=metadata or {},
    )
    session.add(event)
    return event
