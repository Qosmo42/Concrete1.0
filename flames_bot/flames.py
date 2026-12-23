"""The FLAMES game: name cleaning, letter cancelling, elimination and a fun compatibility score.

Algorithm (traditional):
  1. Cross out letters that appear in BOTH names, one occurrence for one occurrence.
  2. Count the letters that are left (n).
  3. Walk round F-L-A-M-E-S: count n letters, strike the one you land on, carry on from the
     next letter, and repeat until a single letter survives.

Unicode-aware: a "letter" is a base character plus its combining marks, so Tamil names
(e.g. "பிரியா") are compared by their real letters instead of being mangled.
"""
from __future__ import annotations

import hashlib
import unicodedata
from collections import Counter
from dataclasses import dataclass
from typing import List, Optional, Tuple

FLAMES = "FLAMES"
MAX_LETTERS = 24

# compatibility range per outcome (a playful, deterministic score, not science!)
PCT_RANGE = {"F": (62, 88), "L": (80, 99), "A": (70, 92), "M": (85, 100), "E": (4, 35), "S": (55, 85)}


def clusters(name: str) -> List[str]:
    """Split a name into case-folded letters (base char + combining marks); drop everything else."""
    out: List[str] = []
    for ch in unicodedata.normalize("NFC", name).casefold():
        cat = unicodedata.category(ch)
        if cat.startswith("L"):
            out.append(ch)
        elif cat.startswith("M") and out:
            out[-1] += ch
    return out


@dataclass(frozen=True)
class CleanName:
    display: str          # tidy, upper-cased, letters and single spaces only
    letters: Tuple[str, ...]
    removed_special: bool # something was stripped (digits, emoji, punctuation...)


def clean_name(raw: str) -> Optional[CleanName]:
    """Return a cleaned name, or None if it contains no letters at all."""
    raw = unicodedata.normalize("NFC", raw or "").strip()
    kept: List[str] = []
    for ch in raw:
        cat = unicodedata.category(ch)
        if cat.startswith(("L", "M")):
            kept.append(ch)
        elif ch.isspace() or ch in "-_.":
            kept.append(" ")
    display = " ".join("".join(kept).split()).upper()
    letters = tuple(clusters(display))
    if not letters:
        return None
    stripped = "".join(ch for ch in raw if not ch.isspace())
    kept_letters = "".join(ch for ch in stripped if unicodedata.category(ch).startswith(("L", "M")))
    removed = len(kept_letters) != len(stripped.replace("-", "").replace("_", "").replace(".", ""))
    return CleanName(display, letters, removed)


@dataclass(frozen=True)
class Result:
    letter: str        # one of F L A M E S
    remaining: int     # letters left after cancelling (the FLAMES count)
    common: int        # letters cancelled per name
    percent: int       # fun compatibility score


def cancel(a: List[str], b: List[str]) -> Tuple[int, int]:
    """Return (letters cancelled in each name, letters remaining overall)."""
    common = sum((Counter(a) & Counter(b)).values())
    return common, len(a) + len(b) - 2 * common


def eliminate(count: int) -> str:
    """Traditional FLAMES elimination with the given count."""
    if count < 1:
        raise ValueError("count must be >= 1")
    items = list(FLAMES)
    idx = 0
    while len(items) > 1:
        idx = (idx + count - 1) % len(items)
        items.pop(idx)       # counting resumes at the letter that slid into `idx`
    return items[0]


def compatibility(letter: str, a: List[str], b: List[str]) -> int:
    """Deterministic, order-independent score inside the outcome's range."""
    key = "|".join(sorted(["".join(a), "".join(b)])) + "#" + letter
    frac = int(hashlib.sha256(key.encode("utf-8")).hexdigest()[:8], 16) / 0xFFFFFFFF
    lo, hi = PCT_RANGE[letter]
    return lo + round(frac * (hi - lo))


def calculate(name1: str, name2: str) -> Result:
    a, b = clusters(name1), clusters(name2)
    if not a or not b:
        raise ValueError("both names need at least one letter")
    common, remaining = cancel(a, b)
    if remaining == 0:  # identical names: nothing would be left, so count every letter instead
        remaining = len(a) + len(b)
    letter = eliminate(remaining)
    return Result(letter, remaining, common, compatibility(letter, a, b))
