"""Administrative sensor lifecycle operations.

All functions stage changes in the caller-owned SQLAlchemy transaction.
They never commit, return secret material, or expose HTTP routes.
"""
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from .credentials import derive_sensor_secret
from .persistence import AuditRecord, Sensor, SensorCredential


def _audit(
    session: Session,
    *,
    tenant_id: UUID,
    sensor_id: UUID,
    action: str,
    target_ref: str,
    outcome: str = "success",
    admin_user_id: UUID | None = None,
) -> None:
    session.add(
        AuditRecord(
            tenant_id=tenant_id,
            sensor_id=sensor_id,
            admin_user_id=admin_user_id,
            actor_type="administrator",
            action=action,
            target_ref=target_ref,
            outcome=outcome,
            created_at=datetime.now(timezone.utc),
            metadata_safe={},
        )
    )


def set_sensor_active(
    session: Session,
    *,
    tenant_id: UUID,
    sensor_id: UUID,
    active: bool,
    admin_user_id: UUID | None = None,
) -> bool:
    """Activate/deactivate a sensor and its credentials as one transaction."""
    sensor = session.scalar(
        select(Sensor).where(Sensor.id == sensor_id, Sensor.tenant_id == tenant_id)
    )
    if sensor is None:
        return False
    sensor.active = active
    credentials = session.scalars(
        select(SensorCredential).where(
            SensorCredential.sensor_id == sensor_id,
            SensorCredential.tenant_id == tenant_id,
        )
    ).all()
    for credential in credentials:
        if credential.revoked_at is None:
            credential.active = active
    _audit(
        session,
        tenant_id=tenant_id,
        sensor_id=sensor_id,
        action="sensor.activated" if active else "sensor.deactivated",
        target_ref=str(sensor_id),
        admin_user_id=admin_user_id,
    )
    session.flush()
    return True


def rotate_sensor_credential(
    session: Session,
    *,
    tenant_id: UUID,
    sensor_id: UUID,
    old_credential_id: UUID,
    new_secret: str | bytes,
    new_label: str,
    expires_at: datetime | None = None,
    admin_user_id: UUID | None = None,
) -> UUID | None:
    """Revoke one credential and stage its replacement atomically."""
    sensor = session.scalar(
        select(Sensor).where(
            Sensor.id == sensor_id,
            Sensor.tenant_id == tenant_id,
            Sensor.active.is_(True),
        )
    )
    old = session.scalar(
        select(SensorCredential).where(
            SensorCredential.id == old_credential_id,
            SensorCredential.sensor_id == sensor_id,
            SensorCredential.tenant_id == tenant_id,
        )
    )
    if sensor is None or old is None or not old.active or old.revoked_at is not None:
        return None
    if expires_at is not None and (
        expires_at.tzinfo is None
        or expires_at.utcoffset() is None
        or expires_at <= datetime.now(timezone.utc)
    ):
        return None
    if not new_label.strip() or len(new_label) > 120:
        return None

    derived = derive_sensor_secret(new_secret)
    now = datetime.now(timezone.utc)
    replacement = SensorCredential(
        tenant_id=tenant_id,
        sensor_id=sensor_id,
        label=new_label.strip(),
        secret_salt=derived.salt,
        secret_hash=derived.secret_hash,
        hash_iterations=derived.iterations,
        active=True,
        created_at=now,
        expires_at=expires_at,
    )
    old.active = False
    old.revoked_at = now
    session.add(replacement)
    session.flush()
    _audit(
        session,
        tenant_id=tenant_id,
        sensor_id=sensor_id,
        action="sensor.credential_rotated",
        target_ref=str(replacement.id),
        admin_user_id=admin_user_id,
    )
    session.flush()
    return replacement.id


def revoke_sensor_credential(
    session: Session,
    *,
    tenant_id: UUID,
    sensor_id: UUID,
    credential_id: UUID,
    admin_user_id: UUID | None = None,
) -> bool:
    """Revoke one credential without changing other credentials or sensor state."""
    credential = session.scalar(
        select(SensorCredential).where(
            SensorCredential.id == credential_id,
            SensorCredential.sensor_id == sensor_id,
            SensorCredential.tenant_id == tenant_id,
        )
    )
    if credential is None or credential.revoked_at is not None:
        return False
    credential.active = False
    credential.revoked_at = datetime.now(timezone.utc)
    _audit(
        session,
        tenant_id=tenant_id,
        sensor_id=sensor_id,
        action="sensor.credential_revoked",
        target_ref=str(credential_id),
        admin_user_id=admin_user_id,
    )
    session.flush()
    return True
