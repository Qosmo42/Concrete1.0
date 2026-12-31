"""RFC 6238 time-based one-time passwords for dashboard / administrator MFA."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct

from ..clock import Clock


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _hotp(secret: str, counter: int, digits: int = 6) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    mac = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    off = mac[-1] & 0x0F
    code = (struct.unpack(">I", mac[off : off + 4])[0] & 0x7FFFFFFF) % (10**digits)
    return str(code).zfill(digits)


def totp_now(secret: str, clock: Clock | None = None, step: int = 30) -> str:
    t = int((clock or Clock()).now().timestamp())
    return _hotp(secret, t // step)


def verify(secret: str, code: str, clock: Clock | None = None, step: int = 30, window: int = 1) -> bool:
    t = int((clock or Clock()).now().timestamp()) // step
    code = (code or "").strip()
    return any(hmac.compare_digest(_hotp(secret, t + d), code) for d in range(-window, window + 1))


def provisioning_uri(secret: str, user: str, issuer: str = "Snapthyr") -> str:
    return f"otpauth://totp/{issuer}:{user}?secret={secret}&issuer={issuer}"
