"""Metadata-only event persistence service; authentication remains external.

This module accepts only a SensorPrincipal created by a trusted authentication
boundary. It never accepts a tenant ID from the request body and never commits
or rolls back the caller-owned transaction.
"""
from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from .event_schemas import DefensiveEventEnvelope
from .identity import SensorPrincipal, authorize_event
from .persistence import SecurityEvent


@dataclass(frozen=True)
class IngestionResult:
    status: str
    event_id: UUID
    reason: str


def persist_defensive_event(
    session: Session,
    principal: SensorPrincipal,
    event: DefensiveEventEnvelope,
) -> IngestionResult:
    """Authorize and stage one validated event inside the caller transaction.

    The tenant and sensor identifiers come exclusively from the verified
    principal. Callers must authenticate the sensor before invoking this
    function and must commit/rollback the surrounding transaction.
    """
    try:
        tenant_id = UUID(principal.tenant_id)
        sensor_id = UUID(principal.sensor_id)
    except (TypeError, ValueError, AttributeError):
        return IngestionResult("rejected", event.event_id, "identity_invalid")

    decision = authorize_event(
        principal,
        tenant_id=str(tenant_id),
        asset_ref=event.asset_ref,
        event_family=event.event_family,
    )
    if not decision.allowed:
        return IngestionResult("rejected", event.event_id, decision.reason)

    existing = session.scalar(
        select(SecurityEvent.id).where(
            SecurityEvent.tenant_id == tenant_id,
            SecurityEvent.external_event_id == event.event_id,
        )
    )
    if existing is not None:
        return IngestionResult("duplicate", event.event_id, "event_already_recorded")

    session.add(
        SecurityEvent(
            tenant_id=tenant_id,
            sensor_id=sensor_id,
            asset_ref=event.asset_ref,
            external_event_id=event.event_id,
            event_family=event.event_family,
            observed_at=event.observed_at,
            received_at=datetime.now(timezone.utc),
            change_observed=event.change_observed,
            trusted_baseline_available=event.trusted_baseline_available,
        )
    )
    session.flush()
    return IngestionResult("accepted", event.event_id, "validated_and_staged")
