"""Authentication helpers, custom AppError, and login rate limiting."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from typing import Any, Dict, Optional

from flask import current_app
from flask_jwt_extended import get_jwt_identity

from app.utils.security import to_object_id


class AppError(Exception):
    """Structured domain/API exception mapped cleanly to JSON error responses."""

    def __init__(
        self,
        message: str,
        error_code: str = "BAD_REQUEST",
        status_code: int = 400,
        details: Any = None,
    ):
        super().__init__(message)
        self.message = message
        self.error_code = error_code
        self.status_code = status_code
        self.details = details


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter (use Redis in multi-instance prod)."""

    def __init__(self) -> None:
        self._buckets: Dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check_and_record(self, key: str, max_attempts: int, window_seconds: int) -> bool:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            dq = self._buckets[key]
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= max_attempts:
                return False
            dq.append(now)
            return True

    def reset(self, key: str) -> None:
        with self._lock:
            self._buckets.pop(key, None)


login_rate_limiter = SlidingWindowRateLimiter()


def get_current_user_doc() -> Optional[dict]:
    """Fetch the authenticated user document from the DB using JWT identity."""
    user_id = to_object_id(get_jwt_identity())
    if user_id is None:
        return None
    repos = current_app.config["REPOS"]
    return repos.users.find_one({"_id": user_id})


def is_token_revoked(jwt_payload: dict) -> bool:
    """Check whether a JWT jti has been revoked in MongoDB `revoked_tokens`."""
    jti = jwt_payload.get("jti")
    if not jti:
        return True
    db = current_app.config["DB"]
    if not db.is_connected:
        return False
    repos = current_app.config["REPOS"]
    return repos.revoked_tokens.find_one({"jti": jti}) is not None
