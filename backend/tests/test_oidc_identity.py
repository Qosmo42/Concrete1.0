from datetime import datetime, timezone
import hashlib
from uuid import uuid4

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.oidc_identity import resolve_verified_oidc_admin
from app.persistence import AdminPermissionGrant, AdminUser, Base, Tenant


ISSUER = "https://id.example.invalid"
CLIENT_ID = "mitma-test-client"
SUBJECT = "synthetic-admin-subject"
NONCE = "synthetic-one-time-nonce"


def setup_db():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def seed_admin(session):
    tenant = Tenant(name="OIDC adapter tenant")
    session.add(tenant)
    session.flush()
    admin = AdminUser(
        tenant_id=tenant.id,
        email_normalized="oidc-admin@example.invalid",
        identity_provider=ISSUER,
        subject_id=SUBJECT,
        display_name="Synthetic OIDC Admin",
        role="security_analyst",
        active=True,
        created_at=datetime.now(timezone.utc),
    )
    session.add(admin)
    session.flush()
    session.add(AdminPermissionGrant(
        tenant_id=tenant.id,
        admin_user_id=admin.id,
        permission="events.read",
    ))
    session.flush()
    return tenant, admin


def claims(**overrides):
    now = datetime.now(timezone.utc).timestamp()
    result = {
        "iss": ISSUER,
        "sub": SUBJECT,
        "aud": CLIENT_ID,
        "iat": now - 10,
        "exp": now + 300,
        "nonce": NONCE,
    }
    result.update(overrides)
    return result


def nonce_hash():
    return hashlib.sha256(NONCE.encode("utf-8")).digest()


def test_verified_claims_resolve_tenant_scoped_admin():
    engine = setup_db()
    with Session(engine) as session:
        tenant, admin = seed_admin(session)
        principal = resolve_verified_oidc_admin(
            session,
            tenant_id=tenant.id,
            verified_claims=claims(),
            expected_issuer=ISSUER,
            client_id=CLIENT_ID,
            expected_nonce_hash=nonce_hash(),
        )
        assert principal is not None
        assert principal.admin_user_id == admin.id
        assert principal.tenant_id == tenant.id
        assert principal.custom_permissions == frozenset({"events.read"})
    engine.dispose()


def test_invalid_nonce_fails_closed_without_admin_lookup():
    engine = setup_db()
    with Session(engine) as session:
        tenant, _admin = seed_admin(session)
        result = resolve_verified_oidc_admin(
            session,
            tenant_id=tenant.id,
            verified_claims=claims(nonce="wrong-nonce"),
            expected_issuer=ISSUER,
            client_id=CLIENT_ID,
            expected_nonce_hash=nonce_hash(),
        )
        assert result is None
    engine.dispose()


def test_unregistered_subject_is_not_auto_provisioned():
    engine = setup_db()
    with Session(engine) as session:
        tenant, _admin = seed_admin(session)
        result = resolve_verified_oidc_admin(
            session,
            tenant_id=tenant.id,
            verified_claims=claims(sub="unknown-subject"),
            expected_issuer=ISSUER,
            client_id=CLIENT_ID,
            expected_nonce_hash=nonce_hash(),
        )
        assert result is None
    engine.dispose()


def test_wrong_issuer_or_audience_fails_closed():
    engine = setup_db()
    with Session(engine) as session:
        tenant, _admin = seed_admin(session)
        for token_claims in (
            claims(iss="https://attacker.example.invalid"),
            claims(aud="another-client"),
        ):
            result = resolve_verified_oidc_admin(
                session,
                tenant_id=tenant.id,
                verified_claims=token_claims,
                expected_issuer=ISSUER,
                client_id=CLIENT_ID,
                expected_nonce_hash=nonce_hash(),
            )
            assert result is None
    engine.dispose()


def test_external_identity_cannot_cross_tenant_boundary():
    engine = setup_db()
    with Session(engine) as session:
        _tenant, _admin = seed_admin(session)
        other_tenant = Tenant(name="Separate OIDC tenant")
        session.add(other_tenant)
        session.flush()
        result = resolve_verified_oidc_admin(
            session,
            tenant_id=other_tenant.id,
            verified_claims=claims(),
            expected_issuer=ISSUER,
            client_id=CLIENT_ID,
            expected_nonce_hash=nonce_hash(),
        )
        assert result is None
    engine.dispose()
