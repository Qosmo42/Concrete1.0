import pytest
from authlib.integrations.starlette_client import OAuth

from app.oidc_client import register_admin_oidc_client
from app.oidc_config import OIDCProviderConfig


def provider_config():
    return OIDCProviderConfig(
        issuer="https://identity.example.test/realms/security",
        client_id="mitma-admin",
        redirect_uri="https://admin.example.test/auth/callback",
        allowed_post_login_redirects=frozenset({
            "https://admin.example.test/dashboard",
        }),
    )


def test_registers_authlib_oidc_client_without_network_access():
    oauth = OAuth()
    client = register_admin_oidc_client(
        oauth,
        provider_config(),
        client_secret="synthetic-test-client-secret",
        production=True,
    )
    assert client is not None
    assert callable(client.load_server_metadata)
    assert callable(client.fetch_access_token)
    assert callable(client.parse_id_token)


def test_rejects_missing_client_secret():
    with pytest.raises(ValueError):
        register_admin_oidc_client(
            OAuth(),
            provider_config(),
            client_secret=" ",
            production=True,
        )


def test_rejects_unsafe_provider_config_before_registration():
    config = OIDCProviderConfig(
        issuer="http://identity.example.test",
        client_id="mitma-admin",
        redirect_uri="https://admin.example.test/auth/callback",
        allowed_post_login_redirects=frozenset({
            "https://admin.example.test/dashboard",
        }),
    )
    with pytest.raises(ValueError):
        register_admin_oidc_client(
            OAuth(),
            config,
            client_secret="synthetic-test-client-secret",
            production=True,
        )
