import pytest
from cryptography.fernet import Fernet

from app.oidc_secrets import ENV_KEY, load_pkce_encryption_key


def test_loads_valid_key_from_explicit_environment_mapping():
    key = Fernet.generate_key()
    assert load_pkce_encryption_key({ENV_KEY: key.decode("ascii")}) == key


def test_missing_key_fails_closed():
    with pytest.raises(RuntimeError, match="not configured"):
        load_pkce_encryption_key({})


def test_invalid_key_fails_closed_without_fallback():
    with pytest.raises(RuntimeError, match="not a valid Fernet key"):
        load_pkce_encryption_key({ENV_KEY: "not-a-valid-key"})


def test_non_ascii_key_fails_closed():
    with pytest.raises(RuntimeError, match="not a valid Fernet key"):
        load_pkce_encryption_key({ENV_KEY: "clé-invalide"})
