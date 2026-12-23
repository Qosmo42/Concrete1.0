"""Notifications: one function, send(), used by every feature that has news for someone.

Delivery, in order:
  1. a row in `notification` (the bell / notification centre), unless the user turned that kind off;
     rows with the same group_key collapse ("3 nouveaux messages de Prof");
  2. live: the open tabs receive it through the existing /api/messages/stream connection;
  3. Web Push to the browsers the user subscribed, only when no tab of theirs is open (otherwise
     the open tab already shows it), outside their quiet hours, and if push is on for that kind.

Push payloads are encrypted for the browser (RFC 8291) by pywebpush; the push service only
relays bytes it cannot read. Payloads carry a title, a short text and a link: never a password,
a token or a whole message thread.
"""
from __future__ import annotations

import json
import logging
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time as dtime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

from flask import current_app

from ..models import Notification, PushSubscription, User, UserSession, db

log = logging.getLogger(__name__)

# kind -> label, default channels, and whether the user may switch the in-app row off.
KINDS = {
    "message":    {"label": "Messages privés et de groupe", "inapp": True, "push": True, "locked": False},
    "call":       {"label": "Appels entrants et manqués", "inapp": True, "push": True, "locked": False},
    "class":      {"label": "Mes classes (annonces, documents, nouveaux élèves)", "inapp": True, "push": True, "locked": False},
    "assignment": {"label": "Devoirs (nouveaux, à rendre, corrigés)", "inapp": True, "push": True, "locked": False},
    "live":       {"label": "Activités en direct (quiz, classe en direct)", "inapp": True, "push": True, "locked": False},
    "reminder":   {"label": "Rappels automatiques (révision, devoirs à rendre, série)", "inapp": True, "push": True, "locked": False},
    "points":     {"label": "Points, badges et défis", "inapp": True, "push": False, "locked": False},
    "system":     {"label": "Annonces de l’administration", "inapp": True, "push": True, "locked": False},
    "support":    {"label": "Aide & support (réponses à vos demandes)", "inapp": True, "push": True, "locked": False},
    "security":   {"label": "Sécurité du compte (nouvelle connexion, mot de passe, 2FA)", "inapp": True, "push": True, "locked": True},
}
ONLINE_WINDOW = timedelta(seconds=90)
MAX_SUBSCRIPTIONS = 10
_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="webpush")
_vapid_lock = threading.Lock()
_vapid_cache: dict = {}


def _now():
    return datetime.now(timezone.utc)


def _aware(dt):
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# --------------------------------------------------------------------------- preferences
DEFAULT_QUIET = {"enabled": False, "start": "22:00", "end": "07:00"}


def _hhmm(value, default: str) -> str:
    try:
        h, m = str(value).split(":")
        return f"{min(max(int(h), 0), 23):02d}:{min(max(int(m), 0), 59):02d}"
    except (ValueError, TypeError):
        return default


def prefs(user: User) -> dict:
    try:
        raw = json.loads(user.notify_json or "{}")
    except (ValueError, TypeError):
        raw = {}
    kinds = {}
    for k, spec in KINDS.items():
        got = raw.get("kinds", {}).get(k, {}) if isinstance(raw.get("kinds"), dict) else {}
        got = got if isinstance(got, dict) else {}
        kinds[k] = {"inapp": True if spec["locked"] else bool(got.get("inapp", spec["inapp"])),
                    "push": bool(got.get("push", spec["push"]))}
    q = raw.get("quiet") if isinstance(raw.get("quiet"), dict) else {}
    quiet = {"enabled": bool(q.get("enabled", False)), "start": _hhmm(q.get("start"), DEFAULT_QUIET["start"]),
             "end": _hhmm(q.get("end"), DEFAULT_QUIET["end"])}
    s = raw.get("study") if isinstance(raw.get("study"), dict) else {}
    days = s.get("days") if isinstance(s.get("days"), list) else [0, 1, 2, 3, 4, 5]
    study = {"enabled": bool(s.get("enabled", user.role == "student")), "time": _hhmm(s.get("time"), "18:00"),
             "days": sorted({int(d) for d in days if str(d).isdigit() and 0 <= int(d) <= 6})}
    streak = bool(raw.get("streak", user.role == "student"))
    return {"kinds": kinds, "quiet": quiet, "study": study, "streak": streak}


def save_prefs(user: User, data: dict) -> dict:
    """Validates and stores; unknown kinds/keys are ignored, locked kinds stay in-app."""
    cur = prefs(user)
    if not isinstance(data, dict):
        raise ValueError("Format invalide.")
    for k, v in (data.get("kinds") or {}).items():
        if k in KINDS and isinstance(v, dict):
            for ch in ("inapp", "push"):
                if ch in v:
                    cur["kinds"][k][ch] = bool(v[ch])
            if KINDS[k]["locked"]:
                cur["kinds"][k]["inapp"] = True
    q = data.get("quiet")
    if isinstance(q, dict):
        cur["quiet"] = {"enabled": bool(q.get("enabled", cur["quiet"]["enabled"])),
                        "start": _hhmm(q.get("start", cur["quiet"]["start"]), cur["quiet"]["start"]),
                        "end": _hhmm(q.get("end", cur["quiet"]["end"]), cur["quiet"]["end"])}
    st = data.get("study")
    if isinstance(st, dict):
        if "enabled" in st:
            cur["study"]["enabled"] = bool(st["enabled"])
        if "time" in st:
            cur["study"]["time"] = _hhmm(st["time"], cur["study"]["time"])
        if isinstance(st.get("days"), list):
            cur["study"]["days"] = sorted({int(d) for d in st["days"] if str(d).isdigit() and 0 <= int(d) <= 6})
    if "streak" in data:
        cur["streak"] = bool(data["streak"])
    user.notify_json = json.dumps(cur)
    return cur


def _tz():
    try:
        from zoneinfo import ZoneInfo
        return ZoneInfo(current_app.config.get("APP_TIMEZONE", "Africa/Casablanca"))
    except Exception:  # noqa: BLE001 - missing tz database: fall back to UTC
        return timezone.utc


def in_quiet_hours(p: dict, now: datetime | None = None) -> bool:
    q = p["quiet"]
    if not q["enabled"]:
        return False
    local = (now or _now()).astimezone(_tz()).time()
    start, end = (dtime(*map(int, q[x].split(":"))) for x in ("start", "end"))
    if start == end:
        return False
    return start <= local < end if start < end else (local >= start or local < end)


def is_online(user: User) -> bool:
    return user.last_seen_at is not None and _now() - _aware(user.last_seen_at) < ONLINE_WINDOW


# --------------------------------------------------------------------------- VAPID keys
def push_available() -> bool:
    if not current_app.config.get("WEB_PUSH_ENABLED", True):
        return False
    try:
        import pywebpush  # noqa: F401
        import py_vapid  # noqa: F401
    except ImportError:
        return False
    return True


def _key_path() -> Path:
    from ..config import BASE_DIR
    return BASE_DIR / "database" / ".vapid_private.pem"


def vapid():
    """Returns (Vapid object, public key as base64url) or (None, '')."""
    if not push_available():
        return None, ""
    from py_vapid import Vapid02
    from py_vapid.utils import b64urlencode
    from cryptography.hazmat.primitives import serialization

    configured = current_app.config.get("VAPID_PRIVATE_KEY", "")
    cache_key = configured or "file"
    with _vapid_lock:
        if cache_key in _vapid_cache:
            return _vapid_cache[cache_key]
        if configured:
            pem = Path(configured).read_bytes() if os.path.exists(configured) else configured.encode()
            v = Vapid02.from_pem(pem)
        else:
            path = _key_path()
            if current_app.config.get("TESTING"):
                v = Vapid02()
                v.generate_keys()
            elif path.exists():
                v = Vapid02.from_file(str(path))
            else:
                v = Vapid02()
                v.generate_keys()
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(v.private_pem())
                try:
                    os.chmod(path, 0o600)
                except OSError:
                    pass
        raw = v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        _vapid_cache[cache_key] = (v, b64urlencode(raw))
        return _vapid_cache[cache_key]


def _subject() -> str:
    sub = current_app.config.get("VAPID_SUBJECT") or ""
    if sub.startswith(("mailto:", "https://")):
        return sub
    sender = current_app.config.get("SMTP_FROM") or ""
    if "@" in sender:
        return "mailto:" + sender.split("<")[-1].strip("> ")
    base = current_app.config.get("APP_BASE_URL", "")
    return base if base.startswith("https://") else "mailto:admin@svt-ai.local"


def endpoint_allowed(endpoint: str) -> bool:
    try:
        u = urlparse(endpoint)
    except ValueError:
        return False
    host = (u.hostname or "").lower()
    if u.scheme != "https" or not host or u.username or u.password:
        return False
    for allowed in current_app.config.get("PUSH_ENDPOINT_HOSTS", []):
        allowed = allowed.lower()
        if host == allowed or (allowed.startswith(".") and host.endswith(allowed)):
            return True
    return False


# --------------------------------------------------------------------------- push delivery
def _live_subscriptions(user_id: int) -> list[PushSubscription]:
    """Subscriptions whose session is still valid (logout / revoked device = no more pushes)."""
    now = _now()
    out = []
    for s in PushSubscription.query.filter_by(user_id=user_id).all():
        sess = db.session.get(UserSession, s.session_id) if s.session_id else None
        if sess is None or sess.revoked_at is not None or _aware(sess.expires_at) < now:
            continue                       # removed by prune(); never pushed to
        out.append(s)
    return out


def _send_one(app, sub_id: int, info: dict, payload: str, ttl: int, urgency: str) -> bool:
    """Runs in a worker thread. Returns True when the push service accepted the message."""
    from pywebpush import WebPushException, webpush
    with app.app_context():
        v, _ = vapid()
        ok, gone = False, False
        try:
            webpush(subscription_info=info, data=payload, vapid_private_key=v,
                    vapid_claims={"sub": _subject()}, ttl=ttl, headers={"Urgency": urgency}, timeout=10)
            ok = True
        except WebPushException as e:
            code = getattr(e.response, "status_code", None)
            gone = code in (404, 410)          # the browser unsubscribed or the subscription expired
            log.info("web push refused (%s)", code)
        except Exception as e:  # noqa: BLE001 - network errors must never break the caller
            log.info("web push failed: %s", type(e).__name__)
        try:
            row = db.session.get(PushSubscription, sub_id)
            if row is not None:
                if gone or (not ok and row.failures >= 9):
                    db.session.delete(row)
                elif ok:
                    row.failures, row.last_ok_at = 0, _now()
                else:
                    row.failures += 1
                db.session.commit()
        except Exception:  # noqa: BLE001
            db.session.rollback()
        return ok


def push_to_user(user_id: int, payload: dict, ttl: int = 3600, urgency: str = "normal", wait: bool = False) -> dict:
    """Queues encrypted pushes to every live subscription of the user. wait=True (tests, 'test
    push' button) returns how many were accepted."""
    if not push_available():
        return {"sent": 0, "failed": 0, "subscriptions": 0}
    subs = _live_subscriptions(user_id)
    if not subs:
        return {"sent": 0, "failed": 0, "subscriptions": 0}
    vapid()                                      # make sure keys exist before the threads start
    app = current_app._get_current_object()
    data = json.dumps(payload, ensure_ascii=False)[:3500]
    futures = [_pool.submit(_send_one, app, s.id, {"endpoint": s.endpoint, "keys": {"p256dh": s.p256dh, "auth": s.auth}},
                            data, ttl, urgency) for s in subs]
    if not wait:
        return {"sent": None, "failed": None, "subscriptions": len(subs)}
    results = [f.result(timeout=30) for f in futures]
    return {"sent": sum(results), "failed": len(results) - sum(results), "subscriptions": len(subs)}


# --------------------------------------------------------------------------- the one entry point
def send(users, kind: str, title: str, body: str = "", link: str = "", data: dict | None = None,
         group: str = "", push: bool = True, urgency: str = "normal", ttl: int = 3600,
         actor_id: int | None = None, offline_only: bool = False) -> list[Notification]:
    """Create/merge notification rows and queue Web Push. The caller commits (rows are added to
    the current transaction); pushes go out at once in background threads.
    offline_only: no row for someone who has the site open (chat messages: the open tab already
    shows them live), only a "while you were away" row + push for the others."""
    if kind not in KINDS:
        raise ValueError(f"unknown notification kind {kind}")
    title, body, link = title.strip()[:160], (body or "").strip()[:500], (link or "")[:300]
    if link and not link.startswith("/"):
        link = ""                                    # internal links only (no open redirect)
    seen, rows, pushes = set(), [], []
    for u in users:
        user = u if isinstance(u, User) else db.session.get(User, u)
        if user is None or not user.is_active or user.id in seen or user.id == actor_id:
            continue
        seen.add(user.id)
        p = prefs(user)
        ch = p["kinds"][kind]
        row = None
        online = is_online(user)
        if offline_only and online:
            continue
        if ch["inapp"]:
            if group:
                row = (Notification.query.filter_by(user_id=user.id, group_key=group[:60])
                       .filter(Notification.read_at.is_(None)).order_by(Notification.id.desc()).first())
            if row is not None:
                row.count = (row.count or 1) + 1
                row.title, row.body, row.link = title, body, link or row.link
                row.data_json = json.dumps(data or {}, ensure_ascii=False)[:4000]
                row.created_at = _now()
            else:
                row = Notification(user_id=user.id, kind=kind, title=title, body=body, link=link,
                                   group_key=group[:60], data_json=json.dumps(data or {}, ensure_ascii=False)[:4000])
                db.session.add(row)
            rows.append(row)
        if push and ch["push"] and not online and not in_quiet_hours(p):
            pushes.append((user.id, row))
    db.session.flush()
    for user_id, row in pushes:
        count = row.count if row is not None and (row.count or 1) > 1 else 1
        push_to_user(user_id, {"title": title, "body": body if count == 1 else f"{body} (+{count - 1})",
                               "url": link or "/app/notifications", "kind": kind,
                               "tag": group or f"{kind}:{row.id if row is not None else 'x'}",
                               "id": row.id if row is not None else None},
                     ttl=ttl, urgency=urgency)
    return rows


def mark_group_read(user_id: int, group: str) -> int:
    n = (Notification.query.filter_by(user_id=user_id, group_key=group[:60])
         .filter(Notification.read_at.is_(None)).update({"read_at": _now()}, synchronize_session=False))
    return n


def prune(days: int | None = None) -> int:
    days = days or current_app.config.get("NOTIFICATION_RETENTION_DAYS", 120)
    cutoff = _now() - timedelta(days=days)
    n = Notification.query.filter(Notification.created_at < cutoff).delete(synchronize_session=False)
    dead = [s.id for s in PushSubscription.query.all()
            if (sess := db.session.get(UserSession, s.session_id) if s.session_id else None) is None
            or sess.revoked_at is not None or _aware(sess.expires_at) < _now()]
    if dead:
        PushSubscription.query.filter(PushSubscription.id.in_(dead)).delete(synchronize_session=False)
    db.session.commit()
    return n
