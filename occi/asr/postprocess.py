"""Deterministic ASR post-processing chain: domain lexicon -> ITN -> Hinglish normalizer."""

from __future__ import annotations

import json
import logging
import os
import re
from pathlib import Path

from occi.asr.normalizer import HinglishNormalizer
from occi.intelligence.output_schema import (
    _AMBIGUOUS_NUMBER_WORDS,
    _SCALE_MULTIPLIERS,
    _SMALL_MULTIPLIERS,
    _TENS_MAP,
    _UNITS_MAP,
    _evaluate_number_phrase,
    _is_number_word_token,
    _matches_number_context,
)

_LOGGER = logging.getLogger("occi.asr.postprocess")
_WHITESPACE_RE = re.compile(r"\s+")
_TOKEN_RE = re.compile(r"[A-Za-z0-9\u0900-\u097F]+|[%₹]|-")

_SPOKEN_SINGLE_DIGIT: dict[str, str] = {
    "zero": "0",
    "oh": "0",
    "shunya": "0",
    "sunya": "0",
    "शून्य": "0",
    "one": "1",
    "ek": "1",
    "एक": "1",
    "two": "2",
    "do": "2",
    "दो": "2",
    "three": "3",
    "teen": "3",
    "तीन": "3",
    "four": "4",
    "chaar": "4",
    "char": "4",
    "चार": "4",
    "five": "5",
    "paanch": "5",
    "panch": "5",
    "पांच": "5",
    "पाँच": "5",
    "six": "6",
    "chhe": "6",
    "chah": "6",
    "छह": "6",
    "seven": "7",
    "saat": "7",
    "सात": "7",
    "eight": "8",
    "aath": "8",
    "आठ": "8",
    "nine": "9",
    "nao": "9",
    "nau": "9",
    "नौ": "9",
}

_DECIMAL_POINT_RE = re.compile(r"\b(\d+)\s+point\s+(\d+)\b", re.IGNORECASE)
_CURRENCY_AFTER_RE = re.compile(
    r"(?<![A-Za-z0-9₹])\b(\d[\d,]*(?:\.\d+)?)\s+(?:rupees?|rupaye|rupaya|rs\.?|inr|रुपये|रुपए)\b",
    re.IGNORECASE,
)
_CURRENCY_BEFORE_RE = re.compile(
    r"\b(?:rupees?|rupaye|rupaya|rs\.?|inr)\s+(\d[\d,]*(?:\.\d+)?)\b",
    re.IGNORECASE,
)
_PERCENT_AFTER_RE = re.compile(
    r"(?<![A-Za-z0-9])\b(\d+(?:\.\d+)?)\s+(?:percent|percentage|pratishat|प्रतिशत)\b",
    re.IGNORECASE,
)


def default_custom_corrections_path() -> Path:
    """Return ``%APPDATA%\\OCCI\\english_corrections_custom.json``."""
    appdata = os.environ.get("APPDATA")
    base = Path(appdata) if appdata else Path.home() / "AppData" / "Roaming"
    return base / "OCCI" / "english_corrections_custom.json"


class EnglishDomainLexicon:
    """Case-insensitive longest-match dictionary fixing spelled acronyms and domain terms."""

    def __init__(self, mapping: dict[str, str] | None = None) -> None:
        self._lower_map: dict[str, str] = {}
        self._pattern: re.Pattern[str] | None = None
        if mapping:
            self.set_mapping(mapping)

    def set_mapping(self, mapping: dict[str, str]) -> None:
        cleaned = {
            k.strip().lower(): v.strip()
            for k, v in mapping.items()
            if isinstance(k, str) and isinstance(v, str) and k.strip() and v.strip()
        }
        self._lower_map = cleaned
        if not cleaned:
            self._pattern = None
            return
        ordered = sorted(cleaned.keys(), key=len, reverse=True)
        escaped = "|".join(re.escape(k) for k in ordered)
        self._pattern = re.compile(
            rf"(?<![\w\u0900-\u097F])(?:{escaped})(?![\w\u0900-\u097F])",
            flags=re.IGNORECASE,
        )

    @classmethod
    def from_json_file(
        cls,
        primary_path: Path,
        custom_path: Path | None = None,
    ) -> EnglishDomainLexicon:
        merged: dict[str, str] = {}
        for path in (primary_path, custom_path):
            if path is None or not path.exists():
                continue
            try:
                raw = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    for k, v in raw.items():
                        if isinstance(k, str) and isinstance(v, str):
                            merged[k] = v
            except (OSError, json.JSONDecodeError) as exc:
                _LOGGER.warning("Failed to load English lexicon %s: %s", path, exc)
        return cls(merged)

    def apply(self, text: str) -> str:
        """Apply domain corrections to ``text`` cleanly."""
        if not text or self._pattern is None:
            return text
        return self._pattern.sub(
            lambda m: self._lower_map.get(m.group(0).lower(), m.group(0)),
            text,
        )


def _try_colloquial_three_digit(
    words: list[str],
) -> int | None:
    """Parse spoken 3-digit forms like ``nine ninety nine`` -> 999."""
    if (
        len(words) == 2
        and words[0] in _UNITS_MAP
        and 1 <= _UNITS_MAP[words[0]] <= 9
        and words[1] in _TENS_MAP
        and 20 <= _TENS_MAP[words[1]] <= 90
    ):
        return _UNITS_MAP[words[0]] * 100 + _TENS_MAP[words[1]]
    if (
        len(words) == 3
        and words[0] in _UNITS_MAP
        and 1 <= _UNITS_MAP[words[0]] <= 9
        and words[1] in _TENS_MAP
        and 20 <= _TENS_MAP[words[1]] <= 90
        and words[2] in _UNITS_MAP
        and 1 <= _UNITS_MAP[words[2]] <= 9
    ):
        return _UNITS_MAP[words[0]] * 100 + _TENS_MAP[words[1]] + _UNITS_MAP[words[2]]
    return None


def _try_digit_string(words: list[str]) -> str | None:
    """Convert 3+ spoken single digits (e.g. ``seven four two nine``) -> ``7429``."""
    if len(words) < 3:
        return None
    if not all(w in _SPOKEN_SINGLE_DIGIT for w in words):
        return None
    # Guard against colloquial 'one two' or ambiguous pairs; require >= 3 digits
    # and require >= 4 if 'do'/'ek' or 'oh' appears.
    if len(words) == 3 and any(w in {"do", "ek", "oh"} for w in words):
        return None
    return "".join(_SPOKEN_SINGLE_DIGIT[w] for w in words)


def _collect_number_span(
    tokens: list[re.Match[str]],
    text: str,
    start_idx: int,
) -> tuple[int, list[str], bool]:
    """Scan contiguous number-word tokens starting at ``start_idx``."""
    words: list[str] = []
    idx = start_idx
    seen_digit_seq = True
    while idx < len(tokens):
        tok_low = tokens[idx].group(0).lower()
        if idx > start_idx:
            gap = text[tokens[idx - 1].end() : tokens[idx].start()]
            if not re.fullmatch(r"[\s-]+", gap):
                break
        if not (_is_number_word_token(tok_low) or tok_low in _SPOKEN_SINGLE_DIGIT):
            break
        if tok_low not in _SPOKEN_SINGLE_DIGIT:
            seen_digit_seq = False
        if idx == start_idx and tok_low == "oh":
            break
        words.append(tok_low)
        idx += 1
    return idx, words, seen_digit_seq


def _should_convert_single_word(
    tokens: list[re.Match[str]],
    text: str,
    idx: int,
    word: str,
) -> bool:
    if word not in _AMBIGUOUS_NUMBER_WORDS:
        return _is_number_word_token(word)
    return _matches_number_context(tokens, text, idx, idx + 1)


def _is_structured_compound(words: list[str]) -> bool:
    """Return True for valid multi-word numbers (e.g. ``twenty five``, ``do hazaar``)."""
    if len(words) == 2 and words[0] in _TENS_MAP and words[1] in _UNITS_MAP:
        return 1 <= _UNITS_MAP[words[1]] <= 9
    return any(w in _SMALL_MULTIPLIERS or w in _SCALE_MULTIPLIERS for w in words)


def _convert_number_words(text: str) -> str:
    tokens = list(_TOKEN_RE.finditer(text))
    if not tokens:
        return text

    parts: list[str] = []
    cursor = 0
    idx = 0
    n = len(tokens)
    while idx < n:
        tok_low = tokens[idx].group(0).lower()
        if not _is_number_word_token(tok_low):
            idx += 1
            continue

        end_idx, words, all_digits = _collect_number_span(tokens, text, idx)
        if len(words) == 1:
            if not _should_convert_single_word(tokens, text, idx, words[0]):
                idx += 1
                continue
            if words[0] in _SMALL_MULTIPLIERS or words[0] in _SCALE_MULTIPLIERS:
                idx += 1
                continue
            replacement = str(_evaluate_number_phrase(words))
        else:
            digit_str = _try_digit_string(words) if all_digits else None
            colloq = _try_colloquial_three_digit(words)
            if digit_str is not None:
                replacement = digit_str
            elif colloq is not None:
                replacement = str(colloq)
            elif _is_structured_compound(words) and all(
                _is_number_word_token(w) for w in words
            ):
                replacement = str(_evaluate_number_phrase(words))
            else:
                idx += 1
                continue

        span_start = tokens[idx].start()
        span_end = tokens[end_idx - 1].end()
        parts.append(text[cursor:span_start])
        parts.append(replacement)
        cursor = span_end
        idx = end_idx

    parts.append(text[cursor:])
    return "".join(parts)


def inverse_text_normalize(text: str) -> str:
    """Convert English & Hinglish spoken numbers, rupees, percentages, and digit runs."""
    if not text or not text.strip():
        return text.strip()
    out = _convert_number_words(text)
    out = _DECIMAL_POINT_RE.sub(r"\1.\2", out)
    out = _CURRENCY_AFTER_RE.sub(r"₹\1", out)
    out = _CURRENCY_BEFORE_RE.sub(r"₹\1", out)
    out = _PERCENT_AFTER_RE.sub(r"\1%", out)
    return _WHITESPACE_RE.sub(" ", out).strip()


def _normalize_shouty_case(text: str) -> str:
    """Lowercase all-uppercase BPE transducer output before lexicon/ITN steps."""
    alpha_chars = [ch for ch in text if ch.isalpha()]
    if len(alpha_chars) >= 4 and all(ch.isupper() for ch in alpha_chars):
        return text.lower()
    return text


class AsrPostProcessor:
    """Ordered ASR post-processing pipeline: lexicon -> ITN -> Hinglish normalizer."""

    def __init__(
        self,
        hinglish_normalizer: HinglishNormalizer,
        english_lexicon: EnglishDomainLexicon | None = None,
        *,
        enable_itn: bool = True,
    ) -> None:
        self._hinglish = hinglish_normalizer
        self._lexicon = english_lexicon
        self._enable_itn = enable_itn

    def normalize(self, text: str) -> str:
        """Apply case normalization, domain lexicon, safe ITN, then Hinglish normalizer."""
        if not text:
            return ""
        out = _normalize_shouty_case(text)
        if self._lexicon is not None:
            out = self._lexicon.apply(out)
        if self._enable_itn:
            out = inverse_text_normalize(out)
        return self._hinglish.normalize(out)
