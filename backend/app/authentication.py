"""Database-backed sensor authentication boundary.

This service verifies a stored credential and loads authorization scopes from
trusted database rows. It does not expose an HTTP route or accept permissions
from the event payload.
"""
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from .credentials import verify_sensor_secret
from .identity import SensorPrincipal
from .persistence import (
    Sensor,
    SensorAssetGrant,
    SensorCredential,
    SensorEventFamilyGrant,
)


@dataclass(frozen=True)
class SensorAuthenticationResult:
    principal: SensorPrincipal | None
    reason: str


def authenticate_sensor(
    session: Session,
    *,
    credential_id: UUID,
    presented_secret: str | bytes,
) -> SensorAuthenticationResult:
    """Return a principal only after credential and current sensor checks pass."""
    credential = session.get(SensorCredential, credential_id)
    if credential is None or not verify_sensor_secret(credential, presented_secret):
        return SensorAuthenticationResult(None, "invalid_credentials")

    sensor = session.scalar(
        select(Sensor).where(
            Sensor.id == credential.sensor_id,
            Sensor.tenant_id == credential.tenant_id,
        )
    )
    if sensor is None or not sensor.active:
        return SensorAuthenticationResult(None, "invalid_credentials")

    asset_refs = frozenset(
        session.scalars(
            select(SensorAssetGrant.asset_ref).where(
                SensorAssetGrant.tenant_id == sensor.tenant_id,
                SensorAssetGrant.sensor_id == sensor.id,
            )
        ).all()
    )
    event_families = frozenset(
        session.scalars(
            select(SensorEventFamilyGrant.event_family).where(
                SensorEventFamilyGrant.tenant_id == sensor.tenant_id,
                SensorEventFamilyGrant.sensor_id == sensor.id,
            )
        ).all()
    )

    return SensorAuthenticationResult(
        SensorPrincipal(
            sensor_id=str(sensor.id),
            tenant_id=str(sensor.tenant_id),
            allowed_assets=asset_refs,
            allowed_event_families=event_families,
            active=True,
        ),
        "authenticated",
    )
