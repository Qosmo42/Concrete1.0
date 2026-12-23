from datetime import datetime, timedelta, timezone
from hashlib import sha256

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session

from app.admin_oidc_flow import complete_admin_oidc_login
from app.oidc_config import OIDCProviderConfig
from app.oidc_pre_auth import start_oidc_login
from app.persistence import AdminAuthTransaction, AdminSession, AdminUser, Base, Tenant


NOW = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)
KEY = b"MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="
ISSUER = "https://identity.example.test/realm"
CLIENT_ID = "mitma-admin"


def make_engine():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _record):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def config():
    return OIDCProviderConfig(
        issuer=ISSUER,
        client_id=CLIENT_ID,
        redirect_uri="https://admin.example.test/auth/callback",
        allowed_post_login_redirects=frozenset(
            {"https://admin.example.test/dashboard"}
        ),
    )


class FakeAuthlibClient:
    def __init__(self, *, claims=None):
        self.metadata = {
            "issuer": ISSUER,
            "authorization_endpoint": "https://identity.example.test/authorize",
            "token_endpoint": "https://identity.example.test/token",
            "jwks_uri": "https://identity.example.test/jwks",
            "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["client_secret_basic"],
            "id_token_signing_alg_values_supported": ["RS256"],
        }
        self.claims = claims or {
            "iss": ISSUER,
            "sub": "immutable-admin-subject",
            "aud": CLIENT_ID,
            "exp": (NOW + timedelta(minutes=5)).timestamp(),
            "iat": NOW.timestamp(),
            "nonce": None,
        }
        self.exchange_count = 0

    async def load_server_metadata(self):
        return self.metadata

    async def fetch_access_token(self, **kwargs):
        self.exchange_count += 1
        self.fetch_kwargs = kwargs
        return {"access_token": "fake-access-token", "id_token": "fake-id-token"}

    async def parse_id_token(self, token, nonce, *, leeway=120):
        self.claims["nonce"] = nonce
        return self.claims


def seed_login(session):
    tenant = Tenant(name="end-to-end OIDC tenant")
    session.add(tenant)
    session.flush()
    admin = AdminUser(
        tenant_id=tenant.id,
        email_normalized="oidc-admin@example.invalid",
        identity_provider=ISSUER,
        subject_id="immutable-admin-subject",
        display_name="Pre-provisioned OIDC admin",
        role="tenant_admin",
        active=True,
        created_at=NOW,
    )
    session.add(admin)
    session.flush()
    started = start_oidc_login(
        session, tenant_id=tenant.id, pkce_encryption_key=KEY, now=NOW
    )
    session.commit()
    return tenant, admin, started


@pytest.mark.asyncio
async def test_complete_flow_consumes_state_verifies_identity_and_issues_session():
    engine = make_engine()
    with Session(engine) as session:
        tenant, admin, started = seed_login(session)
        client = FakeAuthlibClient()

        result = await complete_admin_oidc_login(
            session,
            state=started.state,
            browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=KEY,
            authorization_code="synthetic-auth-code",
            client=client,
            config=config(),
            now=NOW,
        )

        assert result is not None
        assert result.tenant_id == tenant.id
        assert result.session.bearer_token
        assert client.exchange_count == 1
        stored_session = session.get(AdminSession, result.session.session_id)
        assert stored_session is not None
        assert stored_session.admin_user_id == admin.id
        assert stored_session.token_hash != result.session.bearer_token.encode()
        transaction = session.scalar(
            select(AdminAuthTransaction).where(
                AdminAuthTransaction.state_hash == sha256(
                    started.state.encode()
                ).digest()
            )
        )
        assert transaction is not None and transaction.consumed_at is not None

        replay = await complete_admin_oidc_login(
            session,
            state=started.state,
            browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=KEY,
            authorization_code="replayed-auth-code",
            client=client,
            config=config(),
            now=NOW,
        )
        assert replay is None
        assert client.exchange_count == 1
        assert session.query(AdminSession).count() == 1
    engine.dispose()


@pytest.mark.asyncio
async def test_wrong_browser_binding_never_exchanges_code_or_issues_session():
    engine = make_engine()
    with Session(engine) as session:
        _tenant, _admin, started = seed_login(session)
        client = FakeAuthlibClient()
        result = await complete_admin_oidc_login(
            session,
            state=started.state,
            browser_binding_token="wrong-browser-binding",
            pkce_encryption_key=KEY,
            authorization_code="synthetic-auth-code",
            client=client,
            config=config(),
            now=NOW,
        )
        assert result is None
        assert client.exchange_count == 0
        assert session.query(AdminSession).count() == 0
    engine.dispose()


@pytest.mark.asyncio
async def test_invalid_verified_claims_consume_state_but_never_issue_session():
    engine = make_engine()
    with Session(engine) as session:
        _tenant, _admin, started = seed_login(session)
        client = FakeAuthlibClient()
        client.claims["iss"] = "https://wrong-issuer.example.test"
        with pytest.raises(ValueError, match="issuer"):
            await complete_admin_oidc_login(
                session,
                state=started.state,
                browser_binding_token=started.browser_binding_token,
                pkce_encryption_key=KEY,
                authorization_code="synthetic-auth-code",
                client=client,
                config=config(),
                now=NOW,
            )
        assert client.exchange_count == 1
        assert session.query(AdminSession).count() == 0
        transaction = session.scalar(
            select(AdminAuthTransaction).where(
                AdminAuthTransaction.state_hash == sha256(
                    started.state.encode()
                ).digest()
            )
        )
        assert transaction is not None and transaction.consumed_at is not None
    engine.dispose()


@pytest.mark.asyncio
async def test_unprovisioned_identity_does_not_receive_admin_session():
    engine = make_engine()
    with Session(engine) as session:
        _tenant, _admin, started = seed_login(session)
        client = FakeAuthlibClient()
        client.claims["sub"] = "not-provisioned"
        result = await complete_admin_oidc_login(
            session,
            state=started.state,
            browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=KEY,
            authorization_code="synthetic-auth-code",
            client=client,
            config=config(),
            now=NOW,
        )
        assert result is None
        assert client.exchange_count == 1
        assert session.query(AdminSession).count() == 0
    engine.dispose()
