import base64
import hashlib
import os
import re
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def _get_master_key() -> bytes:
    raw = os.getenv("APP_MASTER_KEY", "omnidesk_dev_master_key_replace_in_prod_32bytes")
    return hashlib.sha256(raw.encode("utf-8")).digest()


def decrypt_secret(ciphertext: str | None) -> str:
    if not ciphertext:
        return ""
    if not ciphertext.startswith("v1:"):
        return ciphertext
    parts = ciphertext.split(":")
    if len(parts) != 4:
        raise ValueError("Invalid encrypted payload format")
    iv = base64.b64decode(parts[1])
    tag = base64.b64decode(parts[2])
    data = base64.b64decode(parts[3])
    aesgcm = AESGCM(_get_master_key())
    plaintext = aesgcm.decrypt(iv, data + tag, None)
    return plaintext.decode("utf-8")


# PII scrubbing patterns applied before feeding customer transcripts into FAQ mining or external logs
_PII_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:sk|omd_dev|whsec|pk)_[A-Za-z0-9_\-]{6,}\b"), "[密钥已脱敏]"),
    (re.compile(r"联系方式（[^）\n]{2,40}）"), "联系方式（[已脱敏]）"),
    (re.compile(r"(?<!\d)(?:\+?86[\s\-.]?)?1[3-9]\d[\s\-.]?\d{4}[\s\-.]?\d{4}(?!\d)"), "[手机号]"),
    (re.compile(r"一[三四五六七八九][零〇一二两三四五六七八九]{9}"), "[手机号]"),
    (re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b"), "[邮箱]"),
    (re.compile(r"(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)"), "[身份证号]"),
    (re.compile(r"\bORD-[A-Za-z0-9\-]{4,}\b", re.IGNORECASE), "[订单号]"),
    (re.compile(r"\bSF\d{8,}\b", re.IGNORECASE), "[运单号]"),
    (re.compile(r"(?<!\d)\d{16,19}(?!\d)"), "[卡号]"),
]


def scrub_pii(text: str) -> str:
    if not text:
        return ""
    cleaned = text
    for pattern, replacement in _PII_PATTERNS:
        cleaned = pattern.sub(replacement, cleaned)
    return cleaned
