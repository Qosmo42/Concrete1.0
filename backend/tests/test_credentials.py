from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import pytest

from app.credentials import derive_sensor_secret, verify_sensor_secret


@dataclass
class Record:
    secret_salt: bytes
    secret_hash: bytes
    hash_iterations: int
    expires_at: datetime | None = None
    revoked_at: datetime | None = None
    active: bool = True


def make_record(secret="synthetic-test-sensor-secret-value-0001", **overrides):
    derived = derive_sensor_secret(secret, salt=b"0123456789abcdef", iterations=100_000)
    values = {
        "secret_salt": derived.salt,
        "secret_hash": derived.secret_hash,
        "hash_iterations": derived.iterations,
        "expires_at": None,
        "revoked_at": None,
        "active": True,
    }
    values.update(overrides)
    return Record(**values)


def test_verifies_correct_secret():
    record = make_record()
    assert verify_sensor_secret(record, "synthetic-test-sensor-secret-value-0001") is True


def test_rejects_wrong_secret():
    assert verify_sensor_secret(make_record(), "different-synthetic-secret-value-0002") is False


def test_rejects_expired_credential():
    now = datetime.now(timezone.utc)
    record = make_record(expires_at=now - timedelta(seconds=1))
    assert verify_sensor_secret(record, "synthetic-test-sensor-secret-value-0001", now=now) is False


def test_accepts_not_yet_expired_credential():
    now = datetime.now(timezone.utc)
    record = make_record(expires_at=now + timedelta(days=1))
    assert verify_sensor_secret(record, "synthetic-test-sensor-secret-value-0001", now=now) is True


def test_rejects_revoked_credential():
    record = make_record(revoked_at=datetime.now(timezone.utc))
    assert verify_sensor_secret(record, "synthetic-test-sensor-secret-value-0001") is False


def test_rejects_inactive_credential():
    assert verify_sensor_secret(make_record(active=False), "synthetic-test-sensor-secret-value-0001") is False


def test_rejects_short_secret_during_derivation():
    with pytest.raises(ValueError, match="sensor_secret_length_invalid"):
        derive_sensor_secret("too-short")


def test_random_salts_produce_different_verifiers():
    first = derive_sensor_secret("synthetic-test-sensor-secret-value-0001")
    second = derive_sensor_secret("synthetic-test-sensor-secret-value-0001")
    assert first.salt != second.salt
    assert first.secret_hash != second.secret_hash
