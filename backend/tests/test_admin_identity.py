from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.admin_identity import load_admin_principal
from app.persistence import AdminPermissionGrant, AdminUser, Base, Tenant


def setup_db():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def seed_admin(session, *, active=True):
    tenant = Tenant(name="Admin identity tenant")
    session.add(tenant)
    session.flush()
    admin = AdminUser(
        tenant_id=tenant.id,
        email_normalized="admin@example.invalid",
        identity_provider="https://id.example.invalid",
        subject_id="stable-subject-123",
        display_name="Synthetic Admin",
        role="security_analyst",
        active=active,
        created_at=datetime.now(timezone.utc),
    )
    session.add(admin)
    session.flush()
    session.add(
        AdminPermissionGrant(
            tenant_id=tenant.id,
            admin_user_id=admin.id,
            permission="sensors.manage",
        )
    )
    session.flush()
    return tenant, admin


def test_loads_principal_from_verified_external_subject_and_db_grants():
    engine = setup_db()
    with Session(engine) as session:
        tenant, admin = seed_admin(session)
        principal = load_admin_principal(
            session,
            tenant_id=tenant.id,
            verified_issuer="https://id.example.invalid",
            verified_subject="stable-subject-123",
        )
        assert principal is not None
        assert principal.admin_user_id == admin.id
        assert principal.tenant_id == tenant.id
        assert principal.role == "security_analyst"
        assert principal.custom_permissions == frozenset({"sensors.manage"})
    engine.dispose()


def test_unknown_external_subject_is_not_provisioned_automatically():
    engine = setup_db()
    with Session(engine) as session:
        tenant, _admin = seed_admin(session)
        result = load_admin_principal(
            session,
            tenant_id=tenant.id,
            verified_issuer="https://id.example.invalid",
            verified_subject="unregistered-subject",
        )
        assert result is None
    engine.dispose()


def test_inactive_admin_cannot_obtain_principal():
    engine = setup_db()
    with Session(engine) as session:
        tenant, _admin = seed_admin(session, active=False)
        result = load_admin_principal(
            session,
            tenant_id=tenant.id,
            verified_issuer="https://id.example.invalid",
            verified_subject="stable-subject-123",
        )
        assert result is None
    engine.dispose()


def test_external_subject_is_scoped_to_tenant():
    engine = setup_db()
    with Session(engine) as session:
        tenant, _admin = seed_admin(session)
        other_tenant = Tenant(name="Other tenant")
        session.add(other_tenant)
        session.flush()
        result = load_admin_principal(
            session,
            tenant_id=other_tenant.id,
            verified_issuer="https://id.example.invalid",
            verified_subject="stable-subject-123",
        )
        assert result is None
    engine.dispose()


def test_blank_or_oversized_verified_claim_is_rejected():
    engine = setup_db()
    with Session(engine) as session:
        tenant, _admin = seed_admin(session)
        assert load_admin_principal(
            session,
            tenant_id=tenant.id,
            verified_issuer=" ",
            verified_subject="stable-subject-123",
        ) is None
        assert load_admin_principal(
            session,
            tenant_id=tenant.id,
            verified_issuer="https://id.example.invalid",
            verified_subject="x" * 256,
        ) is None
    engine.dispose()
