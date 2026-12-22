"""
sessions.py - signed, expiring session tokens (HMAC-SHA1/itsdangerous over a 256-bit secret).
A client can READ the cookie but cannot CHANGE it without the server secret.
`stage` = "mfa"  -> password OK, still needs the one-time code
          "full" -> fully authenticated
"""
import os, secrets
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
import config
from crypto_utils import _write_secret


def _serializer():
    if not os.path.exists(config.COOKIE_SECRET_PATH):
        _write_secret(config.COOKIE_SECRET_PATH, secrets.token_bytes(32))
    with open(config.COOKIE_SECRET_PATH, "rb") as f:
        return URLSafeTimedSerializer(f.read(), salt="securevault-session-v1")


def issue_token(username: str, stage: str) -> str:
    return _serializer().dumps({"u": username, "s": stage, "c": secrets.token_hex(16)})


def read_token(token: str):
    """Return (payload, error). error is None | 'expired' | 'tampered'."""
    try:
        return _serializer().loads(token, max_age=config.SESSION_MAX_AGE), None
    except SignatureExpired:
        return None, "expired"
    except BadSignature:
        return None, "tampered"
