from datetime import datetime, timedelta, timezone
import hashlib
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session

from app.oidc_retention import purge_oidc_transactions
from app.persistence import AdminAuthTransaction, Base, Tenant


NOW = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)


def setup_db():
    engine = create_engine("sqlite+pysqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    return engine


def add_transaction(session, tenant_id, *, expires_at, consumed_at=None):
    record = AdminAuthTransaction(
        tenant_id=tenant_id,
        state_hash=hashlib.sha256(uuid4().bytes).digest(),
        nonce_hash=b"n" * 32,
        pkce_challenge="synthetic-pkce-challenge",
        created_at=NOW - timedelta(days=2),
        expires_at=expires_at,
        consumed_at=consumed_at,
    )
    session.add(record)
    session.flush()
    return record.id


def test_purges_only_records_past_expiry_retention_cutoff():
    engine = setup_db()
    with Session(engine) as session:
        tenant = Tenant(name="Retention tenant")
        session.add(tenant)
        session.flush()
        old_expired = add_transaction(
            session, tenant.id, expires_at=NOW - timedelta(days=3),
        )
        old_consumed = add_transaction(
            session, tenant.id,
            expires_at=NOW - timedelta(days=2),
            consumed_at=NOW - timedelta(days=2),
        )
        recent_expired = add_transaction(
            session, tenant.id, expires_at=NOW - timedelta(hours=12),
        )
        active = add_transaction(
            session, tenant.id, expires_at=NOW + timedelta(minutes=5),
        )

        removed = purge_oidc_transactions(session, now=NOW)
        remaining = set(session.scalars(
            select(AdminAuthTransaction.id)
        ).all())

        assert removed == 2
        assert old_expired not in remaining
        assert old_consumed not in remaining
        assert recent_expired in remaining
        assert active in remaining
    engine.dispose()


def test_cleanup_is_bounded_by_batch_size():
    engine = setup_db()
    with Session(engine) as session:
        tenant = Tenant(name="Bounded retention tenant")
        session.add(tenant)
        session.flush()
        ids = [
            add_transaction(
                session, tenant.id, expires_at=NOW - timedelta(days=3, minutes=i),
            )
            for i in range(4)
        ]

        removed = purge_oidc_transactions(
            session, now=NOW, retention=timedelta(0), batch_size=2,
        )
        remaining = set(session.scalars(
            select(AdminAuthTransaction.id)
        ).all())

        assert removed == 2
        assert len(remaining.intersection(ids)) == 2
    engine.dispose()


@pytest.mark.parametrize("batch_size", [0, -1, 5001, True, 1.5])
def test_rejects_invalid_batch_size(batch_size):
    engine = setup_db()
    with Session(engine) as session:
        with pytest.raises(ValueError):
            purge_oidc_transactions(session, now=NOW, batch_size=batch_size)
    engine.dispose()


def test_rejects_naive_time_and_excessive_retention():
    engine = setup_db()
    with Session(engine) as session:
        with pytest.raises(ValueError):
            purge_oidc_transactions(
                session, now=datetime(2026, 12, 20, 12, 0),
            )
        with pytest.raises(ValueError):
            purge_oidc_transactions(
                session, now=NOW, retention=timedelta(days=31),
            )
    engine.dispose()
