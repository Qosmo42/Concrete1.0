"""Paragraph-aware chunking with a token cap (A4 Part C, research 05).

The 36-method study (arXiv 2603.06976) found content-aware chunking roughly
doubles nDCG@5 over fixed-character splitting, with paragraph grouping the
strongest overall. This module implements that default:

- Split on blank lines into paragraphs.
- Greedily group paragraphs up to ``token_cap`` tokens.
- A paragraph larger than the cap is split into sentence groups; a single
  sentence larger than the cap is hard-split on word boundaries.
- Optional tail overlap (``overlap_tokens``, default 0) carries the last N
  tokens of a chunk into the next to preserve context across boundaries.

The token counter is a protocol so the real model tokenizer can replace the
word-count heuristic without touching this logic.
"""

from __future__ import annotations

import re
from typing import Protocol

from rag_engine.models import ChunkerConfig

_SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")


class TokenCounter(Protocol):
    """Counts tokens in a text. Heuristic by default; swappable."""

    def count(self, text: str) -> int:
        ...


class WordCountTokenCounter:
    """Whitespace-token heuristic. Provider-neutral approximation.

    Deliberately boring and dependency-free: chunk sizing does not need the
    exact model tokenizer, and this keeps the default path installable without
    pulling in a tokenizer library. Swap in a model-specific counter via the
    :class:`TokenCounter` protocol when precision matters.
    """

    def count(self, text: str) -> int:
        return len(text.split())


def chunk_text(
    text: str,
    config: ChunkerConfig,
    counter: TokenCounter | None = None,
) -> list[str]:
    """Split ``text`` into chunk strings according to ``config``.

    Returns the raw chunk texts (before context prefixing / embedding). Empty
    input yields an empty list.
    """
    tokenizer = counter if counter is not None else WordCountTokenCounter()
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    if not paragraphs:
        return []

    chunks: list[str] = []
    current: list[str] = []
    current_tokens = 0

    def close_and_maybe_seed() -> None:
        """Flush the running chunk into ``chunks`` and seed overlap if set."""
        nonlocal current, current_tokens
        if not current:
            return
        flushed = _close(current, tokenizer, config)
        chunks.append(flushed.joined)
        current = []
        current_tokens = 0
        if flushed.seed:
            current = [flushed.seed]
            current_tokens = tokenizer.count(flushed.seed)

    for para in paragraphs:
        para_tokens = tokenizer.count(para)

        if para_tokens > config.token_cap:
            close_and_maybe_seed()
            for sentence_chunk in _split_oversized(para, config, tokenizer):
                chunks.append(sentence_chunk)
            continue

        if current and current_tokens + para_tokens > config.token_cap:
            close_and_maybe_seed()

        current.append(para)
        current_tokens += para_tokens

    if current:
        chunks.append(" ".join(current))

    return [c for c in chunks if c.strip()]


class _Flushed:
    __slots__ = ("joined", "seed")

    def __init__(self, joined: str, seed: str) -> None:
        self.joined = joined
        self.seed = seed


def _close(
    current: list[str],
    counter: TokenCounter,
    config: ChunkerConfig,
) -> _Flushed:
    joined = " ".join(current)
    if not config.overlap_tokens:
        return _Flushed(joined, "")
    return _Flushed(joined, _tail_tokens(joined, config.overlap_tokens, counter))


def _tail_tokens(text: str, n: int, counter: TokenCounter) -> str:
    if n <= 0:
        return ""
    words = text.split()
    if len(words) <= n:
        return text
    return " ".join(words[-n:])


def _split_oversized(
    para: str,
    config: ChunkerConfig,
    counter: TokenCounter,
) -> list[str]:
    """Split a paragraph that exceeds the token cap into sub-cap chunks."""
    sentences = [s for s in _SENTENCE_SPLIT.split(para) if s.strip()]
    groups: list[str] = []
    current: list[str] = []
    current_tokens = 0

    for sentence in sentences:
        sentence_tokens = counter.count(sentence)
        if sentence_tokens > config.token_cap:
            if current:
                groups.append(" ".join(current))
                current = []
                current_tokens = 0
            words = sentence.split()
            step = config.token_cap
            for i in range(0, len(words), step):
                groups.append(" ".join(words[i : i + step]))
            continue
        if current and current_tokens + sentence_tokens > config.token_cap:
            groups.append(" ".join(current))
            current = []
            current_tokens = 0
        current.append(sentence)
        current_tokens += sentence_tokens

    if current:
        groups.append(" ".join(current))
    return groups
