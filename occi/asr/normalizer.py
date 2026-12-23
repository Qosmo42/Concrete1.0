"""Hinglish text normalizer mapping Devanagari business terms to consistent English.

The Hindi Vosk model outputs English loanwords phonetically in Devanagari script
(for example ``क्रेडिट कार्ड`` or ``प्राइस``). This module loads a JSON
dictionary and rewrites matching terms into consistent English tokens while
leaving surrounding Hindi words intact.
"""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path

_LOGGER = logging.getLogger("occi.asr.normalizer")
_WHITESPACE_RE = re.compile(r"\s+")


class HinglishNormalizer:
    """Rewrites Devanagari loanwords using a longest-match-first JSON dictionary."""

    def __init__(self, mapping: dict[str, str] | None = None) -> None:
        self._mapping: dict[str, str] = {}
        self._pattern: re.Pattern[str] | None = None
        if mapping:
            self.set_mapping(mapping)

    @property
    def entries(self) -> dict[str, str]:
        """Return a copy of the loaded normalization dictionary."""
        return dict(self._mapping)

    def set_mapping(self, mapping: dict[str, str]) -> None:
        """Compile a fast regex matcher from ``source -> replacement`` entries."""
        cleaned = {
            k.strip(): v.strip()
            for k, v in mapping.items()
            if isinstance(k, str) and isinstance(v, str) and k.strip() and v.strip()
        }
        self._mapping = cleaned
        if not cleaned:
            self._pattern = None
            return

        # Match longest keys first so multi-word phrases win over single words.
        ordered = sorted(cleaned.keys(), key=len, reverse=True)
        escaped = "|".join(re.escape(key) for key in ordered)
        # Require non-Devanagari/non-alphanumeric boundaries so we don't corrupt
        # partial substrings inside unrelated Hindi words.
        self._pattern = re.compile(
            rf"(?<![\w\u0900-\u097F])(?:{escaped})(?![\w\u0900-\u097F])"
        )

    @classmethod
    def from_json_file(
        cls,
        primary_path: Path,
        custom_path: Path | None = None,
    ) -> HinglishNormalizer:
        """Load dictionary entries from ``primary_path`` and optional ``custom_path``."""
        merged: dict[str, str] = {}
        for path in (primary_path, custom_path):
            if path is None or not path.exists():
                continue
            try:
                raw = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    merged.update(
                        {
                            str(k): str(v)
                            for k, v in raw.items()
                            if isinstance(k, str) and isinstance(v, str)
                        }
                    )
                else:
                    _LOGGER.warning("Ignoring non-object normalizer JSON: %s", path)
            except (OSError, json.JSONDecodeError) as exc:
                _LOGGER.warning("Failed to load normalizer JSON %s: %s", path, exc)
        return cls(merged)

    def normalize(self, text: str) -> str:
        """Normalize recognized text by replacing mapped Devanagari terms."""
        if not text:
            return ""
        if self._pattern is not None:
            replaced = self._pattern.sub(
                lambda match: self._mapping.get(match.group(0), match.group(0)),
                text,
            )
        else:
            replaced = text
        return _WHITESPACE_RE.sub(" ", replaced).strip()
