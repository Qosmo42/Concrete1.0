from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session

from app.admin_operations import set_sensor_active_as_admin
from app.admin_rbac import AdminPrincipal
from app.persistence import AdminUser, AuditRecord, Base, Sensor, Tenant


def setup_db():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def seed(session, *, role="tenant_admin", active=True):
    tenant = Tenant(name=f"Operations tenant {uuid4()}")
    session.add(tenant)
    session.flush()
    admin = AdminUser(
        tenant_id=tenant.id,
        email_normalized=f"{uuid4()}@example.invalid",
        identity_provider="https://id.example.invalid",
        subject_id=str(uuid4()),
        display_name="Synthetic operator",
        role=role,
        active=active,
        created_at=datetime.now(timezone.utc),
    )
    sensor = Sensor(tenant_id=tenant.id, label="Synthetic sensor", active=True)
    session.add_all([admin, sensor])
    session.flush()
    principal = AdminPrincipal(
        admin_user_id=admin.id,
        tenant_id=tenant.id,
        role=admin.role,
        active=admin.active,
    )
    return tenant, admin, sensor, principal


def test_authorized_admin_operation_records_exact_admin_identity():
    engine = setup_db()
    with Session(engine) as session:
        tenant, admin, sensor, principal = seed(session)
        result = set_sensor_active_as_admin(
            session, principal=principal, sensor_id=sensor.id, active=False
        )
        assert result.allowed
        assert result.changed
        assert sensor.active is False
        audit = session.scalar(
            select(AuditRecord).where(AuditRecord.action == "sensor.deactivated")
        )
        assert audit is not None
        assert audit.admin_user_id == admin.id
        assert audit.tenant_id == tenant.id
        assert audit.actor_type == "administrator"
    engine.dispose()


def test_read_only_admin_cannot_change_sensor_or_create_audit():
    engine = setup_db()
    with Session(engine) as session:
        _tenant, _admin, sensor, principal = seed(session, role="read_only")
        result = set_sensor_active_as_admin(
            session, principal=principal, sensor_id=sensor.id, active=False
        )
        assert not result.allowed
        assert result.reason == "permission_denied"
        assert sensor.active is True
        assert session.scalar(select(AuditRecord)) is None
    engine.dispose()


def test_inactive_admin_cannot_change_sensor():
    engine = setup_db()
    with Session(engine) as session:
        _tenant, _admin, sensor, principal = seed(session, active=False)
        result = set_sensor_active_as_admin(
            session, principal=principal, sensor_id=sensor.id, active=False
        )
        assert not result.allowed
        assert result.reason == "administrator_inactive"
        assert sensor.active is True
    engine.dispose()


def test_admin_operation_cannot_change_sensor_in_another_tenant():
    engine = setup_db()
    with Session(engine) as session:
        _tenant, _admin, _sensor, principal = seed(session)
        other_tenant = Tenant(name=f"Foreign tenant {uuid4()}")
        session.add(other_tenant)
        session.flush()
        foreign_sensor = Sensor(
            tenant_id=other_tenant.id, label="Foreign sensor", active=True
        )
        session.add(foreign_sensor)
        session.flush()
        result = set_sensor_active_as_admin(
            session, principal=principal, sensor_id=foreign_sensor.id, active=False
        )
        assert result.allowed
        assert not result.changed
        assert foreign_sensor.active is True
        assert session.scalar(select(AuditRecord)) is None
    engine.dispose()
