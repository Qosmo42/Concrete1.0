from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.authentication import authenticate_sensor
from app.credentials import derive_sensor_secret
from app.persistence import (
    Asset,
    Base,
    Sensor,
    SensorAssetGrant,
    SensorCredential,
    SensorEventFamilyGrant,
    Tenant,
)


TEST_SECRET = "synthetic-authentication-secret-value-0001"


def setup_db():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def seed_identity(session, *, sensor_active=True, revoked_at=None):
    tenant = Tenant(id=uuid4(), name="Auth Test Tenant")
    session.add(tenant)
    session.flush()
    sensor = Sensor(
        id=uuid4(),
        tenant_id=tenant.id,
        label="Synthetic sensor",
        active=sensor_active,
    )
    asset = Asset(
        tenant_id=tenant.id,
        asset_ref="router-test",
        label="Synthetic router",
    )
    derived = derive_sensor_secret(TEST_SECRET)
    credential = SensorCredential(
        tenant_id=tenant.id,
        sensor_id=sensor.id,
        label="test credential",
        secret_salt=derived.salt,
        secret_hash=derived.secret_hash,
        hash_iterations=derived.iterations,
        active=True,
        created_at=datetime.now(timezone.utc),
        revoked_at=revoked_at,
    )
    session.add_all([tenant, sensor, asset, credential])
    session.flush()
    session.add_all([
        SensorAssetGrant(
            tenant_id=tenant.id,
            sensor_id=sensor.id,
            asset_ref=asset.asset_ref,
        ),
        SensorEventFamilyGrant(
            tenant_id=tenant.id,
            sensor_id=sensor.id,
            event_family="arp_identity_change",
        ),
    ])
    session.flush()
    return credential


def test_authentication_builds_principal_from_database_scopes():
    engine = setup_db()
    with Session(engine) as session:
        credential = seed_identity(session)
        result = authenticate_sensor(
            session,
            credential_id=credential.id,
            presented_secret=TEST_SECRET,
        )
        assert result.reason == "authenticated"
        assert result.principal is not None
        assert result.principal.sensor_id == str(credential.sensor_id)
        assert result.principal.tenant_id == str(credential.tenant_id)
        assert result.principal.allowed_assets == frozenset({"router-test"})
        assert result.principal.allowed_event_families == frozenset({"arp_identity_change"})
    engine.dispose()


def test_authentication_rejects_wrong_secret():
    engine = setup_db()
    with Session(engine) as session:
        credential = seed_identity(session)
        result = authenticate_sensor(
            session,
            credential_id=credential.id,
            presented_secret="different-synthetic-secret-value-0002",
        )
        assert result.principal is None
        assert result.reason == "invalid_credentials"
    engine.dispose()


def test_authentication_rejects_inactive_sensor():
    engine = setup_db()
    with Session(engine) as session:
        credential = seed_identity(session, sensor_active=False)
        result = authenticate_sensor(
            session,
            credential_id=credential.id,
            presented_secret=TEST_SECRET,
        )
        assert result.principal is None
        assert result.reason == "invalid_credentials"
    engine.dispose()


def test_authentication_rejects_revoked_credential():
    engine = setup_db()
    with Session(engine) as session:
        credential = seed_identity(session, revoked_at=datetime.now(timezone.utc))
        result = authenticate_sensor(
            session,
            credential_id=credential.id,
            presented_secret=TEST_SECRET,
        )
        assert result.principal is None
        assert result.reason == "invalid_credentials"
    engine.dispose()
