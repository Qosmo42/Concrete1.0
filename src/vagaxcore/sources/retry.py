"""Small retry and stable SHA-256 hash primitives shared by job sources."""
from __future__ import annotations

import hashlib
import time
from collections.abc import Callable

MAX_ATTEMPTS = 3


def stable_hash(value: str) -> str:
    """Deterministic 16-char SHA-256 hex digest safe for cross-run job IDs."""
    return hashlib.sha256(str(value).encode("utf-8")).hexdigest()[:16]


def retry_call[T](action: Callable[[], T], label: str, attempts: int = MAX_ATTEMPTS) -> T:
    """Retry a transient external HTTP/page fetch with linear backoff."""
    for attempt in range(1, attempts + 1):
        try:
            return action()
        except Exception:
            if attempt == attempts:
                raise
            print(f"  [{label}] tentativa {attempt}/{attempts} falhou; tentando novamente...")
            time.sleep(attempt)
    raise RuntimeError("unreachable")
