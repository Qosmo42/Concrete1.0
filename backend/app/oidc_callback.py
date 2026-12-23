"""Server-side Authlib authorization-code exchange and ID-token verification.

This adapter is deliberately route-free. It consumes only an already-bound
server-side callback context and returns a verified immutable identity; raw
OAuth tokens never leave this function.
"""
import base64
from datetime import datetime
import hashlib
import re
from hmac import compare_digest
from typing import Any, Mapping, Protocol

from .oidc_claims import VerifiedOIDCIdentity, validate_verified_id_token_claims
from .oidc_config import (
    OIDCProviderConfig,
    require_exact_discovery_issuer,
    validate_oidc_discovery_metadata,
    validate_oidc_provider_config,
)
from .oidc_pre_auth import OIDCLoginCallbackContext
from .oidc_transactions import validate_oidc_nonce


def _validate_pkce_context(callback: OIDCLoginCallbackContext) -> bool:
    verifier = callback.pkce_verifier
    challenge = callback.pkce_challenge
    if (
        not isinstance(verifier, str)
        or not re.fullmatch(r"[A-Za-z0-9._~-]{43,128}", verifier)
        or not isinstance(challenge, str)
        or not re.fullmatch(r"[A-Za-z0-9_-]{43}", challenge)
    ):
        return False
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    expected = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return compare_digest(expected, challenge)


ALLOWED_ID_TOKEN_ALGORITHMS = frozenset(
    {
        "RS256",
        "RS384",
        "RS512",
        "PS256",
        "PS384",
        "PS512",
        "ES256",
        "ES384",
        "ES512",
        "EdDSA",
    }
)


class AuthlibOIDCClient(Protocol):
    """Small protocol implemented by Authlib's registered Starlette OIDC app."""

    async def load_server_metadata(self) -> Mapping[str, Any]: ...

    async def fetch_access_token(self, **kwargs: Any) -> Mapping[str, Any]: ...

    async def parse_id_token(
        self, token: Mapping[str, Any], nonce: str, *, leeway: int = 120
    ) -> Mapping[str, Any] | None: ...


async def exchange_and_verify_oidc_callback(
    client: AuthlibOIDCClient,
    callback: OIDCLoginCallbackContext,
    *,
    authorization_code: str,
    config: OIDCProviderConfig,
    production: bool = True,
    now: datetime | None = None,
    clock_skew_seconds: int = 60,
) -> VerifiedOIDCIdentity:
    """Exchange a callback code and return identity only after Authlib validation.

    The caller must first durably consume the one-time state transaction and
    verify its browser-binding cookie. The callback context is server-only.
    """
    validate_oidc_provider_config(config, production=production)
    if (
        not isinstance(authorization_code, str)
        or not authorization_code
        or len(authorization_code) > 4096
        or any(ord(char) < 0x21 or ord(char) > 0x7E for char in authorization_code)
    ):
        raise ValueError("Authorization code is missing or invalid.")
    if not isinstance(callback, OIDCLoginCallbackContext):
        raise TypeError("A consumed server-side OIDC callback context is required.")
    if not validate_oidc_nonce(
        expected_hash=callback.nonce_hash,
        presented_nonce=callback.nonce,
    ):
        raise ValueError("Server-side OIDC nonce context is inconsistent.")
    if not _validate_pkce_context(callback):
        raise ValueError("Server-side OIDC PKCE context is inconsistent.")

    metadata = await client.load_server_metadata()
    if not isinstance(metadata, Mapping):
        raise ValueError("OIDC provider metadata is invalid.")
    require_exact_discovery_issuer(
        configured_issuer=config.issuer,
        discovered_issuer=metadata.get("issuer"),
    )
    validate_oidc_discovery_metadata(dict(metadata))

    algorithms = metadata.get("id_token_signing_alg_values_supported")
    if (
        not isinstance(algorithms, (list, tuple))
        or not algorithms
        or any(
            not isinstance(algorithm, str)
            or algorithm not in ALLOWED_ID_TOKEN_ALGORITHMS
            for algorithm in algorithms
        )
    ):
        raise ValueError("OIDC provider advertises an unsupported signing algorithm.")

    # Authlib performs the code exchange using the registered confidential
    # client, exact redirect URI, and transaction-bound PKCE verifier.
    token = await client.fetch_access_token(
        grant_type="authorization_code",
        code=authorization_code,
        redirect_uri=config.redirect_uri,
        code_verifier=callback.pkce_verifier,
    )
    id_token = token.get("id_token") if isinstance(token, Mapping) else None
    if not isinstance(id_token, str) or not id_token or len(id_token) > 16384:
        raise ValueError("OIDC token response did not contain a valid ID token.")

    # Authlib verifies the signature with the provider JWKS and validates
    # standard OIDC claims including issuer, audience, time claims, and nonce.
    claims = await client.parse_id_token(
        token,
        nonce=callback.nonce,
        leeway=clock_skew_seconds,
    )
    if claims is None:
        raise ValueError("OIDC ID-token validation did not return claims.")

    # Repeat the application's tenant/client-specific claim contract after
    # library verification; this helper never performs JWT parsing itself.
    return validate_verified_id_token_claims(
        claims,
        expected_issuer=config.issuer,
        client_id=config.client_id,
        expected_nonce_hash=callback.nonce_hash,
        now=now,
        clock_skew_seconds=clock_skew_seconds,
    )
