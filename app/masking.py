"""Mask sensitive strings for the UI; last `keep` characters stay visible."""
from __future__ import annotations


def mask(value: str, keep: int = 4) -> str:
    if not value or len(value) <= keep:
        return value
    return "•" * (len(value) - keep) + value[-keep:]


def redact_values(text: str, values) -> str:
    """Mask every occurrence of the given sensitive values (member ids, DOBs) inside free text."""
    for v in sorted({v for v in values if v and len(v) >= 3}, key=len, reverse=True):
        text = text.replace(v, mask(v) if len(v) > 6 else "•" * len(v))
    return text
