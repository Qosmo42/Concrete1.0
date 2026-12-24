"""Cheap, offline detection of how the student wrote their question.

Used for two things:
  1. Deciding whether the question needs an LLM rewrite before search (English questions
     don't, which saves ~1 s and one API call for most questions).
  2. Telling the answer generator which style to reply in (Phase 3).

Hinglish has no fixed spelling ("kyun"/"kyon"/"kyu"), so we look for common function words
rather than trying to recognise every Hindi word.
"""

from __future__ import annotations

import re
from typing import Literal

LanguageStyle = Literal["english", "hinglish", "hindi"]

_DEVANAGARI = re.compile(r"[\u0900-\u097F]")
_LATIN = re.compile(r"[A-Za-z]")

# Words that basically never occur in English sentences: one is enough.
_STRONG_MARKERS = frozenset(
    """kaise kaisa kaisi kya kyu kyun kyon kyunki kaun kab kahan kitna kitne kitni hai hain hota
    hoti hote hua hue karta karti karte karna kare banta banti bante jata jati jaate jaati
    batao bataiye samjhao samjhaiye samjha matlab nahi nahin mein liye wala wali wale
    sakta sakti sakte chahiye hamare humein hamein kijiye kisne kisko kiska kiski kiske kaunsa
    kaunsi kaunse hoga hogi honge aap tum unka unki uska uski iska iski jeeta jeeti""".split()
)
# Short words that could be noise in English text (or typos): need two of them.
_WEAK_MARKERS = frozenset("ka ki ke ko se aur ye yeh wo woh bhi toh tha thi par".split())


def detect_language_style(text: str) -> LanguageStyle:
    devanagari = len(_DEVANAGARI.findall(text))
    latin = len(_LATIN.findall(text))
    if devanagari and devanagari >= 0.3 * (devanagari + latin):
        return "hindi"
    words = set(re.findall(r"[a-z]+", text.lower()))
    if words & _STRONG_MARKERS or len(words & _WEAK_MARKERS) >= 2:
        return "hinglish"
    return "english"
