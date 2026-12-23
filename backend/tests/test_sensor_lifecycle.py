from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session

from app.credentials import verify_sensor_secret
from app.persistence import (
    Asset,
    AuditRecord,
    Base,
    Sensor,
    SensorCredential,
    Tenant,
)
from app.sensor_lifecycle import (
    revoke_sensor_credential,
    rotate_sensor_credential,
    set_sensor_active,
)

OLD_SECRET = "synthetic-lifecycle-old-secret-value-0001"
NEW_SECRET = "synthetic-lifecycle-new-secret-value-0002"


def setup_db():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def seed(session):
    tenant = Tenant(id=uuid4(), name="Lifecycle Tenant")
    session.add(tenant)
    session.flush()
    sensor = Sensor(id=uuid4(), tenant_id=tenant.id, label="Lifecycle sensor", active=True)
    asset = Asset(tenant_id=tenant.id, asset_ref="lifecycle-router", label="Router")
    from app.credentials import derive_sensor_secret
    derived = derive_sensor_secret(OLD_SECRET)
    credential = SensorCredential(
        tenant_id=tenant.id,
        sensor_id=sensor.id,
        label="initial",
        secret_salt=derived.salt,
        secret_hash=derived.secret_hash,
        hash_iterations=derived.iterations,
        active=True,
        created_at=datetime.now(timezone.utc),
    )
    session.add_all([tenant, sensor, asset, credential])
    session.flush()
    return tenant, sensor, credential


def test_rotate_revokes_old_and_creates_new_credential_with_audit():
    engine = setup_db()
    with Session(engine) as session:
        tenant, sensor, old = seed(session)
        replacement_id = rotate_sensor_credential(
            session,
            tenant_id=tenant.id,
            sensor_id=sensor.id,
            old_credential_id=old.id,
            new_secret=NEW_SECRET,
            new_label="rotated",
        )
        assert replacement_id is not None
        assert old.active is False
        assert old.revoked_at is not None
        replacement = session.get(SensorCredential, replacement_id)
        assert replacement is not None
        assert verify_sensor_secret(replacement, NEW_SECRET)
        assert not verify_sensor_secret(old, OLD_SECRET)
        audit = session.scalar(select(AuditRecord).where(AuditRecord.action == "sensor.credential_rotated"))
        assert audit is not None
        assert audit.metadata_safe == {}
        session.commit()
    engine.dispose()


def test_revoke_only_selected_credential():
    engine = setup_db()
    with Session(engine) as session:
        tenant, sensor, credential = seed(session)
        assert revoke_sensor_credential(
            session,
            tenant_id=tenant.id,
            sensor_id=sensor.id,
            credential_id=credential.id,
        )
        assert credential.active is False
        assert credential.revoked_at is not None
        assert session.scalar(select(AuditRecord).where(AuditRecord.action == "sensor.credential_revoked"))
    engine.dispose()


def test_deactivating_sensor_disables_all_non_revoked_credentials():
    engine = setup_db()
    with Session(engine) as session:
        tenant, sensor, credential = seed(session)
        assert set_sensor_active(
            session,
            tenant_id=tenant.id,
            sensor_id=sensor.id,
            active=False,
        )
        assert sensor.active is False
        assert credential.active is False
        assert session.scalar(select(AuditRecord).where(AuditRecord.action == "sensor.deactivated"))
    engine.dispose()


def test_sensor_lifecycle_rejects_cross_tenant_target():
    engine = setup_db()
    with Session(engine) as session:
        tenant, sensor, credential = seed(session)
        assert rotate_sensor_credential(
            session,
            tenant_id=uuid4(),
            sensor_id=sensor.id,
            old_credential_id=credential.id,
            new_secret=NEW_SECRET,
            new_label="should-not-exist",
        ) is None
        assert revoke_sensor_credential(
            session,
            tenant_id=uuid4(),
            sensor_id=sensor.id,
            credential_id=credential.id,
        ) is False
    engine.dispose()


def test_rotation_rejects_expiry_without_timezone():
    engine = setup_db()
    with Session(engine) as session:
        tenant, sensor, credential = seed(session)
        assert rotate_sensor_credential(
            session,
            tenant_id=tenant.id,
            sensor_id=sensor.id,
            old_credential_id=credential.id,
            new_secret=NEW_SECRET,
            new_label="invalid-expiry",
            expires_at=datetime(2030, 1, 1),
        ) is None
        assert credential.active is True
    engine.dispose()


def test_reactivation_restores_only_non_revoked_credentials():
    engine = setup_db()
    with Session(engine) as session:
        tenant, sensor, credential = seed(session)
        assert revoke_sensor_credential(
            session,
            tenant_id=tenant.id,
            sensor_id=sensor.id,
            credential_id=credential.id,
        )
        assert set_sensor_active(
            session,
            tenant_id=tenant.id,
            sensor_id=sensor.id,
            active=False,
        )
        assert set_sensor_active(
            session,
            tenant_id=tenant.id,
            sensor_id=sensor.id,
            active=True,
        )
        assert sensor.active is True
        assert credential.active is False
        assert credential.revoked_at is not None
    engine.dispose()
