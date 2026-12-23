from datetime import datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session

from app.admin_sessions import (
    issue_admin_session,
    revoke_admin_session,
    rotate_session_csrf_token,
    validate_admin_session,
    validate_session_csrf_token,
)
from app.admin_rbac import AdminPrincipal
from app.persistence import AdminPermissionGrant, AdminSession, AdminUser, AuditRecord, Base, Tenant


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
    tenant = Tenant(name=f"Session tenant {uuid4()}")
    session.add(tenant)
    session.flush()
    admin = AdminUser(
        tenant_id=tenant.id,
        email_normalized=f"{uuid4()}@example.invalid",
        identity_provider="https://id.example.invalid",
        subject_id=str(uuid4()),
        display_name="Synthetic session admin",
        role="tenant_admin",
        active=active,
        created_at=datetime.now(timezone.utc),
    )
    session.add(admin)
    session.flush()
    principal = AdminPrincipal(
        admin_user_id=admin.id,
        tenant_id=tenant.id,
        role=admin.role,
        active=admin.active,
    )
    return tenant, admin, principal


def test_issue_persists_only_digest_and_validation_reloads_admin():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        tenant, admin, principal = seed_admin(session)
        issued = issue_admin_session(
            session, authenticated_admin=principal, now=now
        )
        stored = session.get(AdminSession, issued.session_id)
        assert stored is not None
        assert stored.token_hash != issued.bearer_token.encode()
        assert len(stored.token_hash) == 32
        assert stored.tenant_id == tenant.id
        assert stored.admin_user_id == admin.id

        result = validate_admin_session(
            session, bearer_token=issued.bearer_token,
            now=now + timedelta(minutes=1),
        )
        assert result.valid
        assert result.principal is not None
        assert result.principal.admin_user_id == admin.id
        assert result.principal.role == "tenant_admin"
        assert stored.last_seen_at is not None
    engine.dispose()


def test_expired_session_is_rejected_and_revoked():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        _tenant, _admin, principal = seed_admin(session)
        issued = issue_admin_session(
            session, authenticated_admin=principal, now=now,
            absolute_timeout=timedelta(hours=1),
        )
        result = validate_admin_session(
            session, bearer_token=issued.bearer_token,
            now=now + timedelta(hours=1),
        )
        assert not result.valid
        assert result.reason == "session_expired"
        stored = session.get(AdminSession, issued.session_id)
        assert stored.revoked_at is not None
    engine.dispose()


def test_idle_expiry_is_enforced():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        _tenant, _admin, principal = seed_admin(session)
        issued = issue_admin_session(
            session, authenticated_admin=principal, now=now,
            idle_timeout=timedelta(minutes=5),
        )
        result = validate_admin_session(
            session, bearer_token=issued.bearer_token,
            now=now + timedelta(minutes=5),
        )
        assert not result.valid
        assert result.reason == "session_expired"
    engine.dispose()


def test_deactivated_admin_cannot_continue_existing_session():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        _tenant, admin, principal = seed_admin(session)
        issued = issue_admin_session(
            session, authenticated_admin=principal, now=now
        )
        admin.active = False
        session.flush()
        result = validate_admin_session(
            session, bearer_token=issued.bearer_token,
            now=now + timedelta(minutes=1),
        )
        assert not result.valid
        assert result.reason == "administrator_inactive"
    engine.dispose()


def test_revocation_is_immediate_and_audited():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        _tenant, admin, principal = seed_admin(session)
        issued = issue_admin_session(
            session, authenticated_admin=principal, now=now
        )
        assert revoke_admin_session(
            session, bearer_token=issued.bearer_token,
            now=now + timedelta(minutes=1),
        )
        assert not revoke_admin_session(
            session, bearer_token=issued.bearer_token,
            now=now + timedelta(minutes=2),
        )
        result = validate_admin_session(
            session, bearer_token=issued.bearer_token,
            now=now + timedelta(minutes=2),
        )
        assert not result.valid
        audit = session.scalar(
            select(AuditRecord).where(AuditRecord.action == "admin.session_revoked")
        )
        assert audit is not None
        assert audit.admin_user_id == admin.id
    engine.dispose()


def test_invalid_timeout_and_inactive_admin_cannot_receive_session():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        _tenant, _admin, principal = seed_admin(session)
        try:
            issue_admin_session(
                session, authenticated_admin=principal, now=now,
                idle_timeout=timedelta(hours=2),
                absolute_timeout=timedelta(hours=1),
            )
        except ValueError:
            pass
        else:
            raise AssertionError("Expected invalid timeout to be rejected")

        _tenant2, _admin2, inactive_principal = seed_admin(session, active=False)
        try:
            issue_admin_session(
                session, authenticated_admin=inactive_principal, now=now
            )
        except ValueError:
            pass
        else:
            raise AssertionError("Expected inactive administrator to be rejected")
    engine.dispose()

def test_validation_reloads_role_and_custom_permissions_each_time():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        tenant, admin, principal = seed_admin(session)
        issued = issue_admin_session(
            session, authenticated_admin=principal, now=now
        )

        admin.role = "read_only"
        grant = AdminPermissionGrant(
            tenant_id=tenant.id,
            admin_user_id=admin.id,
            permission="sensors.manage",
        )
        session.add(grant)
        session.flush()

        refreshed = validate_admin_session(
            session, bearer_token=issued.bearer_token,
            now=now + timedelta(minutes=1),
        )
        assert refreshed.valid
        assert refreshed.principal is not None
        assert refreshed.principal.role == "read_only"
        assert "sensors.manage" in refreshed.principal.custom_permissions

        session.delete(grant)
        session.flush()
        refreshed_again = validate_admin_session(
            session, bearer_token=issued.bearer_token,
            now=now + timedelta(minutes=2),
        )
        assert refreshed_again.valid
        assert refreshed_again.principal is not None
        assert "sensors.manage" not in refreshed_again.principal.custom_permissions
    engine.dispose()




def test_csrf_token_is_bound_to_session_and_only_digest_is_stored():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        _tenant, _admin, principal = seed_admin(session)
        issued = issue_admin_session(session, authenticated_admin=principal, now=now)
        stored = session.get(AdminSession, issued.session_id)
        assert stored.csrf_token_hash is not None
        assert len(stored.csrf_token_hash) == 32
        assert stored.csrf_token_hash != issued.csrf_token.encode()
        assert validate_session_csrf_token(
            session, session_id=issued.session_id,
            presented_token=issued.csrf_token, now=now + timedelta(minutes=1),
        )
        assert not validate_session_csrf_token(
            session, session_id=uuid4(),
            presented_token=issued.csrf_token, now=now + timedelta(minutes=1),
        )
        assert not validate_session_csrf_token(
            session, session_id=issued.session_id,
            presented_token="wrong-token", now=now + timedelta(minutes=1),
        )
    engine.dispose()


def test_csrf_rotation_invalidates_previous_token_and_revoked_session():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        _tenant, _admin, principal = seed_admin(session)
        issued = issue_admin_session(session, authenticated_admin=principal, now=now)
        replacement = rotate_session_csrf_token(
            session, session_id=issued.session_id, now=now + timedelta(minutes=1),
        )
        assert replacement is not None and replacement != issued.csrf_token
        assert not validate_session_csrf_token(
            session, session_id=issued.session_id,
            presented_token=issued.csrf_token, now=now + timedelta(minutes=1),
        )
        assert validate_session_csrf_token(
            session, session_id=issued.session_id,
            presented_token=replacement, now=now + timedelta(minutes=1),
        )
        assert revoke_admin_session(
            session, bearer_token=issued.bearer_token, now=now + timedelta(minutes=2),
        )
        assert not validate_session_csrf_token(
            session, session_id=issued.session_id,
            presented_token=replacement, now=now + timedelta(minutes=2),
        )
        assert rotate_session_csrf_token(
            session, session_id=issued.session_id, now=now + timedelta(minutes=2),
        ) is None
    engine.dispose()


def test_csrf_token_rejected_after_admin_deactivation_or_expiry():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        _tenant, admin, principal = seed_admin(session)
        issued = issue_admin_session(
            session, authenticated_admin=principal, now=now,
            idle_timeout=timedelta(minutes=1),
            absolute_timeout=timedelta(minutes=2),
        )
        admin.active = False
        session.flush()
        assert not validate_session_csrf_token(
            session, session_id=issued.session_id,
            presented_token=issued.csrf_token, now=now + timedelta(minutes=1),
        )
        admin.active = True
        session.flush()
        assert not validate_session_csrf_token(
            session, session_id=issued.session_id,
            presented_token=issued.csrf_token, now=now + timedelta(minutes=2),
        )
    engine.dispose()
