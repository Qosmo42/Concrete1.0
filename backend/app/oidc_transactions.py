"""One-time OIDC authorization transaction primitives.

This module does not perform network requests, token exchange, JWT validation,
or login routing. A vetted OIDC client must retain the PKCE verifier in its
protected server-side transaction store and validate the ID token.
"""
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
import base64
import hashlib
import secrets
from hmac import compare_digest
from uuid import UUID, uuid4

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .persistence import AdminAuthTransaction, Tenant


@dataclass(frozen=True)
class OIDCTransactionStart:
    transaction_id: UUID
    state: str = field(repr=False)
    nonce: str = field(repr=False)
    pkce_verifier: str = field(repr=False)
    pkce_challenge: str
    browser_binding_token: str = field(repr=False)


@dataclass(frozen=True)
class ConsumedOIDCTransaction:
    tenant_id: UUID
    nonce_hash: bytes
    nonce: str = field(repr=False)
    pkce_challenge: str
    pkce_verifier: str = field(repr=False)


def _utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _digest(value: str) -> bytes:
    if not isinstance(value, str) or not value or len(value) > 512:
        raise ValueError("Invalid OIDC transaction value.")
    return hashlib.sha256(value.encode("utf-8")).digest()


def _pkce_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def _fernet(key: bytes) -> Fernet:
    if not isinstance(key, bytes):
        raise ValueError("PKCE encryption key must be bytes.")
    try:
        return Fernet(key)
    except (TypeError, ValueError) as exc:
        raise ValueError("PKCE encryption key must be a valid Fernet key.") from exc


def begin_oidc_transaction(
    session: Session,
    *,
    tenant_id: UUID,
    pkce_encryption_key: bytes,
    now: datetime | None = None,
    lifetime: timedelta = timedelta(minutes=5),
) -> OIDCTransactionStart:
    """Create a short-lived login transaction and encrypt its PKCE verifier."""
    cipher = _fernet(pkce_encryption_key)
    if lifetime <= timedelta(0) or lifetime > timedelta(minutes=10):
        raise ValueError("OIDC transaction lifetime must be between 0 and 10 minutes.")
    if session.get(Tenant, tenant_id) is None:
        raise ValueError("Unknown tenant.")
    current = _utc(now or datetime.now(timezone.utc))
    state = secrets.token_urlsafe(32)
    nonce = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    browser_binding_token = secrets.token_urlsafe(32)
    challenge = _pkce_challenge(verifier)
    record = AdminAuthTransaction(
        id=uuid4(),
        tenant_id=tenant_id,
        state_hash=_digest(state),
        nonce_hash=_digest(nonce),
        nonce_ciphertext=cipher.encrypt(nonce.encode("ascii")),
        pkce_challenge=challenge,
        pkce_verifier_ciphertext=cipher.encrypt(verifier.encode("ascii")),
        browser_binding_hash=_digest(browser_binding_token),
        created_at=current,
        expires_at=current + lifetime,
        consumed_at=None,
    )
    session.add(record)
    session.flush()
    return OIDCTransactionStart(
        transaction_id=record.id,
        state=state,
        nonce=nonce,
        pkce_verifier=verifier,
        pkce_challenge=challenge,
        browser_binding_token=browser_binding_token,
    )


def consume_oidc_transaction(
    session: Session,
    *,
    state: str,
    browser_binding_token: str,
    pkce_encryption_key: bytes,
    now: datetime | None = None,
) -> ConsumedOIDCTransaction | None:
    """Consume state only when its original browser binding is presented."""
    cipher = _fernet(pkce_encryption_key)
    try:
        state_hash = _digest(state)
    except ValueError:
        return None
    current = _utc(now or datetime.now(timezone.utc))
    record = session.scalar(
        select(AdminAuthTransaction).where(
            AdminAuthTransaction.state_hash == state_hash
        )
    )
    if (
        record is None
        or record.pkce_verifier_ciphertext is None
        or record.nonce_ciphertext is None
    ):
        return None
    try:
        binding_hash = _digest(browser_binding_token)
    except ValueError:
        return None
    if record.browser_binding_hash is None or not compare_digest(
        record.browser_binding_hash, binding_hash
    ):
        return None
    try:
        verifier = cipher.decrypt(record.pkce_verifier_ciphertext).decode("ascii")
        nonce = cipher.decrypt(record.nonce_ciphertext).decode("ascii")
    except (InvalidToken, UnicodeDecodeError):
        return None
    if _pkce_challenge(verifier) != record.pkce_challenge:
        return None
    result = session.execute(
        update(AdminAuthTransaction)
        .where(
            AdminAuthTransaction.id == record.id,
            AdminAuthTransaction.consumed_at.is_(None),
            AdminAuthTransaction.expires_at > current,
        )
        .values(consumed_at=current)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        return None
    session.flush()
    return ConsumedOIDCTransaction(
        tenant_id=record.tenant_id,
        nonce_hash=record.nonce_hash,
        nonce=nonce,
        pkce_challenge=record.pkce_challenge,
        pkce_verifier=verifier,
    )


def validate_oidc_nonce(*, expected_hash: bytes, presented_nonce: str) -> bool:
    """Compare the ID-token nonce to the hash retained in the consumed transaction."""
    try:
        candidate = _digest(presented_nonce)
    except ValueError:
        return False
    if not isinstance(expected_hash, bytes) or len(expected_hash) != 32:
        return False
    return compare_digest(expected_hash, candidate)
