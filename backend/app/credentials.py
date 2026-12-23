"""Server-side sensor credential hashing and verification.

Only derived hashes and salts belong in persistence. Callers must never log,
return, or commit the presented secret. This module does not issue credentials,
load principals, or expose an HTTP authentication endpoint.
"""
from __future__ import annotations

import hashlib
import hmac
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Protocol


DEFAULT_ITERATIONS = 210_000
SALT_BYTES = 16
DERIVED_BYTES = 32
MIN_SECRET_BYTES = 32
MAX_SECRET_BYTES = 256


@dataclass(frozen=True)
class DerivedCredential:
    salt: bytes
    secret_hash: bytes
    iterations: int


class CredentialRecord(Protocol):
    secret_salt: bytes
    secret_hash: bytes
    hash_iterations: int
    expires_at: datetime | None
    revoked_at: datetime | None
    active: bool


def derive_sensor_secret(
    secret: str | bytes,
    *,
    salt: bytes | None = None,
    iterations: int = DEFAULT_ITERATIONS,
) -> DerivedCredential:
    """Derive a storage-safe verifier from a high-entropy sensor secret."""
    raw = secret.encode("utf-8") if isinstance(secret, str) else secret
    if not isinstance(raw, bytes) or not MIN_SECRET_BYTES <= len(raw) <= MAX_SECRET_BYTES:
        raise ValueError("sensor_secret_length_invalid")
    if not 100_000 <= iterations <= 2_000_000:
        raise ValueError("hash_iterations_out_of_range")
    actual_salt = os.urandom(SALT_BYTES) if salt is None else salt
    if not isinstance(actual_salt, bytes) or len(actual_salt) != SALT_BYTES:
        raise ValueError("salt_length_invalid")
    digest = hashlib.pbkdf2_hmac("sha256", raw, actual_salt, iterations, dklen=DERIVED_BYTES)
    return DerivedCredential(salt=actual_salt, secret_hash=digest, iterations=iterations)


def verify_sensor_secret(
    record: CredentialRecord,
    presented_secret: str | bytes,
    *,
    now: datetime | None = None,
) -> bool:
    """Verify a presented secret without exposing secret material.

    A dummy derivation is performed for malformed input to keep the rejection
    path reasonably uniform. Account/sensor authorization remains a separate
    server-side responsibility.
    """
    raw = presented_secret.encode("utf-8") if isinstance(presented_secret, str) else presented_secret
    if not isinstance(raw, bytes) or not MIN_SECRET_BYTES <= len(raw) <= MAX_SECRET_BYTES:
        raw = b"invalid-credential-input-padding-value"
    try:
        candidate = hashlib.pbkdf2_hmac(
            "sha256",
            raw,
            record.secret_salt,
            record.hash_iterations,
            dklen=len(record.secret_hash),
        )
        matches = hmac.compare_digest(candidate, record.secret_hash)
    except (TypeError, ValueError):
        return False

    current = now or datetime.now(timezone.utc)
    if current.tzinfo is None or current.utcoffset() is None:
        return False
    expiry = record.expires_at
    if expiry is not None and (expiry.tzinfo is None or expiry.utcoffset() is None):
        return False
    if record.revoked_at is not None:
        return False
    if not record.active:
        return False
    if expiry is not None and expiry <= current:
        return False
    return matches
