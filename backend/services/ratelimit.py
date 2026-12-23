"""Rate limits shared by every worker process, stored in the database (fixed windows).

Used for the sensitive, low-volume endpoints (login, 2FA, password reset, registration),
where a per-process in-memory counter would be bypassed by a multi-worker host such as
PythonAnywhere. High-volume limits (typing indicator, chat) stay in memory (security.limiter).
"""
import time

from sqlalchemy.exc import SQLAlchemyError

from ..extensions import db
from ..models import RateBucket


def hit(key: str, limit: int, window: float) -> bool:
    """Count one hit. Returns True if allowed, False if the limit is reached."""
    now = time.time()
    start = now - (now % window)
    key = key[:120]
    try:
        row = db.session.get(RateBucket, key)
        if row is None:
            db.session.add(RateBucket(key=key, window_start=start, count=1))
            db.session.commit()
            return True
        if row.window_start != start:
            row.window_start, row.count = start, 0
        if row.count >= limit:
            db.session.commit()
            return False
        row.count += 1
        db.session.commit()
        return True
    except SQLAlchemyError:
        db.session.rollback()
        return True   # never lock everybody out because of a database hiccup


def peek(key: str, window: float) -> int:
    now = time.time()
    row = db.session.get(RateBucket, key[:120])
    return row.count if row is not None and row.window_start == now - (now % window) else 0


def reset(key: str) -> None:
    RateBucket.query.filter_by(key=key[:120]).delete()
