"""Small, dependency-free text helpers: tokenising, sentences, overlap."""

from __future__ import annotations

import re

STOPWORDS = frozenset(
    """a an and are as at be been being by can could do does for from has have
    if in into is it its itself of on or our over so such than that the their
    them then there these they this those through to under up via was we were
    what when where which while who will with within would all any each every
    also both other only own same per not no nor more most much very just
    must should shall may might need needs required require requires please
    supplier suppliers vendor vendors respondent respondents bidder bank
    department platform solution provide provides provided offer offers
    describe describes how whether including include includes us""".split()
)

# Words that appear in almost every requirement and carry no topic signal.
REQUIREMENT_NOISE = frozenset(
    """able option support supports supported use used using customer customers
    data""".split()
)

_TOKEN_RE = re.compile(r"[a-z0-9]+(?:[.\-/][a-z0-9]+)*")
_NUMBER_RE = re.compile(r"(?<![\w.])(\d+(?:\.\d+)?)(?![\w])")
_SENTENCE_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"(])")
_SUFFIXES = (
    "ations",
    "ation",
    "ability",
    "able",
    "ible",
    "ments",
    "ment",
    "ions",
    "ion",
    "ings",
    "ing",
    "ies",
    "ied",
    "ed",
    "es",
    "ly",
    "s",
    "e",
)


def stem(token: str) -> str:
    if any(ch.isdigit() for ch in token):
        return token
    for suffix in _SUFFIXES:
        if token.endswith(suffix) and len(token) - len(suffix) >= 4:
            return token[: -len(suffix)]
    return token


def tokens(text: str) -> list[str]:
    return [t.strip(".-/") for t in _TOKEN_RE.findall(text.lower()) if t.strip(".-/")]


def content_tokens(text: str, extra_stop: frozenset[str] = frozenset()) -> list[str]:
    out = []
    for t in tokens(text):
        if t in STOPWORDS or t in extra_stop or len(t) < 2:
            continue
        out.append(stem(t))
    return out


def sentences(text: str) -> list[str]:
    flat = " ".join(text.split())
    return [s.strip() for s in _SENTENCE_RE.split(flat) if s.strip()]


def numbers(text: str) -> set[str]:
    return {n.rstrip("0").rstrip(".") if "." in n else n for n in _NUMBER_RE.findall(text)}


def recall(query: str, passage: str, extra_stop: frozenset[str] = frozenset()) -> float:
    """Share of the query's content tokens that also occur in the passage."""
    q = set(content_tokens(query, extra_stop))
    if not q:
        return 0.0
    p = set(content_tokens(passage, extra_stop))
    return len(q & p) / len(q)


def lexical_support(claim: str, passage: str) -> float:
    """How well a passage supports a claim, 0..1. Numbers in the claim must appear."""
    claim_numbers = numbers(claim)
    if claim_numbers and not claim_numbers <= numbers(passage):
        return 0.0
    return recall(claim, passage)


LIMITATION_RE = re.compile(
    r"\b(does not currently offer|does not offer|not currently offer\w*|is not offered|"
    r"not available|not supported|is not provided)\b",
    re.IGNORECASE,
)
ROADMAP_RE = re.compile(
    r"\b(planned for|on the roadmap|in progress|has not yet|not yet completed|"
    r"specific to)\b",
    re.IGNORECASE,
)
