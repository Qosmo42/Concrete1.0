from dataclasses import fields
from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.oidc_pre_auth import (
    OIDCLoginCallbackContext,
    OIDCLoginStart,
    consume_oidc_login_callback,
    start_oidc_login,
)
from app.persistence import Base, Tenant


TEST_KEY = b"MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="


def make_engine():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _record):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def test_public_start_context_never_contains_pkce_verifier():
    engine = make_engine()
    with Session(engine) as session:
        tenant = Tenant(name="preauth tenant")
        session.add(tenant)
        session.flush()
        started = start_oidc_login(
            session, tenant_id=tenant.id, pkce_encryption_key=TEST_KEY,
        )
        names = {item.name for item in fields(OIDCLoginStart)}
        assert "pkce_verifier" not in names
        assert started.tenant_id == tenant.id
        assert started.state and started.nonce and started.pkce_challenge
        assert started.browser_binding_token
        rendered = repr(started)
        assert started.state not in rendered
        assert started.nonce not in rendered
        assert started.browser_binding_token not in rendered
    engine.dispose()


def test_callback_requires_original_binding_and_consumes_once():
    engine = make_engine()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        tenant = Tenant(name="callback tenant")
        session.add(tenant)
        session.flush()
        started = start_oidc_login(
            session, tenant_id=tenant.id, pkce_encryption_key=TEST_KEY, now=now,
        )
        assert consume_oidc_login_callback(
            session, state=started.state, browser_binding_token=None,
            pkce_encryption_key=TEST_KEY, now=now,
        ) is None
        assert consume_oidc_login_callback(
            session, state=started.state, browser_binding_token="wrong-binding",
            pkce_encryption_key=TEST_KEY, now=now,
        ) is None
        consumed = consume_oidc_login_callback(
            session, state=started.state,
            browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=TEST_KEY, now=now + timedelta(seconds=1),
        )
        assert isinstance(consumed, OIDCLoginCallbackContext)
        assert consumed.tenant_id == tenant.id
        assert consumed.pkce_verifier
        rendered = repr(consumed)
        assert consumed.nonce not in rendered
        assert consumed.pkce_verifier not in rendered
        assert consumed.nonce == started.nonce
        assert consumed.pkce_challenge == started.pkce_challenge
        assert consume_oidc_login_callback(
            session, state=started.state,
            browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=TEST_KEY, now=now + timedelta(seconds=2),
        ) is None
    engine.dispose()


def test_callback_rejects_expired_state_and_wrong_encryption_key():
    engine = make_engine()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    wrong_key = b"YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODk="
    with Session(engine) as session:
        tenant = Tenant(name="expiry tenant")
        session.add(tenant)
        session.flush()
        expired = start_oidc_login(
            session, tenant_id=tenant.id, pkce_encryption_key=TEST_KEY,
            now=now, lifetime=timedelta(minutes=1),
        )
        assert consume_oidc_login_callback(
            session, state=expired.state,
            browser_binding_token=expired.browser_binding_token,
            pkce_encryption_key=TEST_KEY, now=now + timedelta(minutes=1),
        ) is None
        wrong_key_started = start_oidc_login(
            session, tenant_id=tenant.id, pkce_encryption_key=TEST_KEY, now=now,
        )
        assert consume_oidc_login_callback(
            session, state=wrong_key_started.state,
            browser_binding_token=wrong_key_started.browser_binding_token,
            pkce_encryption_key=wrong_key, now=now,
        ) is None
    engine.dispose()
