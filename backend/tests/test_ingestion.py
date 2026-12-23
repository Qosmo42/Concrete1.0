from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.event_schemas import DefensiveEventEnvelope
from app.identity import SensorPrincipal
from app.ingestion import persist_defensive_event
from app.persistence import Asset, Base, Sensor, Tenant


def setup_context():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    tenant_id, sensor_id = uuid4(), uuid4()
    with Session(engine) as session:
        session.add(Tenant(id=tenant_id, name="Lab tenant"))
        session.flush()
        session.add(Sensor(id=sensor_id, tenant_id=tenant_id, label="Lab sensor"))
        session.add(Asset(tenant_id=tenant_id, asset_ref="router-01", label="Router"))
        session.commit()
    principal = SensorPrincipal(
        sensor_id=str(sensor_id),
        tenant_id=str(tenant_id),
        allowed_assets=frozenset({"router-01"}),
        allowed_event_families=frozenset({"arp_identity_change"}),
        active=True,
    )
    return engine, principal


def make_event(event_id=None):
    return DefensiveEventEnvelope(
        event_id=event_id or uuid4(),
        event_family="arp_identity_change",
        asset_ref="router-01",
        observed_at=datetime.now(timezone.utc),
        sequence_number=1,
        change_observed=True,
        trusted_baseline_available=True,
    )


def test_persists_valid_event_using_verified_principal_scope():
    engine, principal = setup_context()
    with Session(engine) as session:
        with session.begin():
            result = persist_defensive_event(session, principal, make_event())
            assert result.status == "accepted"
            assert result.reason == "validated_and_staged"
    engine.dispose()


def test_duplicate_event_is_reported_without_second_insert():
    engine, principal = setup_context()
    event_id = uuid4()
    with Session(engine) as session:
        with session.begin():
            first = persist_defensive_event(session, principal, make_event(event_id))
            second = persist_defensive_event(session, principal, make_event(event_id))
            assert first.status == "accepted"
            assert second.status == "duplicate"
    engine.dispose()


def test_event_outside_principal_asset_scope_is_rejected():
    engine, principal = setup_context()
    with Session(engine) as session:
        result = persist_defensive_event(
            session, principal, make_event().model_copy(update={"asset_ref": "other-host"})
        )
        assert result.status == "rejected"
        assert result.reason == "asset_not_authorized"
    engine.dispose()


def test_inactive_sensor_is_rejected():
    engine, principal = setup_context()
    inactive = SensorPrincipal(
        sensor_id=principal.sensor_id,
        tenant_id=principal.tenant_id,
        allowed_assets=principal.allowed_assets,
        allowed_event_families=principal.allowed_event_families,
        active=False,
    )
    with Session(engine) as session:
        result = persist_defensive_event(session, inactive, make_event())
        assert result.status == "rejected"
        assert result.reason == "sensor_inactive"
    engine.dispose()


def test_invalid_principal_identifiers_are_rejected():
    engine, principal = setup_context()
    invalid = SensorPrincipal(
        sensor_id="not-a-uuid",
        tenant_id=principal.tenant_id,
        allowed_assets=principal.allowed_assets,
        allowed_event_families=principal.allowed_event_families,
        active=True,
    )
    with Session(engine) as session:
        result = persist_defensive_event(session, invalid, make_event())
        assert result.status == "rejected"
        assert result.reason == "identity_invalid"
    engine.dispose()
