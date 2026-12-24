"""Page-aware PyMuPDF handbook parser and tier-homogeneous chunk builder."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
import hashlib
from pathlib import Path
import re
import sqlite3
from bisect import bisect_right

import pymupdf

from hr_assistant.config import settings as default_settings
from hr_assistant.database import connect


POLICY_ID_PATTERN = re.compile(r"\bDFS-[A-Z]+-[A-Z0-9]+(?:\.\d+)*\b")
_PRINTED_PAGE_RE = re.compile(r"^Page\s+(\d+)\s*$", re.IGNORECASE)
_VERSION_RE = re.compile(r"Version\s+(\d+\.\d+)", re.IGNORECASE)
_DOC_ID_RE = re.compile(r"\b(DFS-HR-HB-\d{4}-V\d+)\b")
_EFFECTIVE_MONTH_YEAR_RE = re.compile(r"Effective\s+1\s+January\s+2027", re.IGNORECASE)
_VALID_TIERS = frozenset({"ALL", "MGR", "HR"})
_TIER_RANK = {"ALL": 0, "MGR": 1, "HR": 2}

REQUIRED_CHUNK_METADATA = frozenset(
    {
        "chunk_id",
        "document_id",
        "document_title",
        "document_version",
        "effective_date",
        "chapter_number",
        "chapter_title",
        "policy_id",
        "section_title",
        "page_number",
        "pdf_page_index",
        "access_tier",
        "source_file",
    }
)

_RUNNING_HEADER_LINES = (
    re.compile(r"^DECCAN FINANCIAL SERVICES Employee Handbook$", re.IGNORECASE),
    re.compile(r"^Version\s+\d+\.\d+\s*\|\s*Effective\s+.+\|\s*Internal\s*&\s*Confidential$", re.IGNORECASE),
    re.compile(r"^DFS$"),
    re.compile(r"^Deccan Financial Services\s*\|\s*Employee Handbook\s*\|\s*Confidential$", re.IGNORECASE),
    re.compile(r"^DFS-HR-HB-\d{4}-V\d+$"),
    _PRINTED_PAGE_RE,
)


class HandbookParseError(RuntimeError):
    """Raised when the handbook PDF or its authoritative SQLite metadata is invalid."""


@dataclass(frozen=True)
class HandbookChunk:
    """Single validated, tier-homogeneous handbook chunk."""

    chunk_id: str
    text: str
    metadata: dict[str, object]


@dataclass(frozen=True)
class ParsedHandbookResult:
    """Complete output and diagnostics from parsing the handbook PDF."""

    chunks: tuple[HandbookChunk, ...]
    pages_processed: int
    pages_with_text: int
    empty_pages: tuple[int, ...]
    chunks_by_tier: dict[str, int]
    policy_ids_detected: tuple[str, ...]
    invalid_metadata_count: int


def _compact(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", value.lower())


def _extract_printed_page(raw_text: str) -> int | None:
    for line in raw_text.splitlines()[:10]:
        match = _PRINTED_PAGE_RE.match(line.strip())
        if match:
            return int(match.group(1))
    return None


def _clean_page_text(raw_text: str) -> str:
    """Strip repeating PDF header/footer chrome while preserving policy content."""
    cleaned_lines: list[str] = []
    lines = raw_text.splitlines()
    for idx, line in enumerate(lines):
        stripped = line.strip()
        if idx < 8 and any(pattern.match(stripped) for pattern in _RUNNING_HEADER_LINES):
            continue
        cleaned_lines.append(line.rstrip())
    return "\n".join(cleaned_lines).strip()


def _extract_document_metadata(doc: pymupdf.Document, page_texts: list[str], source_name: str) -> dict[str, str]:
    pdf_meta = doc.metadata or {}
    combined_head = "\n".join(page_texts[:3])

    doc_title = str(pdf_meta.get("title") or "").strip()
    if doc_title.endswith("v7.0"):
        doc_title = doc_title[:-4].strip()
    if not doc_title:
        raise HandbookParseError("Handbook PDF is missing document title metadata")

    subject = str(pdf_meta.get("subject") or "")
    version_match = _VERSION_RE.search(subject) or _VERSION_RE.search(combined_head)
    doc_id_match = _DOC_ID_RE.search(subject) or _DOC_ID_RE.search(combined_head)
    if not version_match or not doc_id_match:
        raise HandbookParseError("Handbook PDF is missing document version or document ID")

    if _EFFECTIVE_MONTH_YEAR_RE.search(subject) or _EFFECTIVE_MONTH_YEAR_RE.search(combined_head):
        effective_date = "2027-01-01"
    else:
        raise HandbookParseError("Handbook PDF is missing effective date metadata")

    return {
        "document_id": doc_id_match.group(1),
        "document_title": doc_title,
        "document_version": version_match.group(1),
        "effective_date": effective_date,
        "source_file": source_name,
    }


def _find_chapter_heading_page(chapter_no: str, chapter_title: str, page_texts: list[str]) -> int | None:
    number = chapter_no.strip()
    marker = f"appendix{number.lower()}" if number.isalpha() else f"chapter{int(number):02d}"
    compact_title = _compact(chapter_title)
    for page_number, text in enumerate(page_texts, start=1):
        compact_text = _compact(text)
        marker_at = compact_text.find(marker)
        if marker_at < 0:
            continue
        title_at = compact_text.find(compact_title, marker_at)
        if compact_title and title_at >= marker_at and title_at - marker_at <= 240:
            return page_number
    return None


def _split_segment(segment: str, *, max_chars: int = 1500, overlap: int = 200) -> list[str]:
    if len(segment) <= max_chars:
        return [segment]
    pieces: list[str] = []
    start = 0
    step = max(200, max_chars - overlap)
    while start < len(segment):
        end = min(len(segment), start + max_chars)
        if end < len(segment):
            newline_cut = segment.rfind("\n", start + step // 2, end)
            space_cut = segment.rfind(" ", start + step // 2, end)
            cut = newline_cut if newline_cut > start else space_cut
            if cut > start:
                end = cut
        chunk = segment[start:end].strip()
        if chunk:
            pieces.append(chunk)
        if end >= len(segment):
            break
        start = max(start + 1, end - overlap)
    return pieces


def validate_chunk_metadata(metadata: dict[str, object], chapters: dict[str, tuple[str, str]], sections: dict[str, tuple[str, str, str]]) -> None:
    """Fail closed if chunk metadata is missing, malformed, or tier-inconsistent."""
    if not REQUIRED_CHUNK_METADATA <= metadata.keys():
        raise HandbookParseError("Chunk metadata is missing required fields")
    for field in (
        "chunk_id",
        "document_id",
        "document_title",
        "document_version",
        "effective_date",
        "chapter_number",
        "chapter_title",
        "policy_id",
        "section_title",
        "source_file",
        "access_tier",
    ):
        val = metadata.get(field)
        if not isinstance(val, str) or not val.strip():
            raise HandbookParseError(f"Chunk metadata field '{field}' is empty or invalid")

    tier = str(metadata["access_tier"])
    if tier not in _VALID_TIERS:
        raise HandbookParseError(f"Invalid access_tier '{tier}' in chunk metadata")

    page_number = metadata.get("page_number")
    pdf_page_index = metadata.get("pdf_page_index")
    if not isinstance(page_number, int) or page_number < 1 or pdf_page_index != page_number - 1:
        raise HandbookParseError("Chunk PDF page metadata is inconsistent")

    printed = metadata.get("printed_page_number")
    if printed is not None and (not isinstance(printed, int) or isinstance(printed, bool) or printed < 1):
        raise HandbookParseError("Chunk printed_page_number metadata is invalid")

    chapter_no = str(metadata["chapter_number"])
    chapter = chapters.get(chapter_no)
    if chapter is None or chapter[0] != metadata["chapter_title"]:
        raise HandbookParseError(f"Unknown or mismatched chapter metadata: {chapter_no}")
    if _TIER_RANK[tier] < _TIER_RANK[chapter[1]]:
        raise HandbookParseError(f"Chunk tier '{tier}' is weaker than chapter tier '{chapter[1]}'")

    policy_id = str(metadata["policy_id"])
    if policy_id != "unmatched":
        sec = sections.get(policy_id)
        if sec is None or sec[0] != chapter_no:
            raise HandbookParseError(f"Policy '{policy_id}' does not belong to chapter '{chapter_no}'")
        if _TIER_RANK[tier] < _TIER_RANK[sec[2]]:
            raise HandbookParseError(f"Chunk tier '{tier}' is weaker than section tier '{sec[2]}'")


def parse_handbook(
    pdf_path: str | Path | None = None,
    *,
    db_path: str | Path | None = None,
) -> ParsedHandbookResult:
    """Extract validated, page-aware, tier-homogeneous chunks from the local handbook PDF."""
    resolved_pdf = Path(pdf_path).resolve() if pdf_path else default_settings.resolved_handbook_pdf_path
    if not resolved_pdf.is_file():
        raise HandbookParseError(f"Handbook PDF not found: {resolved_pdf}")

    try:
        doc = pymupdf.open(str(resolved_pdf))
    except Exception as exc:
        raise HandbookParseError(f"Unable to open handbook PDF: {type(exc).__name__}") from exc

    try:
        if len(doc) == 0:
            raise HandbookParseError("Handbook PDF contains zero pages")
        raw_pages = [page.get_text("text") or "" for page in doc]
        doc_meta = _extract_document_metadata(doc, raw_pages, resolved_pdf.name)
    finally:
        doc.close()

    cleaned_pages = [_clean_page_text(raw) for raw in raw_pages]
    empty_pages = tuple(i for i, txt in enumerate(cleaned_pages, start=1) if not txt)
    if len(empty_pages) == len(cleaned_pages):
        raise HandbookParseError("Handbook PDF yielded no extractable text")

    db = connect(readonly=True, db_path=db_path)
    try:
        chapter_rows = db.execute(
            "SELECT chapter_no, title, access_tier, page_start FROM handbook_chapters"
        ).fetchall()
        section_rows = db.execute(
            "SELECT policy_id, chapter_no, title, access_tier, page_start FROM handbook_sections"
        ).fetchall()
    finally:
        db.close()

    if not chapter_rows or not section_rows:
        raise HandbookParseError("Authoritative handbook metadata tables are empty")

    chapters_map: dict[str, tuple[str, str]] = {}
    chapters_list: list[dict[str, object]] = []
    for row in chapter_rows:
        ch_no, title, tier, page_start = str(row[0]), str(row[1]), str(row[2]), row[3]
        if tier not in _VALID_TIERS:
            raise HandbookParseError(f"Invalid chapter tier '{tier}' for chapter '{ch_no}'")
        resolved_start = int(page_start) if page_start is not None else _find_chapter_heading_page(ch_no, title, raw_pages)
        if resolved_start is None:
            raise HandbookParseError(f"Could not determine start page for chapter '{ch_no}'")
        chapters_map[ch_no] = (title, tier)
        chapters_list.append({"no": ch_no, "title": title, "tier": tier, "pdf_start": resolved_start})

    chapters_list.sort(key=lambda item: int(item["pdf_start"]))
    chapter_starts = [int(item["pdf_start"]) for item in chapters_list]

    sections_map: dict[str, tuple[str, str, str]] = {}
    for row in section_rows:
        pid, ch_no, title, tier = str(row[0]), str(row[1]), str(row[2]), str(row[3])
        if tier not in _VALID_TIERS:
            raise HandbookParseError(f"Invalid section tier '{tier}' for policy '{pid}'")
        sections_map[pid] = (ch_no, title, tier)

    chunks: list[HandbookChunk] = []
    seen_ids: set[str] = set()
    tier_counts: Counter[str] = Counter()
    detected_policies: set[str] = set()
    invalid_metadata_count = 0

    for page_number, (raw_text, cleaned_text) in enumerate(zip(raw_pages, cleaned_pages), start=1):
        if not cleaned_text:
            continue
        chapter = chapters_list[max(0, bisect_right(chapter_starts, page_number) - 1)]
        printed_page = _extract_printed_page(raw_text)

        matches = [m for m in POLICY_ID_PATTERN.finditer(cleaned_text) if m.group().upper() in sections_map]
        boundaries = [0] + [m.start() for m in matches] + [len(cleaned_text)]
        spans: list[tuple[int, int, str | None]] = []
        if len(boundaries) == 2:
            spans.append((0, len(cleaned_text), None))
        else:
            if boundaries[0] < boundaries[1]:
                spans.append((boundaries[0], boundaries[1], None))
            for idx, match in enumerate(matches):
                spans.append((match.start(), boundaries[idx + 2], match.group().upper()))

        for start, end, policy_id in spans:
            segment = cleaned_text[start:end].strip()
            if not segment:
                continue
            if policy_id is not None:
                detected_policies.add(policy_id)
                sec_ch_no, sec_title, sec_tier = sections_map[policy_id]
                ch_no = sec_ch_no
                ch_title, ch_tier = chapters_map[ch_no]
                tier = sec_tier if _TIER_RANK[sec_tier] >= _TIER_RANK[ch_tier] else ch_tier
            else:
                ch_no = str(chapter["no"])
                ch_title, ch_tier = chapters_map[ch_no]
                sec_title = "Chapter overview" if page_number >= chapter_starts[0] else "Document front matter"
                tier = ch_tier

            for chunk_idx, piece in enumerate(_split_segment(segment)):
                digest = hashlib.sha256(
                    f"{doc_meta['document_id']}:{page_number}:{policy_id or 'unmatched'}:{chunk_idx}:{piece}".encode("utf-8")
                ).hexdigest()
                if digest in seen_ids:
                    # Include span start offset if identical boilerplate text recurs on same page.
                    digest = hashlib.sha256(
                        f"{doc_meta['document_id']}:{page_number}:{start}:{policy_id or 'unmatched'}:{chunk_idx}:{piece}".encode("utf-8")
                    ).hexdigest()
                seen_ids.add(digest)

                metadata: dict[str, object] = {
                    "chunk_id": digest,
                    "document_id": doc_meta["document_id"],
                    "document_title": doc_meta["document_title"],
                    "document_version": doc_meta["document_version"],
                    "effective_date": doc_meta["effective_date"],
                    "chapter_number": ch_no,
                    "chapter_title": ch_title,
                    "policy_id": policy_id or "unmatched",
                    "section_title": sec_title,
                    "page_number": page_number,
                    "pdf_page_index": page_number - 1,
                    "access_tier": tier,
                    "source_file": doc_meta["source_file"],
                }
                if printed_page is not None:
                    metadata["printed_page_number"] = printed_page
                try:
                    validate_chunk_metadata(metadata, chapters_map, sections_map)
                except HandbookParseError:
                    invalid_metadata_count += 1
                    raise
                tier_counts[tier] += 1
                chunks.append(HandbookChunk(chunk_id=digest, text=piece, metadata=metadata))

    if not chunks:
        raise HandbookParseError("Handbook parser produced zero valid chunks")

    return ParsedHandbookResult(
        chunks=tuple(chunks),
        pages_processed=len(raw_pages),
        pages_with_text=len(raw_pages) - len(empty_pages),
        empty_pages=empty_pages,
        chunks_by_tier=dict(sorted(tier_counts.items())),
        policy_ids_detected=tuple(sorted(detected_policies)),
        invalid_metadata_count=invalid_metadata_count,
    )
