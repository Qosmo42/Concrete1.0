"""Load OIDC transaction encryption material from deployment environment."""
import os
from collections.abc import Mapping

from cryptography.fernet import Fernet


ENV_KEY = "MITMA_OIDC_PKCE_ENCRYPTION_KEY"


def load_pkce_encryption_key(
    environ: Mapping[str, str] | None = None,
) -> bytes:
    """Return a validated Fernet key; never generate or silently replace it."""
    source = os.environ if environ is None else environ
    value = source.get(ENV_KEY)
    if not isinstance(value, str) or not value:
        raise RuntimeError(f"Required secret {ENV_KEY} is not configured.")
    try:
        key = value.encode("ascii")
        Fernet(key)
    except (UnicodeEncodeError, TypeError, ValueError) as exc:
        raise RuntimeError(f"Secret {ENV_KEY} is not a valid Fernet key.") from exc
    return key
