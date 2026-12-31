"""Chunk protection exactly as in 3.3.3: SHA-256 -> Zstandard(3) -> AES-256-GCM.

sealed chunk = nonce(12) || AES-GCM(dek, nonce, zstd(chunk), aad=fingerprint)
Binding the fingerprint as associated data stops a valid chunk being swapped for
another one undetected.
"""

from __future__ import annotations

import hashlib
import os

import zstandard as zstd
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from ..constants import NONCE_BYTES, ZSTD_LEVEL
from ..errors import IntegrityError

_cctx = zstd.ZstdCompressor(level=ZSTD_LEVEL)


def fingerprint(chunk: bytes) -> str:
    return hashlib.sha256(chunk).hexdigest()


def protect_chunk(chunk: bytes, dek: bytes, digest: str | None = None) -> tuple[str, bytes]:
    digest = digest or fingerprint(chunk)
    packed = _cctx.compress(chunk)
    nonce = os.urandom(NONCE_BYTES)
    sealed = nonce + AESGCM(dek).encrypt(nonce, packed, digest.encode())
    return digest, sealed


def open_chunk(sealed: bytes, dek: bytes, digest: str) -> bytes:
    """Decrypt, authenticate, decompress and check the SHA-256 against ``digest``."""
    nonce, ct = sealed[:NONCE_BYTES], sealed[NONCE_BYTES:]
    try:
        packed = AESGCM(dek).decrypt(nonce, ct, digest.encode())
    except (InvalidTag, ValueError) as e:
        raise IntegrityError(f"GCM authentication failed for chunk {digest[:12]}") from e
    try:
        chunk = zstd.ZstdDecompressor().decompress(packed)
    except zstd.ZstdError as e:  # pragma: no cover
        raise IntegrityError(f"decompression failed for chunk {digest[:12]}") from e
    if fingerprint(chunk) != digest.split(".", 1)[0]:
        raise IntegrityError(f"SHA-256 mismatch for chunk {digest[:12]}")
    return chunk


def seal_blob(data: bytes, dek: bytes, aad: bytes) -> bytes:
    """Compress + AES-256-GCM for manifests and catalogue copies."""
    nonce = os.urandom(NONCE_BYTES)
    return nonce + AESGCM(dek).encrypt(nonce, _cctx.compress(data), aad)


def open_blob(sealed: bytes, dek: bytes, aad: bytes) -> bytes:
    try:
        packed = AESGCM(dek).decrypt(sealed[:NONCE_BYTES], sealed[NONCE_BYTES:], aad)
    except (InvalidTag, ValueError) as e:
        raise IntegrityError("authentication failed for encrypted blob") from e
    return zstd.ZstdDecompressor().decompress(packed)
