"""Deterministic text normalization.

Preserves paragraph structure (blank-line separators) because the chunker
splits on them, while collapsing redundant whitespace so chunk identity is
stable across incidental formatting differences.
"""

from __future__ import annotations

import re

_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def normalize_text(text: str) -> str:
    """Normalize whitespace and control characters; keep paragraph breaks.

    - Unifies CRLF/CR line endings to LF.
    - Drops control characters (keeps LF and HT).
    - Collapses runs of spaces/tabs to a single space.
    - Collapses 3+ newlines to exactly two (one blank line = paragraph break).
    - Strips leading/trailing whitespace.
    """
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _CONTROL_CHARS.sub("", text)
    text = re.sub(r"[^\S\n]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()
