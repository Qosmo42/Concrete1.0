"""Server-side sessions: one row per signed-in device.

The signed Flask cookie only holds {uid, sv, sid}. The `sid` is a random 256-bit value
whose SHA-256 is stored in `user_session`. A request is authenticated only if:
  * the cookie signature is valid (SECRET_KEY),
  * the user is active and its session_version matches (password change, block, role change),
  * the session row exists, is not revoked, not expired and not idle for too long,
  * the browser/OS family is the same one that signed in (a stolen cookie replayed from
    another kind of device is refused and reported).
So even a forged or stolen cookie is useless once the row is revoked.
"""
import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone

from flask import current_app, request

from ..extensions import db
from ..models import PushSubscription, UserSession
from .security_events import ip_hint

DEVICE_COOKIE = "svt_device"


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt.replace(tzinfo=timezone.utc) if dt is not None and dt.tzinfo is None else dt


def sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


_BROWSERS = (("Edg", "Edge"), ("OPR", "Opera"), ("SamsungBrowser", "Samsung Internet"), ("Firefox", "Firefox"),
             ("CriOS", "Chrome"), ("FxiOS", "Firefox"), ("Chrome", "Chrome"), ("Safari", "Safari"))
_OSES = (("Android", "Android"), ("iPhone", "iOS"), ("iPad", "iOS"), ("Windows", "Windows"),
         ("Mac OS X", "macOS"), ("CrOS", "ChromeOS"), ("Linux", "Linux"))


def ua_family(ua: str | None = None) -> str:
    """Browser + OS family, without versions (a browser update must not log people out)."""
    ua = ua if ua is not None else (request.user_agent.string or "")
    browser = next((name for token, name in _BROWSERS if token in ua), "Navigateur")
    if "; wv)" in ua or re.search(r"\bwv\b", ua):
        browser = "App SVT AI"
    os_ = next((name for token, name in _OSES if token in ua), "Autre")
    return f"{browser} · {os_}"


def device_id(create: bool = True) -> tuple[str, bool]:
    """Long-lived random device id from its own cookie. Returns (id, is_new)."""
    raw = request.cookies.get(DEVICE_COOKIE, "")
    if re.fullmatch(r"[A-Za-z0-9_-]{20,64}", raw or ""):
        return raw, False
    return (secrets.token_urlsafe(24) if create else ""), True


def idle_limit(user, remember: bool) -> timedelta:
    cfg = current_app.config
    if user.rank >= 2:   # admins and super admins: short idle window, always
        return timedelta(minutes=cfg["ADMIN_SESSION_IDLE_MINUTES"])
    return timedelta(minutes=cfg["SESSION_IDLE_MINUTES_REMEMBER"] if remember else cfg["SESSION_IDLE_MINUTES"])


def create(user, remember: bool, device: str) -> tuple[str, UserSession]:
    raw = secrets.token_urlsafe(32)
    lifetime = timedelta(days=current_app.config["SESSION_ABSOLUTE_DAYS"]) if remember else timedelta(hours=24)
    row = UserSession(user_id=user.id, sid_hash=sha(raw), device_hash=sha(f"{user.id}|{device}"),
                      ua_family=ua_family(), ip_hint=ip_hint(request.remote_addr or ""), remember=remember,
                      expires_at=_now() + lifetime)
    db.session.add(row)
    return raw, row


def is_known_device(user, device: str) -> bool:
    return UserSession.query.filter_by(user_id=user.id, device_hash=sha(f"{user.id}|{device}")).first() is not None


def validate(user, raw_sid: str | None):
    """Returns (row, problem). problem is None, 'missing', 'revoked', 'expired', 'idle' or 'hijack'."""
    if not raw_sid:
        return None, "missing"
    row = UserSession.query.filter_by(sid_hash=sha(raw_sid)).first()
    if row is None or row.user_id != user.id:
        return None, "missing"
    if row.revoked_at is not None:
        return row, "revoked"
    now = _now()
    if _aware(row.expires_at) < now:
        return row, "expired"
    if now - _aware(row.last_seen_at) > idle_limit(user, row.remember):
        return row, "idle"
    if row.ua_family and row.ua_family != ua_family():
        return row, "hijack"
    if (now - _aware(row.last_seen_at)).total_seconds() > 60:   # one write per minute at most
        row.last_seen_at = now
        user.last_seen_at = now
        row.ip_hint = ip_hint(request.remote_addr or "")
        db.session.commit()
    return row, None


def revoke(row: UserSession, reason: str) -> None:
    if row.revoked_at is None:
        row.revoked_at = _now()
        row.revoke_reason = reason[:40]
        # that browser must stop receiving this account's push notifications
        PushSubscription.query.filter_by(session_id=row.id).delete(synchronize_session=False)


def revoke_all(user_id: int, reason: str, except_id: int | None = None) -> int:
    q = UserSession.query.filter(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
    if except_id:
        q = q.filter(UserSession.id != except_id)
    rows = q.all()
    for r in rows:
        revoke(r, reason)
    return len(rows)


def to_dict(row: UserSession, current_id: int | None) -> dict:
    return {"id": row.id, "device": row.ua_family, "ip_hint": row.ip_hint, "remember": row.remember,
            "created_at": _aware(row.created_at).isoformat(), "last_seen_at": _aware(row.last_seen_at).isoformat(),
            "current": row.id == current_id}
