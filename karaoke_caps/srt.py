"""Minimal SRT parsing, writing and word-level timing."""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass
class Word:
    text: str
    start: float
    end: float


@dataclass
class Cue:
    start: float
    end: float
    text: str

    def words(self) -> list[Word]:
        """Split a cue into words, timing spread by length (SRT has no word timing)."""
        tokens = self.text.split()
        if not tokens:
            return []
        weights = [max(len(t), 1) for t in tokens]
        total = sum(weights)
        span = max(self.end - self.start, 0.0)
        out, cursor = [], self.start
        for i, (tok, w) in enumerate(zip(tokens, weights)):
            dur = span * (w / total) if total else 0.0
            end = self.end if i == len(tokens) - 1 else cursor + dur
            out.append(Word(tok, cursor, end))
            cursor += dur
        return out


_TS = re.compile(r"(\d{2}):(\d{2}):(\d{2})[,.](\d{1,3})")
_BLOCK = re.compile(r"\r?\n\s*\r?\n")


def _to_seconds(h: str, m: str, s: str, ms: str) -> float:
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms.ljust(3, "0")) / 1000.0


def parse_srt(text: str) -> list[Cue]:
    cues: list[Cue] = []
    for block in _BLOCK.split(text.strip()):
        lines = [ln for ln in block.strip().splitlines() if ln.strip()]
        if len(lines) < 2:
            continue
        # a block is: optional index line, timestamp line, one or more text lines
        idx = 0
        if re.fullmatch(r"\d+", lines[0].strip()):
            idx = 1
        if idx >= len(lines):
            continue
        m = _TS.search(lines[idx])
        if not m:
            continue
        start = _to_seconds(*m.groups())
        # end timestamp: second timestamp on the same line
        times = _TS.findall(lines[idx])
        end = _to_seconds(*times[1]) if len(times) > 1 else start
        body = " ".join(lines[idx + 1:]).strip()
        body = re.sub(r"<[^>]+>", "", body)  # strip basic tags
        if body:
            cues.append(Cue(start, end, body))
    return cues


def _fmt_ts(t: float) -> str:
    if t < 0:
        t = 0.0
    h = int(t // 3600)
    m = int((t % 3600) // 60)
    s = int(t % 60)
    ms = int(round((t - int(t)) * 1000))
    if ms == 1000:
        ms = 0
        s += 1
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def format_srt(cues: list[Cue]) -> str:
    parts = []
    for i, c in enumerate(cues, 1):
        parts.append(f"{i}\n{_fmt_ts(c.start)} --> {_fmt_ts(c.end)}\n{c.text}\n")
    return "\n".join(parts)
