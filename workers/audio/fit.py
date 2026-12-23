"""Small, offline reference for aligning one continuous phrase, in VOICEVOX frames."""

from dataclasses import dataclass
from functools import lru_cache
import unicodedata

VOWELS = {
    c: v
    for v, cs in zip(
        "アイウエオ",
        (
            "アカガサザタダナハバパマヤラワァャ",
            "イキギシジチヂニヒビピミリィ",
            "ウクグスズツヅヌフブプムユルヴゥュ",
            "エケゲセゼテデネヘベペメレェ",
            "オコゴソゾトドノホボポモヨロヲォョ",
        ),
    )
    for c in cs
}
SMALL = "ャュョァィゥェォ"


def morae(reading):
    """Limited kana parser for the demo. Production must validate actual engine inventory."""
    out = []
    for c in unicodedata.normalize("NFKC", reading):
        if c.isspace():
            continue
        if "ぁ" <= c <= "ゖ":
            c = chr(ord(c) + 96)
        if c in SMALL and out and len(out[-1]) == 1 and out[-1] in VOWELS:
            out[-1] += c
        elif c == "ー" and out and out[-1][-1] in VOWELS:
            out.append(VOWELS[out[-1][-1]])
        elif c in "ンッ" or (c in VOWELS and c not in SMALL):
            out.append(c)
        else:
            raise ValueError(f"Check reading at {c!r}")
    if not out:
        raise ValueError("Missing reading")
    return out


@dataclass(frozen=True)
class Note:
    start: int
    end: int
    key: int


def align(reading, notes):
    """Return (cost, assignments) or None. Assignments are note, kana, source mora index.
    Costs/limits are heuristic. Never cross a gap when holding a vowel.
    """
    tokens = morae(reading)
    last = 0
    for n in notes:
        if n.start < last or n.end <= n.start or not 0 <= n.key <= 127:
            raise ValueError("Invalid notes")
        last = n.end

    @lru_cache(None)
    def solve(i, j, held=False):
        if j == len(notes):
            return (0, ()) if i == len(tokens) else None
        n = notes[j]
        length = n.end - n.start
        choices = []

        def put(taken, penalty, items):
            rest = solve(i + taken, j + 1, taken == 0)
            if rest is not None:
                choices.append((rest[0] + penalty, items + rest[1]))

        if length < 6:
            return None
        if i < len(tokens):
            token = tokens[i]
            put(
                1,
                max(0, 10 - length) + (6 if token in "ンッ" and length > 24 else 0),
                ((n, token, i),),
            )
            if length >= 26 and i + 1 < len(tokens):
                mid = (n.start + n.end) // 2
                put(
                    2,
                    8,
                    (
                        (Note(n.start, mid, n.key), token, i),
                        (Note(mid, n.end, n.key), tokens[i + 1], i + 1),
                    ),
                )
        if i and j and notes[j - 1].end == n.start and tokens[i - 1][-1] in VOWELS:
            put(0, 2 + 6 * held, ((n, VOWELS[tokens[i - 1][-1]], i - 1),))
        return min(choices, key=lambda pair: pair[0], default=None)

    return solve(0, 0)
