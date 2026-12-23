"""Fail-closed validation for OIDC deployment configuration and discovery data.

This module does not fetch discovery documents, exchange authorization codes,
or validate tokens. It validates trusted static settings and metadata returned
by the configured provider.
"""
from dataclasses import dataclass
from urllib.parse import urlsplit


@dataclass(frozen=True)
class OIDCProviderConfig:
    issuer: str
    client_id: str
    redirect_uri: str
    allowed_post_login_redirects: frozenset[str]


def _absolute_url(value: str, *, production: bool, allow_path: bool) -> bool:
    if not isinstance(value, str) or not value or value.strip() != value:
        return False
    try:
        parsed = urlsplit(value)
        if parsed.scheme not in ({"https"} if production else {"https", "http"}):
            return False
        if not parsed.hostname or parsed.username is not None or parsed.password is not None:
            return False
        if parsed.query or parsed.fragment:
            return False
        if not production and parsed.scheme == "http":
            if parsed.hostname not in {"localhost", "127.0.0.1", "::1"}:
                return False
        if not allow_path and parsed.path not in ("", "/"):
            return False
        _ = parsed.port
        return True
    except (ValueError, UnicodeError):
        return False


def validate_oidc_provider_config(
    config: OIDCProviderConfig,
    *,
    production: bool = True,
) -> None:
    """Raise ValueError unless issuer, client, callback and redirects are trusted."""
    if not isinstance(config.client_id, str) or not config.client_id.strip():
        raise ValueError("OIDC client_id must be configured.")
    if not _absolute_url(config.issuer, production=production, allow_path=True):
        raise ValueError("OIDC issuer must be an absolute trusted HTTPS URL.")
    if not _absolute_url(config.redirect_uri, production=production, allow_path=True):
        raise ValueError("OIDC redirect_uri must be an absolute trusted URL.")
    if not config.allowed_post_login_redirects:
        raise ValueError("At least one exact post-login redirect must be configured.")
    for target in config.allowed_post_login_redirects:
        if not _absolute_url(target, production=production, allow_path=True):
            raise ValueError("Post-login redirects must be absolute trusted URLs.")


def is_allowed_post_login_redirect(
    target: str,
    *,
    allowed_redirects: frozenset[str] | set[str],
) -> bool:
    """Allow only exact preconfigured redirect strings; no prefix matching."""
    return isinstance(target, str) and target in allowed_redirects


def require_exact_discovery_issuer(*, configured_issuer: str, discovered_issuer: str) -> None:
    """Reject discovery metadata unless its issuer exactly matches trusted config."""
    if (
        not isinstance(configured_issuer, str)
        or not isinstance(discovered_issuer, str)
        or not configured_issuer
        or discovered_issuer != configured_issuer
    ):
        raise ValueError("OIDC discovery issuer does not match trusted configuration.")



def validate_oidc_discovery_metadata(metadata: object) -> None:
    """Validate the security-critical endpoints and code-flow metadata.

    Discovery data is remote input. Authlib uses these URLs for token exchange
    and JWKS retrieval, so require HTTPS endpoints before handing metadata to
    the relying-party client.
    """
    if not isinstance(metadata, dict):
        raise ValueError("OIDC discovery metadata must be an object.")
    for name in ("authorization_endpoint", "token_endpoint", "jwks_uri"):
        value = metadata.get(name)
        if not isinstance(value, str) or not value or value.strip() != value:
            raise ValueError(f"OIDC discovery metadata is missing {name}.")
        try:
            parsed = urlsplit(value)
            if (
                parsed.scheme != "https"
                or not parsed.hostname
                or parsed.username is not None
                or parsed.password is not None
                or parsed.fragment
            ):
                raise ValueError
            _ = parsed.port
        except (ValueError, UnicodeError):
            raise ValueError(f"OIDC discovery {name} must be an absolute HTTPS URL.") from None

    response_types = metadata.get("response_types_supported")
    if (
        not isinstance(response_types, (list, tuple))
        or "code" not in response_types
    ):
        raise ValueError("OIDC provider must advertise Authorization Code support.")

    grant_types = metadata.get("grant_types_supported")
    if grant_types is not None and (
        not isinstance(grant_types, (list, tuple))
        or "authorization_code" not in grant_types
    ):
        raise ValueError("OIDC provider does not advertise authorization_code grant.")

    challenge_methods = metadata.get("code_challenge_methods_supported")
    if (
        not isinstance(challenge_methods, (list, tuple))
        or "S256" not in challenge_methods
    ):
        raise ValueError("OIDC provider must advertise PKCE S256 support.")

    auth_methods = metadata.get("token_endpoint_auth_methods_supported")
    if auth_methods is not None and (
        not isinstance(auth_methods, (list, tuple))
        or "client_secret_basic" not in auth_methods
    ):
        raise ValueError("OIDC provider does not advertise client_secret_basic.")
