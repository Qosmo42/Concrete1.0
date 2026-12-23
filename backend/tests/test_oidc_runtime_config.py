import pytest

from app.oidc_runtime_config import load_oidc_runtime_settings


KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="


def settings(**overrides):
    values = {
        "APP_ENV": "production",
        "MITMA_OIDC_ISSUER": "https://identity.example.test/realm",
        "MITMA_OIDC_CLIENT_ID": "mitma-admin",
        "MITMA_OIDC_CLIENT_SECRET": "synthetic-client-secret",
        "MITMA_OIDC_REDIRECT_URI": "https://admin.example.test/auth/callback",
        "MITMA_ADMIN_ALLOWED_REDIRECTS": "https://admin.example.test/dashboard",
        "MITMA_ADMIN_ALLOWED_ORIGINS": "https://admin.example.test",
        "MITMA_OIDC_PKCE_ENCRYPTION_KEY": KEY,
    }
    values.update(overrides)
    return values


def test_loads_complete_production_oidc_settings_without_exposing_secrets():
    loaded = load_oidc_runtime_settings(settings())
    assert loaded.provider.issuer == "https://identity.example.test/realm"
    assert loaded.provider.client_id == "mitma-admin"
    assert loaded.provider.allowed_post_login_redirects == frozenset(
        {"https://admin.example.test/dashboard"}
    )
    assert loaded.allowed_origins == frozenset({"https://admin.example.test"})
    rendered = repr(loaded)
    assert "synthetic-client-secret" not in rendered
    assert KEY not in rendered


@pytest.mark.parametrize(
    "name",
    [
        "MITMA_OIDC_ISSUER",
        "MITMA_OIDC_CLIENT_ID",
        "MITMA_OIDC_CLIENT_SECRET",
        "MITMA_OIDC_REDIRECT_URI",
        "MITMA_ADMIN_ALLOWED_REDIRECTS",
        "MITMA_ADMIN_ALLOWED_ORIGINS",
        "MITMA_OIDC_PKCE_ENCRYPTION_KEY",
    ],
)
def test_missing_required_setting_fails_closed(name):
    values = settings()
    values.pop(name)
    with pytest.raises((RuntimeError, ValueError)):
        load_oidc_runtime_settings(values)


def test_production_rejects_http_provider_and_redirect_urls():
    with pytest.raises(ValueError, match="HTTPS"):
        load_oidc_runtime_settings(
            settings(MITMA_OIDC_ISSUER="http://identity.example.test/realm")
        )
    with pytest.raises(ValueError, match="trusted URL"):
        load_oidc_runtime_settings(
            settings(
                MITMA_ADMIN_ALLOWED_REDIRECTS=(
                    "http://admin.example.test/dashboard"
                )
            )
        )


def test_development_allows_only_loopback_http_urls():
    loaded = load_oidc_runtime_settings(
        settings(
            APP_ENV="development",
            MITMA_OIDC_ISSUER="http://localhost:9000/realm",
            MITMA_OIDC_REDIRECT_URI="http://localhost:8000/auth/callback",
            MITMA_ADMIN_ALLOWED_REDIRECTS="http://localhost:3000/dashboard",
            MITMA_ADMIN_ALLOWED_ORIGINS="http://localhost:3000",
        )
    )
    assert loaded.provider.issuer.startswith("http://localhost:")
    with pytest.raises(ValueError, match="trusted HTTPS"):
        load_oidc_runtime_settings(
            settings(
                APP_ENV="development",
                MITMA_OIDC_ISSUER="http://identity.example.test/realm",
            )
        )


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("MITMA_ADMIN_ALLOWED_REDIRECTS", "https://a.example.test/x,"),
        (
            "MITMA_ADMIN_ALLOWED_REDIRECTS",
            "https://a.example.test/x,https://a.example.test/x",
        ),
        ("MITMA_ADMIN_ALLOWED_ORIGINS", "https://admin.example.test/path"),
        (
            "MITMA_ADMIN_ALLOWED_ORIGINS",
            "https://admin.example.test,https://admin.example.test",
        ),
        ("MITMA_OIDC_PKCE_ENCRYPTION_KEY", "not-a-fernet-key"),
        ("APP_ENV", "production-ish"),
    ],
)
def test_malformed_environment_settings_are_rejected(name, value):
    with pytest.raises((RuntimeError, ValueError)):
        load_oidc_runtime_settings(settings(**{name: value}))
