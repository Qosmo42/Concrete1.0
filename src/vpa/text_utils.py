"""Prepare short, natural speech text and infer supported languages."""

import re

from vpa.config import LANGUAGE_CODES, TTS_MAX_CHARS

# Distinctive romanized Hindi words; avoiding common English homographs
# reduces false positives. This is a heuristic, not a language model.
_HINGLISH_WORDS = {
    "aap", "aapka", "aapki", "aapko", "acha", "accha", "agar", "bata",
    "batao", "bataye", "chahiye", "hai", "hain", "hoga", "hogi", "hota",
    "kaise", "kaisey", "kitna", "kitne", "kitni", "kya", "kyun", "liye",
    "mera", "meri", "mujhe", "nahi", "nahin", "namaste", "sakta", "sakte",
    "sakti", "samajh", "wala", "wali", "yahan", "yeh", "zara",
}


def strip_markdown(text: str) -> str:
    """Keep the readable text while removing markdown and raw link URLs."""
    text = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"https?://[^\s<>]+", "", text)
    text = re.sub(r"(?m)^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)", "", text)
    text = re.sub(r"(?m)^\s*(?:`{3,}.*|[-*_]{3,})\s*$", "", text)
    text = re.sub(r"(\*{1,3}|_{1,3})(?=\S)(.+?)(?<=\S)\1", r"\2", text)
    text = text.replace("`", "")
    return re.sub(r"\s+", " ", text).strip()


def detect_language(text: str, detected_code: str | None = None) -> str:
    """Return English, Hindi, or Hinglish; prefer native script and code hints."""
    if re.search(r"[\u0900-\u097f]", text):
        return "Hindi"
    words = set(re.findall(r"[a-z]+", text.lower()))
    if words & _HINGLISH_WORDS:
        return "Hinglish"
    if detected_code and detected_code.lower() in {"hi", "hi-in"}:
        return "Hindi"
    return "English"


def language_code(language: str | None) -> str:
    """Return the supported Bulbul language code, defaulting to English."""
    return LANGUAGE_CODES.get((language or "").strip().lower(), "en-IN")


def chunk_text(text: str, max_chars: int = TTS_MAX_CHARS) -> list[str]:
    """Split at sentence or word boundaries, hard-splitting only long words."""
    if max_chars < 1:
        raise ValueError("max_chars must be positive")
    remaining = text.strip()
    chunks = []
    while len(remaining) > max_chars:
        window = remaining[:max_chars]
        # Prefer a sentence ending in the latter half of the available space.
        sentences = list(re.finditer(r"[.!?।](?=\s|$)", window))
        end = sentences[-1].end() if sentences else 0
        if end < max_chars // 2:
            end = max(window.rfind(" "), window.rfind("\n"), window.rfind("\t"))
        if end <= 0:
            end = max_chars
        chunks.append(remaining[:end].strip())
        remaining = remaining[end:].lstrip()
    if remaining:
        chunks.append(remaining)
    return chunks
