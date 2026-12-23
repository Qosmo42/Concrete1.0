import pytest

from app.oidc_config import (
    OIDCProviderConfig,
    is_allowed_post_login_redirect,
    validate_oidc_provider_config,
    require_exact_discovery_issuer,
)


def valid_config():
    return OIDCProviderConfig(
        issuer="https://identity.example.test/realms/security",
        client_id="mitma-admin",
        redirect_uri="https://admin.example.test/auth/callback",
        allowed_post_login_redirects=frozenset({
            "https://admin.example.test/dashboard",
        }),
    )


def test_valid_production_oidc_configuration_is_accepted():
    validate_oidc_provider_config(valid_config(), production=True)


@pytest.mark.parametrize("field,value", [
    ("issuer", "http://identity.example.test"),
    ("issuer", "https://user@identity.example.test"),
    ("issuer", "https://identity.example.test?next=evil"),
    ("redirect_uri", "http://admin.example.test/auth/callback"),
    ("redirect_uri", "https://user@admin.example.test/callback"),
    ("redirect_uri", "https://admin.example.test/callback?next=evil"),
    ("client_id", " "),
])
def test_invalid_provider_configuration_is_rejected(field, value):
    config = valid_config()
    values = {
        "issuer": config.issuer,
        "client_id": config.client_id,
        "redirect_uri": config.redirect_uri,
        "allowed_post_login_redirects": config.allowed_post_login_redirects,
    }
    values[field] = value
    with pytest.raises(ValueError):
        validate_oidc_provider_config(OIDCProviderConfig(**values), production=True)


def test_development_http_is_limited_to_localhost():
    config = OIDCProviderConfig(
        issuer="http://localhost:9000/realms/test",
        client_id="local-test",
        redirect_uri="http://localhost:3000/auth/callback",
        allowed_post_login_redirects=frozenset({"http://localhost:3000/dashboard"}),
    )
    validate_oidc_provider_config(config, production=False)
    unsafe = OIDCProviderConfig(
        issuer="http://identity.example.test",
        client_id="local-test",
        redirect_uri=config.redirect_uri,
        allowed_post_login_redirects=config.allowed_post_login_redirects,
    )
    with pytest.raises(ValueError):
        validate_oidc_provider_config(unsafe, production=False)


def test_post_login_redirect_requires_exact_allowlist_match():
    allowed = frozenset({"https://admin.example.test/dashboard"})
    assert is_allowed_post_login_redirect(
        "https://admin.example.test/dashboard", allowed_redirects=allowed,
    )
    assert not is_allowed_post_login_redirect(
        "https://admin.example.test/dashboard.attacker.invalid",
        allowed_redirects=allowed,
    )
    assert not is_allowed_post_login_redirect(
        "https://admin.example.test/dashboard?next=https://evil.invalid",
        allowed_redirects=allowed,
    )



def test_discovery_issuer_must_match_trusted_configuration_exactly():
    trusted = "https://identity.example.test/realms/security"
    require_exact_discovery_issuer(
        configured_issuer=trusted, discovered_issuer=trusted,
    )
    with pytest.raises(ValueError):
        require_exact_discovery_issuer(
            configured_issuer=trusted,
            discovered_issuer="https://identity.example.test.attacker.invalid/realms/security",
        )
    with pytest.raises(ValueError):
        require_exact_discovery_issuer(
            configured_issuer=trusted,
            discovered_issuer="https://identity.example.test/realms/other",
        )
