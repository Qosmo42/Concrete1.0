"""Environment configuration read at call time.

Tests monkeypatch ``os.environ`` between calls, so every helper reads the
environment fresh instead of caching values at import time.
"""

from __future__ import annotations

import os

DEFAULT_REGION = "ap-south-1"
DEFAULT_FOG_SEASON = "Dec 1 – Feb 28"


def _clean(value: str | None) -> str:
    return value.strip() if isinstance(value, str) else ""


def env_name() -> str:
    """``FOGMODE_ENV`` (prod | demo | dev); defaults to ``dev``."""
    return _clean(os.environ.get("FOGMODE_ENV")).lower() or "dev"


def table_name() -> str:
    return _clean(os.environ.get("TABLE_NAME"))


def sns_topic_arn() -> str:
    return _clean(os.environ.get("SNS_TOPIC_ARN"))


def allowed_origins() -> list[str]:
    """Comma-separated ``ALLOWED_ORIGINS``; default ``["*"]``."""
    raw = _clean(os.environ.get("ALLOWED_ORIGINS"))
    if not raw:
        return ["*"]
    origins = [part.strip() for part in raw.split(",") if part.strip()]
    return origins or ["*"]


def eval_lookahead_min() -> int:
    """``EVAL_LOOKAHEAD_MIN`` (minutes before departure to start evaluating), default 180."""
    raw = _clean(os.environ.get("EVAL_LOOKAHEAD_MIN"))
    try:
        value = int(float(raw)) if raw else 180
    except ValueError:
        return 180
    return min(720, max(15, value))


def railradar_key() -> str:
    return _clean(os.environ.get("RAILRADAR_KEY"))


def public_web_url() -> str:
    return _clean(os.environ.get("PUBLIC_WEB_URL"))


def aws_region() -> str:
    return (
        _clean(os.environ.get("AWS_REGION"))
        or _clean(os.environ.get("AWS_DEFAULT_REGION"))
        or DEFAULT_REGION
    )


def railradar_daily_budget() -> int:
    raw = _clean(os.environ.get("RAILRADAR_DAILY_BUDGET"))
    try:
        return max(0, int(raw)) if raw else 80
    except ValueError:
        return 80


def quiet_hours_ist() -> tuple[int, int] | None:
    """Optional ``QUIET_HOURS_IST`` window (``HH:MM-HH:MM``, IST); empty = disabled.

    Inside the window non-critical transitions (SAFE -> WATCH) are held while
    AT_RISK / MISSED escalations bypass it (EDGE-CASES A4).
    """
    raw = _clean(os.environ.get("QUIET_HOURS_IST"))
    if not raw or "-" not in raw:
        return None
    start_raw, _, end_raw = raw.partition("-")
    try:
        sh, sm = (int(part) for part in start_raw.strip().split(":"))
        eh, em = (int(part) for part in end_raw.strip().split(":"))
    except ValueError:
        return None
    if not (0 <= sh <= 23 and 0 <= eh <= 23 and 0 <= sm <= 59 and 0 <= em <= 59):
        return None
    return sh * 60 + sm, eh * 60 + em


__all__ = [
    "DEFAULT_FOG_SEASON",
    "DEFAULT_REGION",
    "allowed_origins",
    "aws_region",
    "env_name",
    "eval_lookahead_min",
    "public_web_url",
    "quiet_hours_ist",
    "railradar_daily_budget",
    "railradar_key",
    "sns_topic_arn",
    "table_name",
]
