from datetime import datetime, timezone

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.admin_login import establish_admin_session_after_oidc
from app.oidc_claims import VerifiedOIDCIdentity
from app.oidc_pre_auth import OIDCLoginCallbackContext
from app.persistence import AdminSession, AdminUser, Base, Tenant


def make_engine():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _record):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def test_verified_external_identity_maps_to_tenant_admin_and_new_session():
    engine = make_engine()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        tenant = Tenant(name="login service tenant")
        session.add(tenant)
        session.flush()
        admin = AdminUser(
            tenant_id=tenant.id,
            email_normalized="operator@example.invalid",
            identity_provider="https://issuer.example.test",
            subject_id="immutable-subject-001",
            display_name="Synthetic operator",
            role="tenant_admin",
            active=True,
            created_at=now,
        )
        session.add(admin)
        session.flush()
        transaction = OIDCLoginCallbackContext(
            tenant_id=tenant.id,
            nonce_hash=b"n" * 32,
            nonce="synthetic-login-nonce",
            pkce_challenge="c" * 43,
            pkce_verifier="synthetic-verifier",
        )
        identity = VerifiedOIDCIdentity(
            issuer="https://issuer.example.test",
            subject="immutable-subject-001",
            audience=("mitma-admin",),
        )
        result = establish_admin_session_after_oidc(
            session, transaction=transaction,
            verified_identity=identity, now=now,
        )
        assert result is not None
        assert result.tenant_id == tenant.id
        assert result.session.bearer_token
        stored = session.get(AdminSession, result.session.session_id)
        assert stored is not None
        assert stored.admin_user_id == admin.id
        assert stored.token_hash != result.session.bearer_token.encode()
    engine.dispose()


def test_unknown_or_inactive_external_identity_does_not_create_session():
    engine = make_engine()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        tenant = Tenant(name="denied login tenant")
        session.add(tenant)
        session.flush()
        transaction = OIDCLoginCallbackContext(
            tenant_id=tenant.id, nonce_hash=b"n" * 32,
            nonce="synthetic-login-nonce",
            pkce_challenge="c" * 43, pkce_verifier="synthetic-verifier",
        )
        unknown = VerifiedOIDCIdentity(
            issuer="https://issuer.example.test",
            subject="not-provisioned",
            audience=("mitma-admin",),
        )
        assert establish_admin_session_after_oidc(
            session, transaction=transaction,
            verified_identity=unknown, now=now,
        ) is None
        inactive = AdminUser(
            tenant_id=tenant.id,
            email_normalized="inactive@example.invalid",
            identity_provider="https://issuer.example.test",
            subject_id="inactive-subject",
            display_name="Inactive operator",
            role="tenant_admin",
            active=False,
            created_at=now,
        )
        session.add(inactive)
        session.flush()
        inactive_identity = VerifiedOIDCIdentity(
            issuer="https://issuer.example.test",
            subject="inactive-subject",
            audience=("mitma-admin",),
        )
        assert establish_admin_session_after_oidc(
            session, transaction=transaction,
            verified_identity=inactive_identity, now=now,
        ) is None
        assert session.query(AdminSession).count() == 0
    engine.dispose()


def test_cross_tenant_identity_is_not_resolved():
    engine = make_engine()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        tenant_a = Tenant(name="tenant A")
        tenant_b = Tenant(name="tenant B")
        session.add_all([tenant_a, tenant_b])
        session.flush()
        admin = AdminUser(
            tenant_id=tenant_a.id,
            email_normalized="same@example.invalid",
            identity_provider="https://issuer.example.test",
            subject_id="shared-subject",
            display_name="Tenant A admin",
            role="tenant_admin",
            active=True,
            created_at=now,
        )
        session.add(admin)
        session.flush()
        transaction = OIDCLoginCallbackContext(
            tenant_id=tenant_b.id, nonce_hash=b"n" * 32,
            nonce="synthetic-login-nonce",
            pkce_challenge="c" * 43, pkce_verifier="synthetic-verifier",
        )
        identity = VerifiedOIDCIdentity(
            issuer="https://issuer.example.test",
            subject="shared-subject",
            audience=("mitma-admin",),
        )
        assert establish_admin_session_after_oidc(
            session, transaction=transaction,
            verified_identity=identity, now=now,
        ) is None
        assert session.query(AdminSession).count() == 0
    engine.dispose()
