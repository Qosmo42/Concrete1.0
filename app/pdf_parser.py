"""PDF → clean text lines with page numbers, using PyMuPDF.

What this handles (all seen in the real NCERT Class 10 Science PDFs):
  * Running headers/footers ("Science 80", "Life Processes 81") → removed.
  * "Reprint 2026-27" watermarks and rotated side-margin text → removed.
  * Printed page numbers (e.g. "81") vs PDF page index (e.g. 3) → we detect the printed number
    so citations match what the student sees in their physical book.
  * Main headings drawn several times on top of themselves (a fake-bold effect), some copies
    split in two ("5.3 RESPIR" + "TION") → overlapping duplicates are dropped.
  * Drop caps ("H" + "ow do we tell...") → rejoined into "How do we tell...".
  * Vertical labels ("Q", "U", "E", ... one letter per line) → rejoined into "QUESTIONS".
  * Bullets that come out of the dingbat font as the letter "n" → turned into "•".
  * Ligatures/odd unicode → normalised.

The output is a flat list of `PdfLine`s in reading order. Each line remembers which text block
it came from, which the chunker uses as a paragraph boundary.
"""

from __future__ import annotations

import logging
import re
from collections import Counter
from dataclasses import dataclass, field, replace
from pathlib import Path

import pymupdf  # PyMuPDF (older code imports it as `fitz`)

from app.text_utils import normalize_text

log = logging.getLogger(__name__)

TOP_MARGIN_FRACTION = 0.08      # top 8% of the page = header zone
BOTTOM_MARGIN_FRACTION = 0.10   # bottom 10% = footer zone (NCERT footers sit at ~92% height)
BOILERPLATE_MIN_PAGE_SHARE = 0.4  # a margin line seen on >=40% of pages is a running header
OVERLAP_TOLERANCE = 2.5         # points; used to detect overprinted duplicate lines
BULLET = "•"

_REPRINT_RE = re.compile(r"^\s*reprint\s*\d{4}", re.IGNORECASE)
_PAGE_NO_RE = re.compile(r"^(?:(\d{1,4})\b.*|.*\D(\d{1,4}))$")
_DINGBAT_BULLET_RE = re.compile(r"^n(?:\s+|$)")  # a line starting with a lone "n" is a bullet glyph


@dataclass
class PdfLine:
    text: str
    pdf_page: int        # 1-based index inside the PDF file
    printed_page: int    # page number printed in the book (best effort)
    block_no: int        # global text-block counter → paragraph boundaries
    font_size: float
    is_bold: bool


@dataclass
class ParsedPdf:
    lines: list[PdfLine]
    num_pages: int
    page_number_source: str               # "printed" or "pdf_index"
    page_offset: int                      # printed_page = pdf_page + page_offset
    body_font_size: float                 # most common font size = normal paragraph text
    removed_boilerplate: list[str] = field(default_factory=list)


@dataclass
class _RawLine:
    text: str
    pdf_page: int
    block_no: int
    zone: str  # "top" | "body" | "bottom"
    font_size: float
    is_bold: bool
    bbox: tuple[float, float, float, float]


def _boilerplate_key(text: str) -> str:
    """Strip digits so 'Life Processes 81' and 'Life Processes 83' count as the same header."""
    return re.sub(r"\d+", "", text).strip().lower()


def _line_text(spans: list[dict]) -> str:
    """Join a line's spans. A big single capital followed by smaller text is a drop cap that
    shares the line ("H" + " " + "ow do we...") - join it without the space."""
    parts = [s for s in spans if s.get("text", "").strip()]
    if (
        len(parts) >= 2
        and len(parts[0]["text"].strip()) == 1
        and parts[0]["text"].strip().isupper()
        and parts[0].get("size", 0) > 1.5 * parts[1].get("size", 0)
        and parts[1]["text"].lstrip()[:1].islower()
    ):
        return parts[0]["text"].strip() + "".join(s["text"] for s in parts[1:]).lstrip()
    return "".join(s.get("text", "") for s in spans)


def _join_touching_fragments(lines: list[_RawLine]) -> list[_RawLine]:
    """Add the joined version of fragments that touch on the same baseline.

    Some overprinted headings never appear as one full line: one copy is split as
    "5.4 TR" + "ANSPORTATION", another as "5.4 TRANSPORT" + "ATION". Joining touching pieces
    (gap < 1pt, i.e. a split inside a word) recreates "5.4 TRANSPORTATION"; the fragments are
    then removed by `_drop_overprinted` because the joined line covers them.
    """
    result: list[_RawLine] = []
    for a in lines:
        result.append(a)  # joined lines go right after `a`, so reading order is kept
        for b in lines:
            if a is b or a.font_size != b.font_size:
                continue
            ax0, ay0, ax1, ay1 = a.bbox
            bx0, by0, bx1, by1 = b.bbox
            if abs(ay0 - by0) < OVERLAP_TOLERANCE and abs(ay1 - by1) < OVERLAP_TOLERANCE and -1.0 <= bx0 - ax1 < 1.0:
                result.append(replace(a, text=a.text + b.text, bbox=(ax0, min(ay0, by0), bx1, max(ay1, by1))))
    return result


def _drop_overprinted(lines: list[_RawLine]) -> list[_RawLine]:
    """Remove lines that are covered by another, longer-or-equal line at the same spot.

    NCERT fakes bold headings by drawing the text several times, sometimes in fragments. A
    fragment is dropped only if (a) its box sits inside the other line's box at the same height
    and (b) its text is part of the other line's text, so ordinary text is never touched.
    """
    kept: list[_RawLine] = []
    for i, line in enumerate(lines):
        x0, y0, x1, y1 = line.bbox
        covered = False
        for j, other in enumerate(lines):
            if i == j or len(line.text) < 2:
                continue
            ox0, oy0, ox1, oy1 = other.bbox
            same_spot = (
                abs(y0 - oy0) < OVERLAP_TOLERANCE
                and abs(y1 - oy1) < OVERLAP_TOLERANCE
                and ox0 <= x0 + OVERLAP_TOLERANCE
                and ox1 >= x1 - OVERLAP_TOLERANCE
            )
            if same_spot and line.text in other.text and (len(other.text) > len(line.text) or j < i):
                covered = True
                break
        if not covered:
            kept.append(line)
    return kept


def _merge_letter_runs(lines: list[_RawLine]) -> list[_RawLine]:
    """Rejoin vertical labels ('Q','U',...,'S' → 'QUESTIONS') and drop caps ('H' + 'ow' → 'How')."""
    merged: list[_RawLine] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if len(line.text) == 1 and line.text.isalpha() and line.text.isupper():
            j = i
            while (
                j < len(lines)
                and len(lines[j].text) == 1
                and lines[j].text.isalpha()
                and lines[j].text.isupper()
                and lines[j].pdf_page == line.pdf_page
            ):
                j += 1
            if j - i >= 3:  # vertical word
                merged.append(replace(line, text="".join(l.text for l in lines[i:j])))
                i = j
                continue
            nxt = lines[i + 1] if i + 1 < len(lines) else None
            if nxt and nxt.text[:1].islower() and line.font_size > 1.5 * nxt.font_size:  # drop cap
                merged.append(replace(nxt, text=line.text + nxt.text))
                i += 2
                continue
        merged.append(line)
        i += 1
    return merged


def _extract_raw_lines(doc: pymupdf.Document) -> list[_RawLine]:
    raw: list[_RawLine] = []
    block_counter = 0
    for page_index, page in enumerate(doc):
        height = page.rect.height
        page_lines: list[_RawLine] = []
        for block in page.get_text("dict", sort=True).get("blocks", []):
            if block.get("type") != 0:  # 0 = text, 1 = image
                continue
            block_counter += 1
            for line in block.get("lines", []):
                _, dy = line.get("dir", (1.0, 0.0))
                if abs(dy) > 0.1:  # rotated text (side-margin watermarks)
                    continue
                spans = line.get("spans", [])
                text = normalize_text(_line_text(spans))
                if not text:
                    continue
                text = _DINGBAT_BULLET_RE.sub(BULLET + " ", text, count=1).strip()
                x0, y0, x1, y1 = line["bbox"]
                if y1 < height * TOP_MARGIN_FRACTION:
                    zone = "top"
                elif y0 > height * (1 - BOTTOM_MARGIN_FRACTION):
                    zone = "bottom"
                else:
                    zone = "body"
                page_lines.append(
                    _RawLine(
                        text=text,
                        pdf_page=page_index + 1,
                        block_no=block_counter,
                        zone=zone,
                        font_size=round(max((s.get("size", 0.0) for s in spans), default=0.0), 1),
                        is_bold=any(
                            (s.get("flags", 0) & 16) or "bold" in s.get("font", "").lower() for s in spans
                        ),
                        bbox=(x0, y0, x1, y1),
                    )
                )
        raw.extend(_drop_overprinted(_join_touching_fragments(page_lines)))
    return _merge_letter_runs(raw)


def _detect_page_offset(raw: list[_RawLine]) -> tuple[int, str]:
    """Find the printed page number on each page and return the most common (printed - pdf) offset.

    Using the *most common* offset makes this robust to noise (a stray number in a footer) and
    also gives a page number to pages where none is printed (e.g. the chapter's first page).
    """
    offsets: Counter[int] = Counter()
    for line in raw:
        if line.zone == "body" or len(line.text) > 40 or _REPRINT_RE.match(line.text):
            continue
        match = _PAGE_NO_RE.match(line.text)
        if match:
            number = int(match.group(1) or match.group(2))
            if 0 < number < 2000:
                offsets[number - line.pdf_page] += 1
    if not offsets:
        return 0, "pdf_index"
    offset, votes = offsets.most_common(1)[0]
    return (offset, "printed") if votes >= 2 or len(offsets) == 1 else (0, "pdf_index")


def _body_font_size(raw: list[_RawLine]) -> float:
    sizes: Counter[float] = Counter()
    for line in raw:
        if line.zone == "body":
            sizes[line.font_size] += len(line.text)
    return sizes.most_common(1)[0][0] if sizes else 0.0


def parse_pdf(pdf_path: Path) -> ParsedPdf:
    if not pdf_path.exists():
        raise FileNotFoundError(f"PDF not found: {pdf_path}")
    try:
        doc = pymupdf.open(pdf_path)
    except Exception as exc:  # PyMuPDF raises several exception types for corrupt files
        raise ValueError(f"Could not open {pdf_path.name} as a PDF: {exc}") from exc

    with doc:
        num_pages = doc.page_count
        raw = _extract_raw_lines(doc)

    if not raw:
        raise ValueError(
            f"No extractable text in {pdf_path.name}. It may be a scanned PDF (images only), "
            "which would need OCR."
        )

    offset, source = _detect_page_offset(raw)

    # Running headers/footers: margin text that repeats across many pages.
    pages_per_key: dict[str, set[int]] = {}
    for line in raw:
        if line.zone != "body":
            pages_per_key.setdefault(_boilerplate_key(line.text), set()).add(line.pdf_page)
    min_pages = max(2, int(num_pages * BOILERPLATE_MIN_PAGE_SHARE))
    boilerplate = {key for key, pages in pages_per_key.items() if len(pages) >= min_pages}

    lines: list[PdfLine] = []
    removed: set[str] = set()
    for line in raw:
        is_margin = line.zone != "body"
        if _REPRINT_RE.match(line.text):
            removed.add(line.text)
            continue
        if is_margin and (line.text.isdigit() or _boilerplate_key(line.text) in boilerplate):
            removed.add(line.text)
            continue
        lines.append(
            PdfLine(
                text=line.text,
                pdf_page=line.pdf_page,
                printed_page=line.pdf_page + offset,
                block_no=line.block_no,
                font_size=line.font_size,
                is_bold=line.is_bold,
            )
        )

    log.info(
        "Parsed %s: %d pages, %d lines kept, %d boilerplate variants removed, page numbers from %s (offset %+d)",
        pdf_path.name, num_pages, len(lines), len(removed), source, offset,
    )
    return ParsedPdf(
        lines=lines,
        num_pages=num_pages,
        page_number_source=source,
        page_offset=offset,
        body_font_size=_body_font_size(raw),
        removed_boilerplate=sorted(removed)[:20],
    )
