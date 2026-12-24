"""Small, dependency-free text helpers shared by ingestion and retrieval.

Keeping the BM25 tokenizer here matters: the *same* function must be used when building
the index and when tokenizing a query, otherwise keyword matching silently breaks.
"""

from __future__ import annotations

import re
import unicodedata

# ~4 characters per token is a good rule of thumb for English with Gemini/GPT-style
# tokenizers. We only need an estimate to size chunks, so we avoid a tokenizer dependency.
CHARS_PER_TOKEN = 4

# Abbreviations that end with a dot but do NOT end a sentence.
_ABBREVIATIONS = {"fig", "figs", "e.g", "i.e", "etc", "viz", "approx", "no", "nos", "vs", "dr", "mr", "mrs", "ch"}

_SENTENCE_BOUNDARY = re.compile(r"(?<=[.!?])\s+(?=[\"'“(]?[A-Z0-9])")

_STOPWORDS = frozenset(
    """a an the and or but if then else of in on at to for from by with without as is are was were be been
    being this that these those it its into over under than so such can could will would should may might
    do does did done has have had having not no yes we you he she they them their our your his her i me my
    what which who whom whose when where why how all any both each few more most other some own same very
    also there here about above below between through during before after again further once only just
    up down out off""".split()
)


def normalize_text(text: str) -> str:
    """Unicode-normalise (fixes ligatures like 'ﬁ'), unify quotes/dashes, collapse whitespace."""
    text = unicodedata.normalize("NFKC", text)
    text = text.replace("­", "")  # soft hyphen
    text = re.sub(r"[‘’]", "'", text)
    text = re.sub(r"[“”]", '"', text)
    text = re.sub(r"[–—]", "-", text)
    return re.sub(r"\s+", " ", text).strip()


def estimate_tokens(text: str) -> int:
    return max(1, round(len(text) / CHARS_PER_TOKEN))


def split_sentences(text: str) -> list[str]:
    """Regex sentence splitter that does not break on 'Fig. 6.2', 'e.g. ', etc."""
    pieces = _SENTENCE_BOUNDARY.split(text.strip())
    sentences: list[str] = []
    for piece in pieces:
        if sentences:
            last_word = sentences[-1].rsplit(" ", 1)[-1].rstrip(".").lower()
            if last_word in _ABBREVIATIONS:
                sentences[-1] = f"{sentences[-1]} {piece}"
                continue
        sentences.append(piece)
    return [s for s in (s.strip() for s in sentences) if s]


def _light_stem(word: str) -> str:
    """Very light plural folding so 'enzymes' matches 'enzyme' and 'arteries' matches 'artery'."""
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
        return word[:-1]
    return word


def tokenize_for_bm25(text: str) -> list[str]:
    """Lowercase, keep alphanumerics, drop stopwords, fold plurals."""
    words = re.findall(r"[a-z0-9]+", normalize_text(text).lower())
    return [_light_stem(w) for w in words if w not in _STOPWORDS and len(w) > 1]
