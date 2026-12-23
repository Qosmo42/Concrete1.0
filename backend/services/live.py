"""Wakes live message streams the moment something changes.

Each process keeps a version counter; writers call notify() after committing and every open
stream in this process wakes at once. Streams in *other* processes (several gunicorn workers)
still see the change within about one second, because they also re-read the database between
waits. So delivery is instant on one process and near-instant everywhere, with no extra service.
"""
import threading

_cond = threading.Condition()
_version = 0


def notify() -> None:
    global _version
    with _cond:
        _version += 1
        _cond.notify_all()


def current() -> int:
    with _cond:
        return _version


def wait(seen: int, timeout: float) -> int:
    """Block until the version moves past `seen` or `timeout` seconds pass; return the version."""
    with _cond:
        if _version == seen:
            _cond.wait(timeout)
        return _version


# --------------------------------------------------------------------------- hosting fallback (v8)
# REALTIME_MODE=sse  : streams stay open up to ~50 s (instant delivery). Needs a server that can
#                      keep many connections open (gunicorn gthread, Docker, VPS, Fly, HF Spaces).
# REALTIME_MODE=poll : each stream request answers at once and the browser's EventSource comes
#                      back after REALTIME_POLL_MS (its standard "retry" field). Use it on hosts
#                      where every open connection blocks a worker (PythonAnywhere WSGI).
# Same endpoints, same front-end code: only the delay changes.
def poll_mode() -> bool:
    from flask import current_app
    return current_app.config.get("REALTIME_MODE", "sse") == "poll"


def window(requested: int, maximum: int) -> float:
    return 0.0 if poll_mode() else float(max(0, min(requested, maximum)))


def retry_ms(default: int) -> int:
    from flask import current_app
    return int(current_app.config.get("REALTIME_POLL_MS", 3000)) if poll_mode() else default
