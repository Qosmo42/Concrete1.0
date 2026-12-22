"""
crypto_utils.py - all cryptography in one place.

  * AES-256-GCM  (symmetric, authenticated)  -> customer data at rest
  * RSA-2048 PSS (asymmetric signatures)     -> loan decisions (tamper evidence + non-repudiation)
  Passwords use Argon2id (auth.py) - a hash, NOT encryption, because we never need the password back.
"""
import os, base64
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.exceptions import InvalidTag, InvalidSignature
import config


class DecryptionError(Exception):
    """Raised when ciphertext fails authentication (wrong key, wrong row, or tampered data)."""


def _write_secret(path: str, data: bytes):
    """Create a file readable ONLY by the owner (chmod 600). O_EXCL: never overwrite a key."""
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)


# ---------------------------------------------------------------- AES-256-GCM
def generate_aes_key() -> bytes:
    return AESGCM.generate_key(bit_length=256)          # 32 random bytes from the OS CSPRNG


def get_aes_key() -> bytes:
    if not os.path.exists(config.AES_KEY_PATH):
        _write_secret(config.AES_KEY_PATH, generate_aes_key())
    with open(config.AES_KEY_PATH, "rb") as f:
        return f.read()


def encrypt_field(plaintext: str, aad: str, key: bytes = None) -> str:
    """
    Encrypt one field. A fresh random 96-bit nonce is generated per call (never reuse with GCM).
    `aad` (associated data) binds the ciphertext to its row/column: if an attacker copies the
    ciphertext of customer 1 into customer 2's row, decryption FAILS.
    """
    key = key or get_aes_key()
    nonce = os.urandom(12)
    ct = AESGCM(key).encrypt(nonce, plaintext.encode(), aad.encode())   # ct includes 16-byte tag
    return base64.b64encode(nonce + ct).decode()


def decrypt_field(token: str, aad: str, key: bytes = None) -> str:
    key = key or get_aes_key()
    raw = base64.b64decode(token)
    nonce, ct = raw[:12], raw[12:]
    try:
        return AESGCM(key).decrypt(nonce, ct, aad.encode()).decode()
    except InvalidTag:
        raise DecryptionError("ciphertext failed authentication (tampered or wrong key/context)")


# ---------------------------------------------------------------- RSA signatures
def _load_or_create_rsa():
    if not os.path.exists(config.RSA_PRIV_PATH):
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        _write_secret(config.RSA_PRIV_PATH, key.private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption()))
        with open(config.RSA_PUB_PATH, "wb") as f:
            f.write(key.public_key().public_bytes(
                serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo))
    with open(config.RSA_PRIV_PATH, "rb") as f:
        return serialization.load_pem_private_key(f.read(), password=None)


_PSS = lambda: padding.PSS(mgf=padding.MGF1(hashes.SHA256()), salt_length=32)


def sign(message: str) -> str:
    sig = _load_or_create_rsa().sign(message.encode(), _PSS(), hashes.SHA256())
    return base64.b64encode(sig).decode()


def verify(message: str, signature_b64: str) -> bool:
    try:
        _load_or_create_rsa().public_key().verify(
            base64.b64decode(signature_b64), message.encode(), _PSS(), hashes.SHA256())
        return True
    except (InvalidSignature, ValueError, TypeError):
        return False


def loan_message(loan) -> str:
    """Canonical string that is signed. Changing ANY field breaks the signature."""
    return "|".join(str(loan[k]) for k in
                    ("id", "customer_id", "amount", "status", "decided_by", "decided_at"))
