"""One-time links for password reset and professor invitations.

The raw token only exists in the link. The database stores its SHA-256, so a leaked
database cannot be used to take over accounts.
"""
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from flask import current_app

from ..extensions import db
from ..models import AuthToken, User

TTL = {"reset": timedelta(hours=1), "invite": timedelta(days=7), "verify": timedelta(days=3)}


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def issue(user: User, purpose: str) -> str:
    # Only the newest link of a given purpose is valid.
    AuthToken.query.filter_by(user_id=user.id, purpose=purpose, used_at=None).delete()
    raw = secrets.token_urlsafe(32)
    db.session.add(AuthToken(user_id=user.id, purpose=purpose, token_hash=_hash(raw),
                             expires_at=datetime.now(timezone.utc) + TTL[purpose]))
    return raw


def link(raw: str, purpose: str) -> str:
    base = current_app.config["APP_BASE_URL"].rstrip("/")
    if purpose == "verify":
        return f"{base}/verifier-email?token={raw}"
    return f"{base}/reinitialiser?token={raw}" + ("&invitation=1" if purpose == "invite" else "")


def consume(raw: str, purposes: tuple[str, ...] = ("reset", "invite")) -> AuthToken | None:
    """Single use. A token is only accepted for the purposes the caller expects (a "verify"
    link can never be used to reset a password)."""
    if not raw or len(raw) > 100:
        return None
    tok = AuthToken.query.filter_by(token_hash=_hash(raw)).first()
    if tok is not None and tok.purpose not in purposes:
        return None
    if tok is None or tok.used_at is not None or _aware(tok.expires_at) < datetime.now(timezone.utc):
        return None
    tok.used_at = datetime.now(timezone.utc)
    return tok
