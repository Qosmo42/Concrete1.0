"""TOTP two-factor authentication (RFC 6238), standard library only.

Works with any authenticator app (Google Authenticator, Microsoft Authenticator, Aegis,
2FAS...). 30-second steps, 6 digits, SHA-1 (what every app supports), ±1 step of clock drift.
A code can be used only once (we remember the last accepted step).
"""
import base64
import hashlib
import hmac
import json
import secrets
import struct
import time
from urllib.parse import quote

STEP = 30
DIGITS = 6


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _key(secret: str) -> bytes:
    s = secret.upper()
    return base64.b32decode(s + "=" * (-len(s) % 8))


def code_at(secret: str, step: int) -> str:
    digest = hmac.new(_key(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    off = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[off:off + 4])[0] & 0x7FFFFFFF
    return str(value % 10 ** DIGITS).zfill(DIGITS)


def verify(secret: str, code: str, last_step: int = 0, now: float | None = None) -> int | None:
    """Returns the matched step (store it as last_step), or None."""
    code = "".join(str(code or "").split())
    if not secret or len(code) != DIGITS or not code.isdigit():
        return None
    current = int((now or time.time()) // STEP)
    for step in (current - 1, current, current + 1):
        if step > last_step and hmac.compare_digest(code_at(secret, step), code):
            return step
    return None


def provisioning_uri(secret: str, account: str, issuer: str = "Ilmova") -> str:
    return (f"otpauth://totp/{quote(issuer)}:{quote(account)}?secret={secret}&issuer={quote(issuer)}"
            f"&algorithm=SHA1&digits={DIGITS}&period={STEP}")


def new_recovery_codes(n: int = 8) -> tuple[list[str], str]:
    """(codes to show ONCE, JSON of their hashes to store)."""
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    codes = ["-".join("".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(2)) for _ in range(n)]
    return codes, json.dumps([_h(c) for c in codes])


def _h(code: str) -> str:
    return hashlib.sha256(code.replace("-", "").strip().lower().encode()).hexdigest()


def use_recovery_code(stored_json: str, code: str) -> str | None:
    """If `code` is a valid unused recovery code, returns the new JSON (code consumed), else None."""
    try:
        hashes = json.loads(stored_json or "[]")
    except ValueError:
        return None
    h = _h(code)
    for i, x in enumerate(hashes):
        if hmac.compare_digest(x, h):
            return json.dumps(hashes[:i] + hashes[i + 1:])
    return None


def recovery_left(stored_json: str) -> int:
    try:
        return len(json.loads(stored_json or "[]"))
    except ValueError:
        return 0
