"""Record security signals without collecting unnecessary personal data.

What is stored: the kind of event, the account involved (if any), the HTTP method and path,
a short technical detail, a truncated IP ("41.92.12.x") and a salted hash of the full IP so
repeated attempts from one address can be grouped. Never passwords, codes, tokens or message
content. Old events are pruned (SECURITY_EVENT_RETENTION_DAYS, default 90).
"""
import hashlib
import logging
from datetime import datetime, timedelta, timezone

from flask import current_app, has_request_context, request

from ..extensions import db

log = logging.getLogger("svt.security")

SEVERITY = {
    "login_failed": "info", "login_locked": "warning", "login_unknown_user": "info",
    "mfa_failed": "warning", "mfa_enabled": "info", "mfa_disabled": "warning",
    "new_device": "info", "session_hijack_suspected": "critical", "session_revoked": "info",
    "csrf_blocked": "warning", "origin_blocked": "warning", "rate_limited": "warning",
    "forbidden": "warning", "not_member": "info", "upload_rejected": "warning",
    "password_changed": "info", "password_reset": "info", "logout_all": "info",
    "admin_action_denied": "critical", "privilege_escalation_attempt": "critical",
    "email_verified": "info", "content_refused": "info",
}


def ip_hint(ip: str) -> str:
    if not ip:
        return ""
    if ":" in ip:      # IPv6: keep the /48
        return ":".join(ip.split(":")[:3]) + ":…"
    parts = ip.split(".")
    return ".".join(parts[:3] + ["x"]) if len(parts) == 4 else ""


def ip_hash(ip: str) -> str:
    if not ip:
        return ""
    salt = current_app.config["SECRET_KEY"]
    return hashlib.sha256(f"{salt}|ip|{ip}".encode()).hexdigest()[:16]


def record(kind: str, user=None, details: str = "", severity: str | None = None, commit: bool = False,
           user_id: int | None = None) -> None:
    """Add an event to the session. Set commit=True when the caller will not commit."""
    from ..models import SecurityEvent
    ip = method = path = ""
    if has_request_context():
        ip = (request.remote_addr or "")[:64]
        method, path = request.method, request.path[:200]
    uid = user_id if user_id is not None else getattr(user, "id", None)
    try:
        db.session.add(SecurityEvent(kind=kind[:40], severity=severity or SEVERITY.get(kind, "info"),
                                     user_id=uid, ip_hash=ip_hash(ip), ip_hint=ip_hint(ip), method=method,
                                     path=path, details=str(details)[:500]))
        if commit:
            db.session.commit()
    except Exception:   # a logging failure must never break the request
        log.exception("Could not record security event %s", kind)
        db.session.rollback()
    log.info("security %s user=%s path=%s %s", kind, uid, path, details)


def prune() -> int:
    from ..models import RateBucket, SecurityEvent, UserSession
    days = int(current_app.config.get("SECURITY_EVENT_RETENTION_DAYS", 90))
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    n = SecurityEvent.query.filter(SecurityEvent.created_at < cutoff).delete()
    UserSession.query.filter(UserSession.expires_at < cutoff).delete()
    import time
    RateBucket.query.filter(RateBucket.window_start < time.time() - 86400).delete()
    db.session.commit()
    return n
