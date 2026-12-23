"""End-to-end, route-free administrator OIDC callback orchestration.

This service deliberately owns its database commit boundaries: the one-time
OIDC transaction is committed as consumed before any provider network call,
so a failed callback cannot replay the same state. A session is committed only
after Authlib has verified the ID token and the identity maps to an active,
pre-provisioned tenant administrator. HTTP cookies and routes remain outside.
"""
from datetime import datetime

from sqlalchemy.orm import Session

from .admin_login import AdminLoginResult, establish_admin_session_after_oidc
from .oidc_callback import AuthlibOIDCClient, exchange_and_verify_oidc_callback
from .oidc_config import OIDCProviderConfig
from .oidc_pre_auth import consume_oidc_login_callback


async def complete_admin_oidc_login(
    session: Session,
    *,
    state: str,
    browser_binding_token: str | None,
    pkce_encryption_key: bytes,
    authorization_code: str,
    client: AuthlibOIDCClient,
    config: OIDCProviderConfig,
    production: bool = True,
    now: datetime | None = None,
) -> AdminLoginResult | None:
    """Consume state once, verify with Authlib, and issue a DB-backed session.

    Use a dedicated request-scoped SQLAlchemy session. This function commits
    the consumed transaction before the external token exchange and commits
    the new administrator session only after all identity checks pass.
    """
    callback = consume_oidc_login_callback(
        session,
        state=state,
        browser_binding_token=browser_binding_token,
        pkce_encryption_key=pkce_encryption_key,
        now=now,
    )
    if callback is None:
        session.rollback()
        return None

    # Persist one-time consumption before leaving the database for the IdP.
    session.commit()
    try:
        identity = await exchange_and_verify_oidc_callback(
            client,
            callback,
            authorization_code=authorization_code,
            config=config,
            production=production,
            now=now,
        )
        result = establish_admin_session_after_oidc(
            session,
            transaction=callback,
            verified_identity=identity,
            now=now,
        )
        if result is None:
            session.rollback()
            return None
        session.commit()
        return result
    except Exception:
        session.rollback()
        raise


__all__ = ["complete_admin_oidc_login"]
