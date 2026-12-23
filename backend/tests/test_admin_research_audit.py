from datetime import datetime, timezone
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.admin_rbac import AdminPrincipal
from app.admin_research_audit import list_research_audit_as_admin
from app.persistence import AIResearchExperimentAudit, Base, Tenant


def make_engine():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def add_event(session, *, tenant_id, experiment_id):
    record = AIResearchExperimentAudit(
        id=uuid4(),
        tenant_id=tenant_id,
        experiment_id=experiment_id,
        action="created",
        report_sha256="a" * 64,
        actor_ref="admin-subject-ref",
        created_at=datetime.now(timezone.utc),
    )
    session.add(record)
    session.flush()
    return record


def principal(tenant_id, *, role="security_analyst", active=True):
    return AdminPrincipal(
        admin_user_id=uuid4(),
        tenant_id=tenant_id,
        role=role,
        active=active,
    )


def test_admin_audit_reader_returns_only_events_for_principal_tenant():
    engine = make_engine()
    with Session(engine) as session:
        tenant_a = Tenant(name="audit tenant A")
        tenant_b = Tenant(name="audit tenant B")
        session.add_all([tenant_a, tenant_b])
        session.flush()
        add_event(session, tenant_id=tenant_a.id, experiment_id="tenant-a-event")
        add_event(session, tenant_id=tenant_b.id, experiment_id="tenant-b-event")
        add_event(session, tenant_id=None, experiment_id="legacy-unscoped-event")

        result = list_research_audit_as_admin(
            session, principal=principal(tenant_a.id), limit=10
        )

        assert result.allowed
        assert result.reason == "authorized"
        assert [item.experiment_id for item in result.events] == ["tenant-a-event"]
        assert result.events[0].action == "created"
        assert result.events[0].report_sha256 == "a" * 64
    engine.dispose()


@pytest.mark.parametrize("role", ["unknown_role", "read_only_unprivileged"])
def test_admin_audit_reader_denies_roles_without_audit_permission(role):
    engine = make_engine()
    with Session(engine) as session:
        tenant = Tenant(name=f"denied audit tenant {role}")
        session.add(tenant)
        session.flush()
        add_event(session, tenant_id=tenant.id, experiment_id="private-event")

        result = list_research_audit_as_admin(
            session, principal=principal(tenant.id, role=role)
        )

        assert not result.allowed
        assert result.reason == "permission_denied"
        assert result.events == ()
    engine.dispose()


def test_admin_audit_reader_denies_inactive_administrator():
    engine = make_engine()
    with Session(engine) as session:
        tenant = Tenant(name="inactive audit tenant")
        session.add(tenant)
        session.flush()
        result = list_research_audit_as_admin(
            session, principal=principal(tenant.id, active=False)
        )
        assert not result.allowed
        assert result.reason == "administrator_inactive"
        assert result.events == ()
    engine.dispose()


@pytest.mark.parametrize(
    ("limit", "offset"),
    [(0, 0), (101, 0), (True, 0), (1, -1), (1, True), (1, 1000001)],
)
def test_admin_audit_reader_rejects_invalid_pagination(limit, offset):
    engine = make_engine()
    with Session(engine) as session:
        tenant = Tenant(name=f"pagination audit tenant {limit}-{offset}")
        session.add(tenant)
        session.flush()
        with pytest.raises(ValueError):
            list_research_audit_as_admin(
                session,
                principal=principal(tenant.id),
                limit=limit,
                offset=offset,
            )
    engine.dispose()
