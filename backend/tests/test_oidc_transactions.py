import base64
import hashlib
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.oidc_transactions import (
    begin_oidc_transaction,
    consume_oidc_transaction,
    validate_oidc_nonce,
)
from app.persistence import Base, Tenant


TEST_PKCE_KEY = b"MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="


def setup_db():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def seed_tenant(session):
    tenant = Tenant(name="OIDC transaction tenant")
    session.add(tenant)
    session.flush()
    return tenant


def test_begin_oidc_transaction_creates_random_state_nonce_and_s256_pkce():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        tenant = seed_tenant(session)
        first = begin_oidc_transaction(session, tenant_id=tenant.id, pkce_encryption_key=TEST_PKCE_KEY, now=now)
        second = begin_oidc_transaction(session, tenant_id=tenant.id, pkce_encryption_key=TEST_PKCE_KEY, now=now)
        assert first.state != second.state
        assert first.nonce != second.nonce
        assert first.pkce_verifier != second.pkce_verifier
        assert first.browser_binding_token != second.browser_binding_token
        rendered = repr(first)
        for secret in (first.state, first.nonce, first.pkce_verifier, first.browser_binding_token):
            assert secret not in rendered
        expected = base64.urlsafe_b64encode(
            hashlib.sha256(first.pkce_verifier.encode("ascii")).digest()
        ).rstrip(b"=").decode("ascii")
        assert first.pkce_challenge == expected
        assert len(first.pkce_challenge) == 43
    engine.dispose()


def test_oidc_state_is_one_time_and_nonce_is_verified_by_hash():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        tenant = seed_tenant(session)
        started = begin_oidc_transaction(session, tenant_id=tenant.id, pkce_encryption_key=TEST_PKCE_KEY, now=now)
        consumed = consume_oidc_transaction(
            session, state=started.state, browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=TEST_PKCE_KEY,
            now=now + timedelta(seconds=10),
        )
        assert consumed is not None
        assert consumed.tenant_id == tenant.id
        assert consumed.pkce_challenge == started.pkce_challenge
        assert consumed.pkce_verifier == started.pkce_verifier
        assert consumed.nonce == started.nonce
        rendered = repr(consumed)
        assert consumed.nonce not in rendered
        assert consumed.pkce_verifier not in rendered
        assert validate_oidc_nonce(
            expected_hash=consumed.nonce_hash, presented_nonce=started.nonce,
        )
        assert not validate_oidc_nonce(
            expected_hash=consumed.nonce_hash, presented_nonce="incorrect",
        )
        assert consume_oidc_transaction(
            session, state=started.state, browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=TEST_PKCE_KEY,
            now=now + timedelta(seconds=11),
        ) is None
    engine.dispose()


def test_expired_or_unknown_oidc_state_is_rejected():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        tenant = seed_tenant(session)
        started = begin_oidc_transaction(
            session, tenant_id=tenant.id, pkce_encryption_key=TEST_PKCE_KEY,
            now=now, lifetime=timedelta(minutes=1),
        )
        assert consume_oidc_transaction(
            session, state=started.state, browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=TEST_PKCE_KEY,
            now=now + timedelta(minutes=1),
        ) is None
        assert consume_oidc_transaction(
            session, state="unknown-state", browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=TEST_PKCE_KEY,
            now=now,
        ) is None
    engine.dispose()


def test_oidc_transaction_rejects_unknown_tenant_and_invalid_lifetime():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        try:
            begin_oidc_transaction(session, tenant_id=uuid4(), pkce_encryption_key=TEST_PKCE_KEY, now=now)
            assert False, "unknown tenant should be rejected"
        except ValueError:
            pass
        tenant = seed_tenant(session)
        for lifetime in (timedelta(0), timedelta(minutes=11)):
            try:
                begin_oidc_transaction(
                    session, tenant_id=tenant.id,
                    pkce_encryption_key=TEST_PKCE_KEY, now=now, lifetime=lifetime,
                )
                assert False, "invalid lifetime should be rejected"
            except ValueError:
                pass
    engine.dispose()



def test_pkce_verifier_is_encrypted_at_rest_and_wrong_key_fails_closed():
    from sqlalchemy import select
    from app.persistence import AdminAuthTransaction

    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    wrong_key = b"YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODk="
    with Session(engine) as session:
        tenant = seed_tenant(session)
        started = begin_oidc_transaction(
            session, tenant_id=tenant.id, pkce_encryption_key=TEST_PKCE_KEY, now=now,
        )
        stored = session.scalar(
            select(AdminAuthTransaction).where(
                AdminAuthTransaction.id == started.transaction_id
            )
        )
        assert stored is not None
        assert stored.pkce_verifier_ciphertext != started.pkce_verifier.encode("ascii")
        assert started.pkce_verifier.encode("ascii") not in stored.pkce_verifier_ciphertext
        assert stored.nonce_ciphertext is not None
        assert stored.nonce_ciphertext != started.nonce.encode("ascii")
        assert started.nonce.encode("ascii") not in stored.nonce_ciphertext
        assert consume_oidc_transaction(
            session, state=started.state, browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=wrong_key, now=now,
        ) is None
        consumed = consume_oidc_transaction(
            session, state=started.state, browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=TEST_PKCE_KEY, now=now,
        )
        assert consumed is not None
        assert consumed.pkce_verifier == started.pkce_verifier
    engine.dispose()


def test_rejects_invalid_pkce_encryption_key():
    engine = setup_db()
    with Session(engine) as session:
        tenant = seed_tenant(session)
        for key in (b"not-a-fernet-key", "not-bytes"):
            try:
                begin_oidc_transaction(
                    session, tenant_id=tenant.id, pkce_encryption_key=key,
                )
                assert False, "invalid encryption key should be rejected"
            except ValueError:
                pass
    engine.dispose()



def test_oidc_transaction_rejects_missing_or_wrong_browser_binding():
    engine = setup_db()
    now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        tenant = seed_tenant(session)
        started = begin_oidc_transaction(
            session, tenant_id=tenant.id,
            pkce_encryption_key=TEST_PKCE_KEY, now=now,
        )
        assert consume_oidc_transaction(
            session, state=started.state, browser_binding_token="wrong-browser",
            pkce_encryption_key=TEST_PKCE_KEY, now=now,
        ) is None
        consumed = consume_oidc_transaction(
            session, state=started.state,
            browser_binding_token=started.browser_binding_token,
            pkce_encryption_key=TEST_PKCE_KEY, now=now,
        )
        assert consumed is not None
    engine.dispose()
