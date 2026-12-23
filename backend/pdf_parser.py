"""Real PDF / text page-by-page extractor for PEC-SAARTHI."""

from __future__ import annotations

import io
import re
from pathlib import Path
from typing import Any

from pypdf import PdfReader

CHARS_PER_TEXT_PAGE = 2000


def _clean_text(text: str) -> str:
    """Normalize PDF/text whitespace while keeping paragraph breaks readable."""
    if not text:
        return ""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def format_file_size(num_bytes: int) -> str:
    """Format byte count into human-readable KB / MB string."""
    if num_bytes <= 0:
        return "0 KB"
    if num_bytes < 1024 * 1024:
        return f"{max(1, round(num_bytes / 1024))} KB"
    return f"{num_bytes / (1024 * 1024):.1f} MB"


def _split_text_into_pages(raw_text: str, chunk_size: int = CHARS_PER_TEXT_PAGE) -> list[dict[str, Any]]:
    cleaned = _clean_text(raw_text)
    if not cleaned:
        return [{"page": 1, "text": ""}]

    pages: list[dict[str, Any]] = []
    start = 0
    total = len(cleaned)
    page_num = 1

    while start < total:
        end = min(total, start + chunk_size)
        if end < total:
            # Prefer breaking on paragraph or sentence boundary
            para_break = cleaned.rfind("\n\n", start, end)
            line_break = cleaned.rfind("\n", start, end)
            space_break = cleaned.rfind(" ", start, end)
            for candidate in (para_break, line_break, space_break):
                if candidate > start + int(chunk_size * 0.6):
                    end = candidate
                    break
        chunk = cleaned[start:end].strip()
        if chunk:
            pages.append({"page": page_num, "text": chunk})
            page_num += 1
        start = end if end > start else start + chunk_size

    return pages or [{"page": 1, "text": ""}]


def extract_pages(file_bytes: bytes, filename: str) -> list[dict[str, Any]]:
    """Extract numbered page dictionaries: [{"page": int, "text": str}, ...].

    Supports `.pdf` via pypdf and plain text formats (`.txt`, `.md`, `.csv`, `.log`).
    Gracefully handles empty or scanned PDF pages without crashing.
    """
    ext = Path(filename or "").suffix.lower()

    if ext == ".pdf":
        pages: list[dict[str, Any]] = []
        try:
            reader = PdfReader(io.BytesIO(file_bytes))
            for idx, page in enumerate(reader.pages):
                try:
                    raw = page.extract_text() or ""
                except Exception:
                    raw = ""
                cleaned = _clean_text(raw)
                pages.append(
                    {
                        "page": idx + 1,
                        "text": cleaned
                        if cleaned
                        else "[No extractable text on this page — may be scanned image.]",
                    }
                )
        except Exception as exc:
            return [
                {
                    "page": 1,
                    "text": f"[Unable to parse PDF text cleanly: {exc}. File saved for reference.]",
                }
            ]

        return pages or [{"page": 1, "text": "[Empty PDF document.]"}]

    # Plain text / markdown / notes fallback
    try:
        decoded = file_bytes.decode("utf-8")
    except UnicodeDecodeError:
        decoded = file_bytes.decode("latin-1", errors="ignore")

    return _split_text_into_pages(decoded)
