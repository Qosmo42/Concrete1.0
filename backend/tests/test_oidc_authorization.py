import asyncio
import base64
from hashlib import sha256
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import pytest
from authlib.integrations.starlette_client import OAuth

from app.oidc_client import register_admin_oidc_client
from app.oidc_authorization import build_oidc_authorization_url
from app.oidc_config import OIDCProviderConfig
from app.oidc_pre_auth import OIDCLoginStart


def config():
    return OIDCProviderConfig(
        issuer="https://identity.example.test/realm",
        client_id="mitma-admin",
        redirect_uri="https://admin.example.test/auth/callback",
        allowed_post_login_redirects=frozenset(
            {"https://admin.example.test/dashboard"}
        ),
    )


def transaction():
    return OIDCLoginStart(
        tenant_id=uuid4(),
        state="synthetic-state",
        nonce="synthetic-nonce",
        pkce_challenge=base64.urlsafe_b64encode(sha256(b"synthetic").digest()).rstrip(b"=").decode("ascii"),
        browser_binding_token="synthetic-browser-binding",
    )


class FakeAuthorizationClient:
    def __init__(self):
        self.metadata = {
            "issuer": config().issuer,
            "authorization_endpoint": "https://identity.example.test/authorize",
            "token_endpoint": "https://identity.example.test/token",
            "jwks_uri": "https://identity.example.test/jwks",
            "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["client_secret_basic"],
        }
        self.args = None

    async def load_server_metadata(self):
        return self.metadata

    async def create_authorization_url(self, redirect_uri, **kwargs):
        self.args = {"redirect_uri": redirect_uri, **kwargs}
        from urllib.parse import urlencode
        return {
            "url": "https://identity.example.test/authorize?" + urlencode({
                "response_type": kwargs["response_type"],
                "client_id": config().client_id,
                "redirect_uri": redirect_uri,
                "scope": kwargs["scope"],
                "state": kwargs["state"],
                "nonce": kwargs["nonce"],
                "code_challenge": kwargs["code_challenge"],
                "code_challenge_method": kwargs["code_challenge_method"],
            }),
            "state": kwargs["state"],
        }


def test_builds_authorization_url_with_exact_server_transaction_values():
    client = FakeAuthorizationClient()
    started = transaction()
    url = asyncio.run(
        build_oidc_authorization_url(
            client, started, config=config(), production=True
        )
    )
    query = parse_qs(urlsplit(url).query)
    assert query["state"] == [started.state]
    assert query["nonce"] == [started.nonce]
    assert query["code_challenge"] == [started.pkce_challenge]
    assert query["code_challenge_method"] == ["S256"]
    assert query["redirect_uri"] == [config().redirect_uri]
    assert client.args["state"] == started.state
    assert client.args["nonce"] == started.nonce
    assert client.args["code_challenge"] == started.pkce_challenge
    assert "code_verifier" not in client.args


@pytest.mark.asyncio
async def test_actual_authlib_client_builds_url_without_request_session_or_network():
    registered = register_admin_oidc_client(
        OAuth(),
        config(),
        client_secret="synthetic-test-client-secret",
        production=True,
    )
    registered.server_metadata.update(
        {
            "issuer": config().issuer,
            "authorization_endpoint": "https://identity.example.test/authorize",
            "token_endpoint": "https://identity.example.test/token",
            "jwks_uri": "https://identity.example.test/jwks",
            "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["client_secret_basic"],
            "id_token_signing_alg_values_supported": ["RS256"],
            "_loaded_at": 1,
        }
    )
    started = transaction()
    url = await build_oidc_authorization_url(
        registered, started, config=config(), production=True
    )
    query = parse_qs(urlsplit(url).query)
    assert url.startswith("https://identity.example.test/authorize?")
    assert query["state"] == [started.state]
    assert query["nonce"] == [started.nonce]
    assert query["code_challenge"] == [started.pkce_challenge]
    assert query["code_challenge_method"] == ["S256"]
    assert query["redirect_uri"] == [config().redirect_uri]


def test_rejects_discovery_issuer_mismatch_before_url_creation():
    client = FakeAuthorizationClient()
    client.metadata["issuer"] = "https://wrong.example.test"
    with pytest.raises(ValueError, match="issuer"):
        asyncio.run(
            build_oidc_authorization_url(
                client, transaction(), config=config(), production=True
            )
        )
    assert client.args is None


def test_rejects_authlib_url_that_changes_trusted_endpoint():
    class WrongEndpointClient(FakeAuthorizationClient):
        async def create_authorization_url(self, redirect_uri, **kwargs):
            result = await super().create_authorization_url(redirect_uri, **kwargs)
            return {
                "url": result["url"].replace(
                    "https://identity.example.test/authorize",
                    "https://unexpected.example.test/authorize",
                ),
                "state": result["state"],
            }

    with pytest.raises(ValueError, match="trusted endpoint"):
        asyncio.run(
            build_oidc_authorization_url(
                WrongEndpointClient(), transaction(), config=config(), production=True
            )
        )


def test_rejects_duplicate_or_modified_security_parameters():
    class DuplicateStateClient(FakeAuthorizationClient):
        async def create_authorization_url(self, redirect_uri, **kwargs):
            result = await super().create_authorization_url(redirect_uri, **kwargs)
            return {
                "url": result["url"] + "&state=attacker-controlled",
                "state": result["state"],
            }

    with pytest.raises(ValueError, match="state parameter"):
        asyncio.run(
            build_oidc_authorization_url(
                DuplicateStateClient(), transaction(), config=config(), production=True
            )
        )


def test_rejects_invalid_s256_challenge_before_discovery():
    client = FakeAuthorizationClient()
    started = OIDCLoginStart(
        tenant_id=uuid4(),
        state="synthetic-state",
        nonce="synthetic-nonce",
        pkce_challenge="not-a-valid-s256-challenge",
        browser_binding_token="synthetic-browser-binding",
    )
    with pytest.raises(ValueError, match="valid S256 challenge"):
        asyncio.run(
            build_oidc_authorization_url(
                client, started, config=config(), production=True
            )
        )
    assert client.args is None


def test_rejects_wrong_transaction_type():
    with pytest.raises(TypeError):
        asyncio.run(
            build_oidc_authorization_url(
                FakeAuthorizationClient(), object(), config=config(), production=True
            )
        )
