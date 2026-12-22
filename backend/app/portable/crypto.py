from __future__ import annotations

import base64
import binascii
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)


def _decode_raw_key(data: bytes) -> bytes:
    # Raw Ed25519 material is exactly 32 arbitrary bytes. It can legitimately
    # start or end with ASCII whitespace, so never strip a valid raw key before
    # deciding whether it is encoded text.
    if len(data) == 32:
        return data
    stripped = data.strip()
    try:
        text = stripped.decode("ascii")
    except UnicodeDecodeError:
        return stripped
    try:
        decoded = bytes.fromhex(text)
    except ValueError:
        try:
            decoded = base64.b64decode(text, validate=True)
        except (binascii.Error, ValueError):
            return stripped
    return decoded


def load_private_key(path: Path) -> Ed25519PrivateKey:
    data = path.read_bytes()
    if b"PRIVATE KEY" in data:
        key = serialization.load_pem_private_key(data, password=None)
        if not isinstance(key, Ed25519PrivateKey):
            raise ValueError("private key must be Ed25519")
        return key
    raw = _decode_raw_key(data)
    if len(raw) != 32:
        raise ValueError("Ed25519 private key must be PEM or 32-byte raw material")
    return Ed25519PrivateKey.from_private_bytes(raw)


def load_public_key(path: Path) -> Ed25519PublicKey:
    data = path.read_bytes()
    if b"PUBLIC KEY" in data:
        key = serialization.load_pem_public_key(data)
        if not isinstance(key, Ed25519PublicKey):
            raise ValueError("public key must be Ed25519")
        return key
    raw = _decode_raw_key(data)
    if len(raw) != 32:
        raise ValueError("Ed25519 public key must be PEM or 32-byte raw material")
    return Ed25519PublicKey.from_public_bytes(raw)


def public_key_bytes(key: Ed25519PublicKey) -> bytes:
    return key.public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )


def sign_bytes(payload: bytes, key: Ed25519PrivateKey) -> str:
    return base64.b64encode(key.sign(payload)).decode("ascii")


def verify_signature(payload: bytes, signature: str, key: Ed25519PublicKey) -> bool:
    try:
        raw = base64.b64decode(signature.strip(), validate=True)
        key.verify(raw, payload)
    except (InvalidSignature, ValueError, binascii.Error):
        return False
    return True
