"""v13: views / downloads / attempts of content items, the only source of "most viewed" analytics.

A view from the same user (or the same IP for visitors) on the same item is counted at most once
every DEDUPE_MINUTES, so reloading a page does not inflate the numbers.
"""
from datetime import timedelta

from ..extensions import db
from ..models import ContentEvent, Document, Video, utcnow

DEDUPE_MINUTES = 30
_recent: dict[str, object] = {}


def record(content_type: str, content_id: int, action: str = "view", user=None, subject: str = "",
           visitor_key: str = "") -> bool:
    if content_type not in ContentEvent.TYPES or action not in ContentEvent.ACTIONS or not content_id:
        return False
    now = utcnow()
    who = f"u{user.id}" if user is not None else f"ip{visitor_key}"
    key = f"{who}:{content_type}:{content_id}:{action}"
    last = _recent.get(key)
    if action == "view" and last is not None and now - last < timedelta(minutes=DEDUPE_MINUTES):
        return False
    if len(_recent) > 50_000:
        _recent.clear()
    _recent[key] = now
    from ..api.control import platform_setting
    purge_old()
    if action != "view" or platform_setting("collect_view_stats"):
        db.session.add(ContentEvent(content_type=content_type, content_id=int(content_id), action=action,
                                    user_id=user.id if user is not None else None, subject_slug=subject or ""))
    if content_type == "document":
        doc = db.session.get(Document, int(content_id))
        if doc is not None:
            if action == "download":
                doc.download_count = (doc.download_count or 0) + 1
            elif action == "view":
                doc.view_count = (doc.view_count or 0) + 1
    elif content_type == "video" and action == "view":
        v = db.session.get(Video, int(content_id))
        if v is not None:
            v.view_count = (v.view_count or 0) + 1
    return True


_last_purge = {"day": None}


def purge_old() -> int:
    """Delete view/download events older than the retention set in Paramètres (at most once a day per process)."""
    from ..api.control import platform_setting
    today = utcnow().date()
    if _last_purge["day"] == today:
        return 0
    _last_purge["day"] = today
    days = int(platform_setting("data_retention_days") or 0)
    if days <= 0:
        return 0
    return ContentEvent.query.filter(ContentEvent.created_at < utcnow() - timedelta(days=days)).delete(synchronize_session=False)
