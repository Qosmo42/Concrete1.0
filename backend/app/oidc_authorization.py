"""Build an OIDC authorization URL from MITMA's server-side transaction.

This adapter does not use Authlib's Starlette request-session convenience
methods. State, nonce, and PKCE challenge come from the persisted MITMA
transaction, so the matching verifier remains exclusively server-side.
"""
from collections.abc import Mapping
import re
from urllib.parse import parse_qs, urlsplit
from typing import Any, Protocol

from .oidc_config import (
    OIDCProviderConfig,
    require_exact_discovery_issuer,
    validate_oidc_discovery_metadata,
    validate_oidc_provider_config,
)
from .oidc_pre_auth import OIDCLoginStart


class AuthlibAuthorizationClient(Protocol):
    async def load_server_metadata(self) -> Mapping[str, Any]: ...

    async def create_authorization_url(
        self, redirect_uri: str, **kwargs: Any
    ) -> Mapping[str, Any]: ...


def _one_query_value(query: Mapping[str, list[str]], name: str) -> str | None:
    values = query.get(name)
    return values[0] if isinstance(values, list) and len(values) == 1 else None


async def build_oidc_authorization_url(
    client: AuthlibAuthorizationClient,
    transaction: OIDCLoginStart,
    *,
    config: OIDCProviderConfig,
    production: bool = True,
) -> str:
    """Return a validated provider URL carrying this transaction's values."""
    validate_oidc_provider_config(config, production=production)
    if not isinstance(transaction, OIDCLoginStart):
        raise TypeError("A server-side OIDC login-start transaction is required.")
    if (
        not isinstance(transaction.pkce_challenge, str)
        or not re.fullmatch(r"[A-Za-z0-9_-]{43}", transaction.pkce_challenge)
    ):
        raise ValueError("OIDC transaction does not contain a valid S256 challenge.")

    metadata = await client.load_server_metadata()
    if not isinstance(metadata, Mapping):
        raise ValueError("OIDC provider metadata is invalid.")
    require_exact_discovery_issuer(
        configured_issuer=config.issuer,
        discovered_issuer=metadata.get("issuer"),
    )
    validate_oidc_discovery_metadata(dict(metadata))

    result = await client.create_authorization_url(
        config.redirect_uri,
        response_type="code",
        scope="openid",
        state=transaction.state,
        nonce=transaction.nonce,
        code_challenge=transaction.pkce_challenge,
        code_challenge_method="S256",
    )
    if not isinstance(result, Mapping):
        raise ValueError("Authlib returned an invalid authorization response.")
    url = result.get("url")
    returned_state = result.get("state")
    if not isinstance(url, str) or not url or returned_state != transaction.state:
        raise ValueError("Authlib authorization response did not preserve transaction state.")

    expected_endpoint = urlsplit(metadata["authorization_endpoint"])
    actual_url = urlsplit(url)
    if (
        actual_url.scheme != expected_endpoint.scheme
        or actual_url.netloc != expected_endpoint.netloc
        or actual_url.path != expected_endpoint.path
        or actual_url.fragment
        or actual_url.username is not None
        or actual_url.password is not None
    ):
        raise ValueError("Authlib authorization URL does not match the trusted endpoint.")

    query = parse_qs(actual_url.query, keep_blank_values=True, strict_parsing=False)
    required = {
        "response_type": "code",
        "client_id": config.client_id,
        "redirect_uri": config.redirect_uri,
        "scope": "openid",
        "state": transaction.state,
        "nonce": transaction.nonce,
        "code_challenge": transaction.pkce_challenge,
        "code_challenge_method": "S256",
    }
    for name, expected in required.items():
        if _one_query_value(query, name) != expected:
            raise ValueError(f"OIDC authorization URL has an invalid {name} parameter.")
    return url
