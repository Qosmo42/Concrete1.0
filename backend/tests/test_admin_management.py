from datetime import datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session

from app.admin_sessions import issue_admin_session, validate_admin_session
from app.admin_management import (
    grant_admin_permission,
    revoke_admin_permission,
    set_admin_active,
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


def add_admin(session, tenant_id, *, role="security_analyst", active=True):
    admin = AdminUser(
        tenant_id=tenant_id,
        email_normalized=f"{uuid4()}@example.invalid",
        identity_provider="https://id.example.invalid",
        subject_id=str(uuid4()),
        display_name="Synthetic administrator",
        role=role,
        active=active,
        created_at=datetime.now(timezone.utc),
    )
    session.add(admin)
    session.flush()
    return admin


def setup_actors(session):
    tenant = Tenant(name=f"Admin lifecycle tenant {uuid4()}")
    session.add(tenant)
    session.flush()
    actor = add_admin(session, tenant.id, role="tenant_admin")
    target = add_admin(session, tenant.id)
    principal = AdminPrincipal(
        admin_user_id=actor.id,
        tenant_id=tenant.id,
        role=actor.role,
        active=actor.active,
    )
    return tenant, actor, target, principal


def test_tenant_admin_can_deactivate_and_reactivate_another_admin_with_audit():
    engine = setup_db()
    with Session(engine) as session:
        tenant, actor, target, principal = setup_actors(session)
        disabled = set_admin_active(
            session, principal=principal, target_admin_id=target.id, active=False
        )
        assert disabled.allowed and disabled.changed
        assert target.active is False
        enabled = set_admin_active(
            session, principal=principal, target_admin_id=target.id, active=True
        )
        assert enabled.allowed and enabled.changed
        assert target.active is True
        records = session.scalars(
            select(AuditRecord).where(AuditRecord.admin_user_id == actor.id)
        ).all()
        assert {row.action for row in records} == {
            "admin.deactivated", "admin.activated"
        }
        assert all(row.tenant_id == tenant.id for row in records)
    engine.dispose()


def test_admin_cannot_deactivate_own_account():
    engine = setup_db()
    with Session(engine) as session:
        _tenant, actor, _target, principal = setup_actors(session)
        result = set_admin_active(
            session, principal=principal, target_admin_id=actor.id, active=False
        )
        assert not result.allowed
        assert result.reason == "self_deactivation_forbidden"
        assert actor.active is True
        assert session.scalar(select(AuditRecord)) is None
    engine.dispose()


def test_read_only_actor_cannot_manage_admin_accounts_or_permissions():
    engine = setup_db()
    with Session(engine) as session:
        tenant, actor, target, _principal = setup_actors(session)
        principal = AdminPrincipal(
            admin_user_id=actor.id, tenant_id=tenant.id,
            role="read_only", active=True,
        )
        result = grant_admin_permission(
            session, principal=principal, target_admin_id=target.id,
            permission="events.read",
        )
        assert not result.allowed
        assert result.reason == "permission_denied"
        assert session.scalar(select(AdminPermissionGrant)) is None
        assert session.scalar(select(AuditRecord)) is None
    engine.dispose()


def test_permission_grant_and_revocation_are_audited_and_tenant_scoped():
    engine = setup_db()
    with Session(engine) as session:
        tenant, actor, target, principal = setup_actors(session)
        granted = grant_admin_permission(
            session, principal=principal, target_admin_id=target.id,
            permission="events.read",
        )
        assert granted.allowed and granted.changed
        grant = session.scalar(select(AdminPermissionGrant))
        assert grant is not None
        assert grant.tenant_id == tenant.id
        assert grant.admin_user_id == target.id

        revoked = revoke_admin_permission(
            session, principal=principal, target_admin_id=target.id,
            permission="events.read",
        )
        assert revoked.allowed and revoked.changed
        assert session.scalar(select(AdminPermissionGrant)) is None
        actions = session.scalars(
            select(AuditRecord.action).where(AuditRecord.admin_user_id == actor.id)
        ).all()
        assert actions == ["admin.permission_granted", "admin.permission_revoked"]
    engine.dispose()


def test_unknown_permission_is_rejected_without_audit():
    engine = setup_db()
    with Session(engine) as session:
        _tenant, _actor, target, principal = setup_actors(session)
        result = grant_admin_permission(
            session, principal=principal, target_admin_id=target.id,
            permission="system.root",
        )
        assert not result.allowed
        assert result.reason == "unknown_permission"
        assert session.scalar(select(AdminPermissionGrant)) is None
        assert session.scalar(select(AuditRecord)) is None
    engine.dispose()


def test_cross_tenant_admin_cannot_be_modified():
    engine = setup_db()
    with Session(engine) as session:
        _tenant, _actor, _target, principal = setup_actors(session)
        other_tenant = Tenant(name=f"Other tenant {uuid4()}")
        session.add(other_tenant)
        session.flush()
        foreign_admin = add_admin(session, other_tenant.id)
        result = set_admin_active(
            session, principal=principal,
            target_admin_id=foreign_admin.id, active=False,
        )
        assert result.allowed and not result.changed
        assert foreign_admin.active is True
        assert session.scalar(select(AuditRecord)) is None
    engine.dispose()



def test_deactivation_revokes_all_existing_sessions_for_target_admin():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        _tenant, actor, target, actor_principal = setup_actors(session)
        target_principal = AdminPrincipal(
            admin_user_id=target.id,
            tenant_id=target.tenant_id,
            role=target.role,
            active=True,
        )
        issued = issue_admin_session(
            session, authenticated_admin=target_principal, now=now
        )
        result = set_admin_active(
            session,
            principal=actor_principal,
            target_admin_id=target.id,
            active=False,
        )
        assert result.allowed and result.changed
        stored = session.scalar(
            select(AdminSession).where(AdminSession.id == issued.session_id)
        )
        assert stored is not None
        assert stored.revoked_at is not None
        validation = validate_admin_session(
            session, bearer_token=issued.bearer_token,
            now=now + timedelta(minutes=1),
        )
        assert not validation.valid
        assert validation.reason == "invalid_session"
    engine.dispose()
