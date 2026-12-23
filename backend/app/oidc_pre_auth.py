"""Server-side adapter between HTTP handlers and OIDC transaction storage.

The public start result intentionally excludes the PKCE verifier. A route may
send state/nonce/challenge to the configured OIDC client and place the binding
token only in the HttpOnly cookie. Callback consumption returns the verifier
only to trusted server code. This module does not exchange codes or validate
ID tokens, and it does not commit caller-owned SQL transactions.
"""
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy.orm import Session

from .oidc_transactions import begin_oidc_transaction, consume_oidc_transaction


@dataclass(frozen=True)
class OIDCLoginStart:
    tenant_id: UUID
    state: str = field(repr=False)
    nonce: str = field(repr=False)
    pkce_challenge: str
    browser_binding_token: str = field(repr=False)


@dataclass(frozen=True)
class OIDCLoginCallbackContext:
    tenant_id: UUID
    nonce_hash: bytes
    nonce: str = field(repr=False)
    pkce_challenge: str
    pkce_verifier: str = field(repr=False)


def start_oidc_login(
    session: Session,
    *,
    tenant_id: UUID,
    pkce_encryption_key: bytes,
    now: datetime | None = None,
    lifetime: timedelta = timedelta(minutes=5),
) -> OIDCLoginStart:
    """Create an OIDC transaction and return only browser-safe protocol data."""
    transaction = begin_oidc_transaction(
        session,
        tenant_id=tenant_id,
        pkce_encryption_key=pkce_encryption_key,
        now=now,
        lifetime=lifetime,
    )
    return OIDCLoginStart(
        tenant_id=tenant_id,
        state=transaction.state,
        nonce=transaction.nonce,
        pkce_challenge=transaction.pkce_challenge,
        browser_binding_token=transaction.browser_binding_token,
    )


def consume_oidc_login_callback(
    session: Session,
    *,
    state: str,
    browser_binding_token: str | None,
    pkce_encryption_key: bytes,
    now: datetime | None = None,
) -> OIDCLoginCallbackContext | None:
    """Require the original browser binding and consume the transaction once."""
    if not isinstance(browser_binding_token, str) or not browser_binding_token:
        return None
    consumed = consume_oidc_transaction(
        session,
        state=state,
        browser_binding_token=browser_binding_token,
        pkce_encryption_key=pkce_encryption_key,
        now=now,
    )
    if consumed is None:
        return None
    return OIDCLoginCallbackContext(
        tenant_id=consumed.tenant_id,
        nonce_hash=consumed.nonce_hash,
        nonce=consumed.nonce,
        pkce_challenge=consumed.pkce_challenge,
        pkce_verifier=consumed.pkce_verifier,
    )
