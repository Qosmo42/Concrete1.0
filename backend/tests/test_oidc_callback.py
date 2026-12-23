import base64
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from uuid import uuid4

import pytest

from app.oidc_callback import exchange_and_verify_oidc_callback
from app.oidc_config import OIDCProviderConfig
from app.oidc_pre_auth import OIDCLoginCallbackContext


NOW = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
NONCE = "synthetic-oidc-nonce"
VERIFIER = "a" * 43
CHALLENGE = base64.urlsafe_b64encode(sha256(VERIFIER.encode("ascii")).digest()).rstrip(b"=").decode("ascii")


def config():
    return OIDCProviderConfig(
        issuer="https://identity.example.test/realm",
        client_id="mitma-admin",
        redirect_uri="https://admin.example.test/auth/callback",
        allowed_post_login_redirects=frozenset(
            {"https://admin.example.test/dashboard"}
        ),
    )


def callback_context():
    return OIDCLoginCallbackContext(
        tenant_id=uuid4(),
        nonce_hash=sha256(NONCE.encode("utf-8")).digest(),
        nonce=NONCE,
        pkce_challenge=CHALLENGE,
        pkce_verifier=VERIFIER,
    )


class FakeAuthlibClient:
    def __init__(self, *, issuer=None, algorithms=None, claims=None):
        self.metadata = {
            "issuer": issuer or config().issuer,
            "authorization_endpoint": "https://identity.example.test/authorize",
            "token_endpoint": "https://identity.example.test/token",
            "jwks_uri": "https://identity.example.test/jwks",
            "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["client_secret_basic"],
            "id_token_signing_alg_values_supported": (
                algorithms if algorithms is not None else ["RS256"]
            ),
        }
        self.claims = claims
        self.fetch_args = None
        self.parse_args = None

    async def load_server_metadata(self):
        return self.metadata

    async def fetch_access_token(self, **kwargs):
        self.fetch_args = kwargs
        return {"access_token": "synthetic-access-token", "id_token": "synthetic-id-token"}

    async def parse_id_token(self, token, nonce, *, leeway=120):
        self.parse_args = {"token": token, "nonce": nonce, "leeway": leeway}
        return self.claims


def valid_claims():
    return {
        "iss": config().issuer,
        "sub": "immutable-subject-123",
        "aud": config().client_id,
        "exp": (NOW + timedelta(minutes=5)).timestamp(),
        "iat": NOW.timestamp(),
        "nonce": NONCE,
    }


@pytest.mark.asyncio
async def test_exchange_uses_exact_redirect_and_server_pkce_then_returns_identity():
    client = FakeAuthlibClient(claims=valid_claims())
    identity = await exchange_and_verify_oidc_callback(
        client,
        callback_context(),
        authorization_code="synthetic-authorization-code",
        config=config(),
        now=NOW,
    )
    assert identity.issuer == config().issuer
    assert identity.subject == "immutable-subject-123"
    assert identity.audience == (config().client_id,)
    assert client.fetch_args == {
        "grant_type": "authorization_code",
        "code": "synthetic-authorization-code",
        "redirect_uri": config().redirect_uri,
        "code_verifier": VERIFIER,
    }
    assert client.parse_args["nonce"] == NONCE
    assert client.parse_args["leeway"] == 60


@pytest.mark.asyncio
async def test_rejects_discovery_issuer_mismatch_before_code_exchange():
    client = FakeAuthlibClient(
        issuer="https://attacker.example.test/realm",
        claims=valid_claims(),
    )
    with pytest.raises(ValueError, match="issuer"):
        await exchange_and_verify_oidc_callback(
            client,
            callback_context(),
            authorization_code="synthetic-authorization-code",
            config=config(),
            now=NOW,
        )
    assert client.fetch_args is None


@pytest.mark.asyncio
async def test_rejects_insecure_discovery_token_and_jwks_endpoints():
    for field, value in (
        ("token_endpoint", "http://identity.example.test/token"),
        ("jwks_uri", "https://user:pass@identity.example.test/jwks"),
        ("authorization_endpoint", "https://identity.example.test/authorize#fragment"),
    ):
        client = FakeAuthlibClient(claims=valid_claims())
        client.metadata[field] = value
        with pytest.raises(ValueError, match="HTTPS URL"):
            await exchange_and_verify_oidc_callback(
                client,
                callback_context(),
                authorization_code="synthetic-authorization-code",
                config=config(),
                now=NOW,
            )
        assert client.fetch_args is None


@pytest.mark.asyncio
async def test_rejects_discovery_without_required_code_flow_capabilities():
    for field, value in (
        ("response_types_supported", ["id_token"]),
        ("code_challenge_methods_supported", ["plain"]),
        ("token_endpoint_auth_methods_supported", ["client_secret_post"]),
    ):
        client = FakeAuthlibClient(claims=valid_claims())
        client.metadata[field] = value
        expected = "PKCE S256" if field == "code_challenge_methods_supported" else (
            "client_secret_basic" if field == "token_endpoint_auth_methods_supported"
            else "Authorization Code"
        )
        with pytest.raises(ValueError, match=expected):
            await exchange_and_verify_oidc_callback(
                client,
                callback_context(),
                authorization_code="synthetic-authorization-code",
                config=config(),
                now=NOW,
            )
        assert client.fetch_args is None


@pytest.mark.asyncio
async def test_rejects_none_or_unapproved_id_token_signing_algorithm():
    for algorithm in ("none", "HS256", "UNKNOWN"):
        client = FakeAuthlibClient(
            algorithms=[algorithm],
            claims=valid_claims(),
        )
        with pytest.raises(ValueError, match="signing algorithm"):
            await exchange_and_verify_oidc_callback(
                client,
                callback_context(),
                authorization_code="synthetic-authorization-code",
                config=config(),
                now=NOW,
            )
        assert client.fetch_args is None


@pytest.mark.asyncio
async def test_rejects_inconsistent_pkce_context_before_network_exchange():
    client = FakeAuthlibClient(claims=valid_claims())
    broken = callback_context()
    broken = OIDCLoginCallbackContext(
        tenant_id=broken.tenant_id,
        nonce_hash=broken.nonce_hash,
        nonce=broken.nonce,
        pkce_challenge="B" * 43,
        pkce_verifier=broken.pkce_verifier,
    )
    with pytest.raises(ValueError, match="PKCE context"):
        await exchange_and_verify_oidc_callback(
            client,
            broken,
            authorization_code="synthetic-authorization-code",
            config=config(),
            now=NOW,
        )
    assert client.fetch_args is None


@pytest.mark.asyncio
async def test_rejects_invalid_code_and_inconsistent_nonce_context():
    client = FakeAuthlibClient(claims=valid_claims())
    with pytest.raises(ValueError, match="Authorization code"):
        await exchange_and_verify_oidc_callback(
            client,
            callback_context(),
            authorization_code="",
            config=config(),
            now=NOW,
        )
    broken = callback_context()
    broken = OIDCLoginCallbackContext(
        tenant_id=broken.tenant_id,
        nonce_hash=broken.nonce_hash,
        nonce="different-nonce",
        pkce_challenge=broken.pkce_challenge,
        pkce_verifier=broken.pkce_verifier,
    )
    with pytest.raises(ValueError, match="nonce context"):
        await exchange_and_verify_oidc_callback(
            client,
            broken,
            authorization_code="synthetic-authorization-code",
            config=config(),
            now=NOW,
        )
    assert client.fetch_args is None


@pytest.mark.asyncio
async def test_rejects_missing_id_token():
    class MissingIDTokenClient(FakeAuthlibClient):
        async def fetch_access_token(self, **kwargs):
            self.fetch_args = kwargs
            return {"access_token": "synthetic-access-token"}

    client = MissingIDTokenClient(claims=valid_claims())
    with pytest.raises(ValueError, match="did not contain a valid ID token"):
        await exchange_and_verify_oidc_callback(
            client,
            callback_context(),
            authorization_code="synthetic-authorization-code",
            config=config(),
            now=NOW,
        )
