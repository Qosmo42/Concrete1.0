from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.admin_http_security import validate_admin_mutation_request
from app.admin_rbac import AdminPrincipal
from app.admin_sessions import issue_admin_session
from app.persistence import AdminUser, Base, Tenant


def make_engine():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _record):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def test_mutation_requires_exact_origin_and_session_csrf():
    engine = make_engine()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    allowed = {"https://admin.example.test"}
    with Session(engine) as session:
        tenant = Tenant(name="http security tenant")
        session.add(tenant)
        session.flush()
        admin = AdminUser(
            tenant_id=tenant.id,
            email_normalized="admin@example.invalid",
            identity_provider="https://issuer.example.test",
            subject_id="admin-subject",
            display_name="Synthetic admin",
            role="tenant_admin",
            active=True,
            created_at=now,
        )
        session.add(admin)
        session.flush()
        principal = AdminPrincipal(
            admin_user_id=admin.id, tenant_id=tenant.id,
            role="tenant_admin", active=True,
        )
        issued = issue_admin_session(
            session, authenticated_admin=principal, now=now,
        )

        accepted = validate_admin_mutation_request(
            session, session_id=issued.session_id,
            origin="https://admin.example.test", allowed_origins=allowed,
            csrf_token=issued.csrf_token, now=now,
        )
        assert accepted.allowed
        assert accepted.reason == "request_protected"

        bad_origin = validate_admin_mutation_request(
            session, session_id=issued.session_id,
            origin="https://admin.example.test.attacker.invalid",
            allowed_origins=allowed, csrf_token=issued.csrf_token, now=now,
        )
        assert not bad_origin.allowed
        assert bad_origin.reason == "untrusted_origin"

        bad_csrf = validate_admin_mutation_request(
            session, session_id=issued.session_id,
            origin="https://admin.example.test", allowed_origins=allowed,
            csrf_token="wrong-token", now=now,
        )
        assert not bad_csrf.allowed
        assert bad_csrf.reason == "csrf_validation_failed"
    engine.dispose()


def test_mutation_rejects_missing_origin_csrf_and_unknown_session():
    engine = make_engine()
    with Session(engine) as session:
        result = validate_admin_mutation_request(
            session, session_id=uuid4(), origin=None,
            allowed_origins={"https://admin.example.test"},
            csrf_token=None,
        )
        assert not result.allowed
        assert result.reason == "untrusted_origin"
    engine.dispose()
