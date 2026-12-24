"""Deterministic, display-only conversation titles.

Conversations used to be titled with the first 48 characters of the owner's
first message, which produced titles such as ``python3 - <<'PY' import json…``
or ``hi``.  This module derives a readable *display* title from the
conversation's opening messages without any model call and without mutating
stored data:

* An explicit title (one the owner chose, or one the client already cleaned)
  is always respected.
* A placeholder or legacy raw-prefix title is replaced, for display only, by a
  title derived from the first substantive owner message (code, heredocs and
  shell commands removed, greetings skipped), then the first meaningful
  assistant heading, then a dated fallback.

The TypeScript twin lives in ``frontend/src/conversationTitles.ts``; keep the
two in step.
"""

from __future__ import annotations

import re
import threading
from datetime import datetime
from typing import Any, Dict, Iterable, List, Optional, Tuple

MAX_TITLE_CHARS = 56
SAMPLE_MESSAGES = 12

PLACEHOLDER_TITLES = {
    "",
    "new conversation",
    "untitled conversation",
    "untitled",
    "conversation",
}

_GREETING_RE = re.compile(
    r"^(hi+|hello+|hey+|hiya|yo|howdy|good (morning|afternoon|evening)|thanks?( you)?|thank you|thx|ok(ay)?|"
    r"cool|great|nice|sure|yes|no|yep|nope|test(ing)?|ping|are you there|you there|what are you doing|"
    r"how are you( doing)?|what'?s up|sup)\b[\s!.?,]*(luna|sol|there|again|both|guys|all)?[\s!.?,]*$",
    re.IGNORECASE,
)

_SHELL_LINE_RE = re.compile(
    r"^\s*(\$\s|#!|(sudo|python3?|pip3?|npm|npx|node|git|cd|ls|rm|cp|mv|mkdir|cat|echo|export|source|"
    r"curl|wget|chmod|chown|systemctl|journalctl|docker|make|bash|sh|zsh|grep|sed|awk|find|tail|head|"
    r"kill|pkill|ps|uv|pytest|cargo|go|java|ssh|scp|tar|unzip|apt|apt-get|dnf|pacman)(\s|$))",
)
_CODEISH_LINE_RE = re.compile(
    r"^\s*(import |from \S+ import |def |class |return\b|for .+ in .+:|if .+:|elif |else:|try:|except|with .+:|"
    r"print\(|const |let |var |function |#include|[{}\[\]();]+\s*$|//|/\*|\*/)"
)
_HEREDOC_RE = re.compile(r"<<-?\s*['\"]?([A-Za-z_][A-Za-z0-9_]*)['\"]?")
_FENCE_RE = re.compile(r"^\s*(```|~~~)")
_POLITE_PREFIX_RE = re.compile(
    r"^(hi|hello|hey)?[\s,!]*(luna|sol)?[\s,!]*"
    r"(please\s+|pls\s+|can you\s+|could you\s+|would you\s+|will you\s+|i want you to\s+|i'd like you to\s+|"
    r"i would like you to\s+|i need you to\s+|help me\s+(to\s+)?|let'?s\s+)*",
    re.IGNORECASE,
)
_GENERIC_HEADINGS = {
    "summary", "overview", "status", "answer", "short answer", "tl;dr", "tldr", "details", "notes",
    "next steps", "recommendation", "recommendations", "conclusion", "context", "background", "result",
    "results", "update", "plan", "analysis", "my read", "quick status", "what i see", "here's what i see",
}
_HEADING_RE = re.compile(r"^\s{0,3}#{1,4}\s+(.+?)\s*#*\s*$")
_MD_INLINE_RE = re.compile(r"(\*\*|__|`|\*|_)(.+?)\1")


def _normalize_ws(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def strip_code(text: str) -> str:
    """Remove fenced blocks, heredoc bodies and lines that read as code or shell commands."""
    out: List[str] = []
    in_fence = False
    heredoc_end: Optional[str] = None
    for raw in (text or "").splitlines():
        line = raw.rstrip()
        if heredoc_end is not None:
            if line.strip() == heredoc_end:
                heredoc_end = None
            continue
        if _FENCE_RE.match(line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        m = _HEREDOC_RE.search(line)
        if m:
            heredoc_end = m.group(1)
            continue
        if _SHELL_LINE_RE.match(line) or _CODEISH_LINE_RE.match(line):
            continue
        stripped = line.strip()
        if stripped and _looks_like_path_or_symbols(stripped):
            continue
        out.append(line)
    return "\n".join(out)


def _looks_like_path_or_symbols(line: str) -> bool:
    if re.fullmatch(r"[~./A-Za-z0-9_\-]+/[~./A-Za-z0-9_\-/]*", line):
        return True
    letters = sum(ch.isalpha() for ch in line)
    return len(line) >= 6 and letters / max(1, len(line)) < 0.45


def is_greeting(text: str) -> bool:
    return bool(_GREETING_RE.match(_normalize_ws(text)))


def _first_sentence(text: str) -> str:
    """The first sentence that is not a greeting ("Hey Luna! What's…" -> "What's…")."""
    for para in re.split(r"\n\s*\n", text):
        para = _normalize_ws(re.sub(r"^\s*([-*+>]|\d+[.)])\s+", "", para, flags=re.MULTILINE))
        if not para:
            continue
        for part in re.split(r"(?<=[.!?])\s+(?=[A-Z])", para):
            if part and not is_greeting(part):
                return part
    return ""


def _shorten(text: str, limit: int = MAX_TITLE_CHARS) -> str:
    text = text.strip(" -–—:;,")
    if len(text) <= limit:
        return text
    cut = text[: limit + 1]
    space = cut.rfind(" ")
    if space >= limit * 0.6:
        cut = cut[:space]
    else:
        cut = cut[:limit]
    return cut.rstrip(" ,;:-–—") + "…"


def _capitalize(text: str) -> str:
    return text[:1].upper() + text[1:] if text else text


def title_from_owner_text(text: str) -> str:
    """A concise title from one owner message, or '' if it has no substantive prose."""
    prose = strip_code(text)
    sentence = _first_sentence(prose)
    if not sentence or is_greeting(sentence):
        return ""
    cleaned = _POLITE_PREFIX_RE.sub("", sentence).strip()
    cleaned = cleaned.rstrip("?.!").strip()
    if len(cleaned.split()) < 2 or not re.search(r"[A-Za-z]{3}", cleaned):
        return ""
    return _shorten(_capitalize(cleaned))


def _word_count(text: str) -> int:
    return len(text.split())


def title_from_assistant_text(text: str) -> str:
    """The first non-generic markdown heading of an assistant reply, or ''."""
    in_fence = False
    for line in (text or "").splitlines():
        if _FENCE_RE.match(line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        m = _HEADING_RE.match(line)
        if not m:
            continue
        heading = _MD_INLINE_RE.sub(r"\2", m.group(1)).strip(" :")
        if heading.lower() in _GENERIC_HEADINGS or _word_count(heading) < 2:
            continue
        return _shorten(heading)
    return ""


def _date_label(iso: Optional[str]) -> str:
    if not iso:
        return ""
    try:
        dt = datetime.fromisoformat(str(iso).replace("Z", "+00:00"))
    except ValueError:
        return ""
    return f"{dt.day} {dt.strftime('%b')}"


def is_placeholder_title(title: str, first_owner_text: Optional[str]) -> bool:
    """True when the stored title was not deliberately chosen.

    Covers the defaults and legacy titles that are just the first 48 characters
    of the first owner message (optionally followed by an ellipsis).
    """
    norm = _normalize_ws(title)
    if norm.lower() in PLACEHOLDER_TITLES:
        return True
    if first_owner_text is None:
        return False
    body = _normalize_ws(first_owner_text)
    prefix = norm[:-1].rstrip() if norm.endswith("…") else norm
    if not prefix:
        return True
    if body.startswith(prefix):
        # Respect a raw prefix that already reads as a decent title.
        return bool(strip_code(first_owner_text).strip() == "" or is_greeting(prefix) or len(prefix) >= 46
                    or _HEREDOC_RE.search(prefix) or _SHELL_LINE_RE.match(prefix))
    return False


def derive_display_title(conversation: Dict[str, Any], messages: Iterable[Dict[str, Any]]) -> Tuple[str, str]:
    """Return (display_title, source) where source is explicit|owner|assistant|fallback."""
    stored = str(conversation.get("title") or "")
    msgs = [m for m in messages if str(m.get("status") or "") not in {"FAILED"}]
    owner_msgs = [m for m in msgs if m.get("sender_role") == "owner"]
    first_owner = owner_msgs[0].get("content_text") if owner_msgs else None
    if not is_placeholder_title(stored, first_owner):
        return stored, "explicit"

    owner_candidate = ""
    owner_seq: Optional[int] = None
    for m in owner_msgs:
        cand = title_from_owner_text(str(m.get("content_text") or ""))
        if cand:
            owner_candidate, owner_seq = cand, int(m.get("seq") or 0)
            break

    def first_heading(after_seq: Optional[int]) -> str:
        for m in msgs:
            if m.get("sender_role") not in {"luna", "sol"}:
                continue
            if after_seq is not None and int(m.get("seq") or 0) <= after_seq:
                continue
            heading = title_from_assistant_text(str(m.get("content_text") or ""))
            if heading:
                return heading
        return ""

    # A concise owner request is the most recognisable title.  A long, run-on
    # one reads better as the heading of the answer it produced, when there is one.
    if owner_candidate and (_word_count(owner_candidate) <= 8 and not owner_candidate.endswith("…")):
        return owner_candidate, "owner"
    heading = first_heading(owner_seq)
    if heading:
        return heading, "assistant"
    if owner_candidate:
        return owner_candidate, "owner"

    date = _date_label(conversation.get("created_at_utc"))
    if owner_msgs and all(is_greeting(str(m.get("content_text") or "")) for m in owner_msgs):
        return (f"Check-in · {date}" if date else "Check-in"), "fallback"
    if not owner_msgs:
        return "New conversation", "fallback"
    return (f"Conversation · {date}" if date else "Conversation"), "fallback"


_CACHE_LOCK = threading.Lock()
_CACHE: Dict[Tuple[str, str, str], Tuple[str, str]] = {}
_CACHE_MAX = 2048


def annotate_display_titles(store: Any, project_id: str, conversations: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Return copies of ``conversations`` with ``display_title`` and ``display_title_source``.

    Read-only: reads at most SAMPLE_MESSAGES messages per conversation and caches
    by (conversation_id, updated_at_utc, title) so repeated list calls stay cheap.
    Any failure falls back to the stored title, so the list never breaks.
    """
    out: List[Dict[str, Any]] = []
    for conv in conversations:
        row = dict(conv)
        key = (str(row.get("conversation_id")), str(row.get("updated_at_utc")), str(row.get("title")))
        with _CACHE_LOCK:
            cached = _CACHE.get(key)
        if cached is None:
            try:
                msgs = store.list_conversation_messages(
                    str(row.get("conversation_id")), project_id=project_id, limit=SAMPLE_MESSAGES
                )
                cached = derive_display_title(row, msgs)
            except Exception:  # pragma: no cover - display must never break the list
                cached = (str(row.get("title") or "New conversation"), "explicit")
            with _CACHE_LOCK:
                if len(_CACHE) >= _CACHE_MAX:
                    _CACHE.clear()
                _CACHE[key] = cached
        row["display_title"], row["display_title_source"] = cached
        out.append(row)
    return out
