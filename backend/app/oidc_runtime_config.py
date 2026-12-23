"""Strict environment-backed configuration for the future admin OIDC boundary."""
from dataclasses import dataclass, field
import os
from collections.abc import Mapping

from .csrf import is_trusted_origin
from .oidc_config import OIDCProviderConfig, validate_oidc_provider_config
from .oidc_secrets import load_pkce_encryption_key


@dataclass(frozen=True)
class OIDCRuntimeSettings:
    provider: OIDCProviderConfig
    client_secret: str = field(repr=False)
    pkce_encryption_key: bytes = field(repr=False)
    allowed_origins: frozenset[str] = frozenset()


def _required(source: Mapping[str, str], name: str) -> str:
    value = source.get(name)
    if not isinstance(value, str) or not value or value.strip() != value:
        raise RuntimeError(f"Required setting {name} is missing or malformed.")
    return value


def _csv_exact(source: Mapping[str, str], name: str) -> frozenset[str]:
    raw = _required(source, name)
    values = tuple(item.strip() for item in raw.split(","))
    if not values or any(not item for item in values) or len(set(values)) != len(values):
        raise RuntimeError(f"Setting {name} must contain unique comma-separated URLs.")
    return frozenset(values)


def load_oidc_runtime_settings(
    environ: Mapping[str, str] | None = None,
) -> OIDCRuntimeSettings:
    """Load all required OIDC secrets and exact URLs; never supply defaults."""
    source = os.environ if environ is None else environ
    app_env = source.get("APP_ENV", "production")
    if app_env not in {"development", "test", "staging", "production"}:
        raise RuntimeError("APP_ENV must be development, test, staging, or production.")
    production = app_env in {"staging", "production"}

    provider = OIDCProviderConfig(
        issuer=_required(source, "MITMA_OIDC_ISSUER"),
        client_id=_required(source, "MITMA_OIDC_CLIENT_ID"),
        redirect_uri=_required(source, "MITMA_OIDC_REDIRECT_URI"),
        allowed_post_login_redirects=_csv_exact(
            source, "MITMA_ADMIN_ALLOWED_REDIRECTS"
        ),
    )
    validate_oidc_provider_config(provider, production=production)

    allowed_origins = _csv_exact(source, "MITMA_ADMIN_ALLOWED_ORIGINS")
    if any(
        not is_trusted_origin(origin=origin, allowed_origins={origin})
        for origin in allowed_origins
    ):
        raise RuntimeError("MITMA_ADMIN_ALLOWED_ORIGINS contains an invalid origin.")

    client_secret = _required(source, "MITMA_OIDC_CLIENT_SECRET")
    pkce_key = load_pkce_encryption_key(source)

    return OIDCRuntimeSettings(
        provider=provider,
        client_secret=client_secret,
        pkce_encryption_key=pkce_key,
        allowed_origins=allowed_origins,
    )


__all__ = ["OIDCRuntimeSettings", "load_oidc_runtime_settings"]
