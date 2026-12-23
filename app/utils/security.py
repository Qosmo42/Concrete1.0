"""Security helpers: hashing, token generation, UTC timestamps, ObjectId parsing."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timezone
from typing import Optional

from bson import ObjectId
from bson.errors import InvalidId

from app.extensions import bcrypt


def utc_now() -> datetime:
    """Return timezone-aware current UTC datetime."""
    return datetime.now(timezone.utc)


def ensure_utc(dt: datetime) -> datetime:
    """Normalize a datetime (naive or aware) to timezone-aware UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def hash_password(plain_password: str) -> str:
    return bcrypt.generate_password_hash(plain_password).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    if not plain_password or not password_hash:
        return False
    try:
        return bool(bcrypt.check_password_hash(password_hash, plain_password))
    except Exception:
        return False


def hash_token(raw_token: str) -> str:
    """SHA-256 hex digest for storing reset, verification, and invitation tokens safely."""
    return hashlib.sha256(str(raw_token).encode("utf-8")).hexdigest()


def verify_token_hash(raw_token: str, token_hash: str) -> bool:
    if not raw_token or not token_hash:
        return False
    return hmac.compare_digest(hash_token(raw_token), token_hash)


def generate_secure_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def generate_short_code(length: int = 8) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(length))


def to_object_id(value: str | ObjectId | None) -> Optional[ObjectId]:
    if value is None:
        return None
    if isinstance(value, ObjectId):
        return value
    try:
        return ObjectId(str(value).strip())
    except (InvalidId, TypeError):
        return None


def safe_user_dict(user_doc: dict) -> dict:
    """Project a user document safely — NEVER exposes password hashes or secret tokens."""
    if not user_doc:
        return {}
    return {
        "id": str(user_doc.get("_id")),
        "full_name": user_doc.get("full_name", ""),
        "name": user_doc.get("full_name", ""),
        "email": user_doc.get("email", ""),
        "phone": user_doc.get("phone"),
        "role": user_doc.get("role"),
        "status": user_doc.get("status"),
        "email_verified": bool(user_doc.get("email_verified", False)),
        "profile_image_url": user_doc.get("profile_image_url"),
        "created_at": user_doc.get("created_at").isoformat()
        if isinstance(user_doc.get("created_at"), datetime)
        else user_doc.get("created_at"),
        "updated_at": user_doc.get("updated_at").isoformat()
        if isinstance(user_doc.get("updated_at"), datetime)
        else user_doc.get("updated_at"),
        "last_login_at": user_doc.get("last_login_at").isoformat()
        if isinstance(user_doc.get("last_login_at"), datetime)
        else user_doc.get("last_login_at"),
    }
