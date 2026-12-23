"""Construction of the maintained Authlib OIDC relying-party client.

This module registers a provider client only. It deliberately exposes no
login/callback routes and does not create browser sessions. The planned
DB-backed transaction flow must not call Authlib's Starlette convenience
`authorize_redirect` / `authorize_access_token` methods without a reviewed
adapter: those methods use the request session for state and related protocol
values. Keep state, nonce, browser binding, and PKCE verifier in the dedicated
server-side transaction store.
"""
from authlib.integrations.starlette_client import OAuth

from .oidc_config import OIDCProviderConfig, validate_oidc_provider_config

ADMIN_OIDC_CLIENT_NAME = "mitma_admin"


def register_admin_oidc_client(
    oauth: OAuth,
    config: OIDCProviderConfig,
    *,
    client_secret: str,
    production: bool = True,
):
    """Register and return the configured Authlib OIDC client.

    Provider metadata is discovered by Authlib from the configured issuer.
    The application must keep this client secret in deployment secret storage.
    Do not derive issuer, metadata URL, callback, or client ID from requests.
    """
    if not isinstance(oauth, OAuth):
        raise TypeError("oauth must be an Authlib Starlette OAuth registry.")
    validate_oidc_provider_config(config, production=production)
    if not isinstance(client_secret, str) or not client_secret.strip():
        raise ValueError("A confidential OIDC client secret is required.")

    metadata_url = (
        f"{config.issuer.rstrip('/')}/.well-known/openid-configuration"
    )
    oauth.register(
        name=ADMIN_OIDC_CLIENT_NAME,
        client_id=config.client_id,
        client_secret=client_secret,
        server_metadata_url=metadata_url,
        client_kwargs={
            "scope": "openid",
            "token_endpoint_auth_method": "client_secret_basic",
        },
    )
    client = oauth.create_client(ADMIN_OIDC_CLIENT_NAME)
    if client is None:
        raise RuntimeError("Authlib failed to register the administrator OIDC client.")
    return client
