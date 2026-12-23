"""Small CSRF primitives for a future cookie-authenticated admin boundary.

These helpers are not middleware and do not establish authentication. The
caller must persist the generated token server-side and bind it to the exact
authenticated session. Admin routes remain disabled until integration tests
cover the complete OIDC, session, CSRF, Origin, and RBAC flow.
"""
import secrets
from hmac import compare_digest
from urllib.parse import urlsplit


def generate_csrf_token() -> str:
    """Return a high-entropy synchronizer token for server-side session storage."""
    return secrets.token_urlsafe(32)


def validate_csrf_token(*, expected: str | None, presented: str | None) -> bool:
    """Compare a session-bound token without revealing partial-match information."""
    if not isinstance(expected, str) or not isinstance(presented, str):
        return False
    if not expected or not presented or len(expected) > 256 or len(presented) > 256:
        return False
    return compare_digest(expected, presented)


def _origin_tuple(value: str) -> tuple[str, str, int | None] | None:
    if not isinstance(value, str) or not value or value.strip() != value:
        return None
    try:
        parsed = urlsplit(value)
        if parsed.scheme not in {"https", "http"} or not parsed.hostname:
            return None
        if parsed.username is not None or parsed.password is not None:
            return None
        if parsed.path or parsed.query or parsed.fragment:
            return None
        port = parsed.port
        host = parsed.hostname.encode("idna").decode("ascii").lower()
        scheme = parsed.scheme.lower()
        if scheme == "http" and host not in {"localhost", "127.0.0.1", "::1"}:
            return None
        return scheme, host, port
    except (ValueError, UnicodeError):
        return None


def is_trusted_origin(*, origin: str | None, allowed_origins: set[str] | frozenset[str]) -> bool:
    """Require an exact configured origin; never use wildcard or suffix matching."""
    if not isinstance(origin, str):
        return False
    candidate = _origin_tuple(origin)
    if candidate is None:
        return False
    trusted = {_origin_tuple(item) for item in allowed_origins}
    trusted.discard(None)
    return candidate in trusted
