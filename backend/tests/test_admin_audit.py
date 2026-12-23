from datetime import datetime, timezone, timedelta
from uuid import uuid4

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.admin_audit import list_audit_history
from app.admin_rbac import AdminPrincipal
from app.persistence import AuditRecord, Base, Tenant


def setup_db():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def add_tenant_audit(session, tenant_id, action, created_at):
    record = AuditRecord(
        tenant_id=tenant_id,
        actor_type="administrator",
        action=action,
        target_ref="synthetic-target",
        outcome="success",
        created_at=created_at,
        metadata_safe={"safe": True},
    )
    session.add(record)
    session.flush()
    return record


def test_audit_reader_returns_only_own_tenant_and_is_bounded():
    engine = setup_db()
    with Session(engine) as session:
        tenant = Tenant(name="Audit tenant")
        other = Tenant(name="Other audit tenant")
        session.add_all([tenant, other])
        session.flush()
        now = datetime.now(timezone.utc)
        first = add_tenant_audit(session, tenant.id, "event.first", now)
        add_tenant_audit(session, tenant.id, "event.second", now + timedelta(seconds=1))
        add_tenant_audit(session, other.id, "foreign.event", now + timedelta(seconds=2))
        principal = AdminPrincipal(
            admin_user_id=uuid4(), tenant_id=tenant.id, role="security_analyst"
        )
        result = list_audit_history(session, principal=principal, page_size=1)
        assert result.allowed
        assert len(result.entries) == 1
        assert result.entries[0].action == "event.second"
        page_two = list_audit_history(
            session, principal=principal, page_size=1, offset=1
        )
        assert page_two.allowed
        assert page_two.entries[0].id == first.id
        assert all(entry.action != "foreign.event" for entry in result.entries + page_two.entries)
    engine.dispose()


def test_read_only_role_can_read_audit_history():
    engine = setup_db()
    with Session(engine) as session:
        tenant = Tenant(name="Read-only audit tenant")
        session.add(tenant)
        session.flush()
        add_tenant_audit(session, tenant.id, "audit.visible", datetime.now(timezone.utc))
        principal = AdminPrincipal(
            admin_user_id=uuid4(), tenant_id=tenant.id, role="read_only"
        )
        result = list_audit_history(session, principal=principal)
        assert result.allowed
        assert len(result.entries) == 1
    engine.dispose()


def test_inactive_admin_cannot_read_audit_history():
    engine = setup_db()
    with Session(engine) as session:
        tenant = Tenant(name="Inactive audit tenant")
        session.add(tenant)
        session.flush()
        principal = AdminPrincipal(
            admin_user_id=uuid4(), tenant_id=tenant.id, role="tenant_admin", active=False
        )
        result = list_audit_history(session, principal=principal)
        assert not result.allowed
        assert result.reason == "administrator_inactive"
    engine.dispose()


def test_invalid_pagination_is_rejected():
    engine = setup_db()
    with Session(engine) as session:
        tenant = Tenant(name="Pagination audit tenant")
        session.add(tenant)
        session.flush()
        principal = AdminPrincipal(
            admin_user_id=uuid4(), tenant_id=tenant.id, role="read_only"
        )
        assert list_audit_history(session, principal=principal, page_size=101).reason == "invalid_pagination"
        assert list_audit_history(session, principal=principal, offset=-1).reason == "invalid_pagination"
        assert list_audit_history(session, principal=principal, page_size=True).reason == "invalid_pagination"
    engine.dispose()
