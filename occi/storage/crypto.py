"""Windows DPAPI encryption helpers for protecting stored transcripts and suggestions.

Uses ``win32crypt`` from ``pywin32`` so encrypted data can only be decrypted by
the same Windows user account on the same PC.
"""

from __future__ import annotations

import win32crypt

_DPAPI_DESCRIPTION = "OCCI_TRANSCRIPT_V1"


def protect_text(plaintext: str, entropy: bytes | None = None) -> bytes:
    """Encrypt UTF-8 text using Windows DPAPI for the current user."""
    raw = plaintext.encode("utf-8")
    encrypted = win32crypt.CryptProtectData(
        raw,
        _DPAPI_DESCRIPTION,
        entropy,
        None,
        None,
        0,
    )
    return bytes(encrypted)


def unprotect_text(ciphertext: bytes, entropy: bytes | None = None) -> str:
    """Decrypt DPAPI-protected bytes back into a UTF-8 string."""
    _desc, decrypted = win32crypt.CryptUnprotectData(
        ciphertext,
        entropy,
        None,
        None,
        0,
    )
    return bytes(decrypted).decode("utf-8")
