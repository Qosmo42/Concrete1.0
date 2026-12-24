"""Section-aware chunking.

Two passes:
  1. `segment_sections`: walk the PDF lines and cut the text wherever an NCERT section heading
     ("6.1 ...", "6.2.1 ...") appears. Each piece knows its section id, title and pages.
  2. `chunk_sections`: split each section into ~450-600 token chunks on sentence boundaries,
     preferring paragraph ends, with a small sentence-level overlap between neighbours.

Why sections first? A chunk never mixes two topics (e.g. the end of 'Nutrition' and the start
of 'Respiration'), so citations are exact and the quiz can tag every question with a section
that we later use for weak-topic diagnosis.
"""

from __future__ import annotations

import logging
import re
from collections import Counter
from dataclasses import dataclass, field

from app.catalog import ChapterInfo
from app.pdf_parser import BULLET, PdfLine
from app.schemas import Chunk
from app.text_utils import estimate_tokens, split_sentences

log = logging.getLogger(__name__)

# "6.2.1 Autotrophic Nutrition" / "6.1 WHAT ARE LIFE PROCESSES?" / "6.2. Nutrition"
_HEADING_RE = re.compile(r"^(?P<id>\d{1,2}(?:\.\d{1,2}){1,2})\.?\s+(?P<title>\S.*)$")
# Heading number alone on its line, title on the next line.
_BARE_ID_RE = re.compile(r"^(?P<id>\d{1,2}(?:\.\d{1,2}){1,2})\.?$")

# Unnumbered headings at the end of NCERT chapters. Keys are lowercased with spaces removed so
# letter-spaced headings like "E X E R C I S E S" also match.
_UNNUMBERED_HEADINGS = {
    "whatyouhavelearnt": ("summary", "What You Have Learnt"),
    "exercises": ("exercises", "Exercises"),
}
# Label of the in-text "QUESTIONS" boxes. The questions inside (smaller font) are skipped by
# default for the same reason as Exercises: questions without answers are retrieval noise.
_QUESTION_BOX_LABEL = "questions"
_SMALL_WORDS = {"a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "do", "we"}

MAX_TITLE_CHARS = 90
MAX_TITLE_WORDS = 14


# --------------------------------------------------------------------------------------------
# Data classes
# --------------------------------------------------------------------------------------------
@dataclass
class Paragraph:
    text: str
    page: int


@dataclass
class Section:
    section_id: str
    section_title: str
    paragraphs: list[Paragraph] = field(default_factory=list)

    @property
    def parent_section_id(self) -> str:
        parts = self.section_id.split(".")
        return ".".join(parts[:2]) if len(parts) >= 2 and parts[0].isdigit() else self.section_id

    @property
    def token_count(self) -> int:
        return sum(estimate_tokens(p.text) for p in self.paragraphs)


@dataclass
class _Unit:
    """A sentence plus where it came from; the atom we pack into chunks."""

    text: str
    page: int
    ends_paragraph: bool
    tokens: int


# --------------------------------------------------------------------------------------------
# Heading detection
# --------------------------------------------------------------------------------------------
def _id_tuple(section_id: str) -> tuple[int, ...]:
    return tuple(int(p) for p in section_id.split("."))


def _plausible_next_ids(last: tuple[int, ...]) -> set[tuple[int, ...]]:
    """Section ids that can legitimately follow `last`.

    After 6.2.1 we accept 6.2.2 or 6.3 (NCERT never goes deeper than 3 levels), with a +2
    tolerance in case the parser missed one heading. This stops numbers at the start of a body
    line (e.g. "6.5 mL of ...") from being mistaken for headings.
    """
    candidates: set[tuple[int, ...]] = set()
    if len(last) < 3:
        candidates.update({last + (1,), last + (2,)})  # first child
    for level in range(1, len(last)):
        for step in (1, 2):
            sibling = last[:level] + (last[level] + step,)
            candidates.add(sibling)
            if len(sibling) < 3:
                candidates.add(sibling + (1,))  # e.g. 6.1 -> 6.2.1 if 6.2 heading was missed
    return candidates


def _looks_like_title(title: str) -> bool:
    title = title.strip()
    if not title or len(title) > MAX_TITLE_CHARS or len(title.split()) > MAX_TITLE_WORDS:
        return False
    if not (title[0].isupper() or title[0] in "(\"'"):
        return False
    if title.endswith((",", ";")):
        return False
    if title.endswith(".") and len(title.split()) > 6:  # reads like a sentence, not a heading
        return False
    return True


def _nice_title(title: str) -> str:
    """'WHAT ARE LIFE PROCESSES?' -> 'What are Life Processes?' style title case."""
    title = title.strip()
    if not title.isupper():
        return title
    words = title.lower().split()
    return " ".join(w if (i > 0 and w in _SMALL_WORDS) else w[:1].upper() + w[1:] for i, w in enumerate(words))


def _squash(text: str) -> str:
    return re.sub(r"\s+", "", text).lower()


def detect_chapter_prefix(lines: list[PdfLine], hint: int) -> int:
    """Which chapter number do the section headings in this PDF use?

    NCERT renumbered chapters in the rationalised syllabus (e.g. 'Life Processes' moved from
    Chapter 6 to Chapter 5), so we trust what the PDF says over the catalog hint.
    """
    counts: Counter[int] = Counter()
    for line in lines:
        match = _HEADING_RE.match(line.text)
        if match and _looks_like_title(match.group("title")):
            counts[_id_tuple(match.group("id"))[0]] += 1
    if not counts:
        return hint
    if counts.get(hint, 0) >= 2:
        return hint
    detected = counts.most_common(1)[0][0]
    if detected != hint:
        log.warning(
            "Catalog says chapter %d but the PDF's headings use %d.x - using %d. "
            "Update chapter_no in data/catalog.json to silence this.", hint, detected, detected,
        )
    return detected


# --------------------------------------------------------------------------------------------
# Pass 1: lines -> sections
# --------------------------------------------------------------------------------------------
def _join_lines(lines: list[PdfLine]) -> str:
    """Join wrapped lines, repairing words hyphenated across a line break ('photo-\\nsynthesis')."""
    text = ""
    for line in lines:
        piece = line.text.strip()
        if not text:
            text = piece
        elif text.endswith("-") and piece[:1].islower():
            text = text[:-1] + piece
        else:
            text = f"{text} {piece}"
    return text


def segment_sections(
    lines: list[PdfLine],
    chapter_prefix: int,
    body_font_size: float = 0.0,
    keep_question_boxes: bool = False,
) -> list[Section]:
    """Split lines into sections.

    body_font_size: size of normal paragraph text. Lines right after a QUESTIONS label that are
    smaller than this belong to the question box and are skipped (unless keep_question_boxes).
    """
    sections: list[Section] = [Section(f"{chapter_prefix}.0", "Introduction")]
    last_id: tuple[int, ...] = (chapter_prefix, 0)
    in_numbered_part = True  # becomes False once we reach "What you have learnt"/"Exercises"
    in_question_box = False
    para_lines: list[PdfLine] = []

    def flush() -> None:
        if para_lines:
            sections[-1].paragraphs.append(Paragraph(text=_join_lines(para_lines), page=para_lines[0].printed_page))
            para_lines.clear()

    i = 0
    while i < len(lines):
        line = lines[i]
        squashed = _squash(line.text)

        # (a) Unnumbered end-of-chapter headings.
        if squashed in _UNNUMBERED_HEADINGS:
            flush()
            sid, title = _UNNUMBERED_HEADINGS[squashed]
            sections.append(Section(sid, title))
            in_numbered_part = False
            i += 1
            continue

        # (b) In-text QUESTIONS box: drop the label, and (by default) the small-font questions.
        if squashed == _QUESTION_BOX_LABEL:
            flush()
            in_question_box = not keep_question_boxes and body_font_size > 0
            i += 1
            continue
        if in_question_box:
            if line.font_size < body_font_size - 0.3:
                i += 1
                continue
            in_question_box = False  # back to normal-size text: the box has ended

        # (c) Numbered headings, either "6.2 Title" or "6.2" + "Title" on the next line.
        heading: tuple[str, str] | None = None
        consumed = 1
        match = _HEADING_RE.match(line.text)
        if match:
            heading = (match.group("id"), match.group("title"))
        else:
            bare = _BARE_ID_RE.match(line.text)
            if bare and i + 1 < len(lines):
                heading, consumed = (bare.group("id"), lines[i + 1].text), 2

        if heading and in_numbered_part:
            sid, title = heading
            id_tuple = _id_tuple(sid)
            if (
                id_tuple[0] == chapter_prefix
                and id_tuple in _plausible_next_ids(last_id)
                and _looks_like_title(title)
            ):
                flush()
                sections.append(Section(sid, _nice_title(title)))
                last_id = id_tuple
                i += consumed
                continue

        # (d) Bullets: each bullet point becomes its own paragraph.
        if line.text == BULLET:
            flush()
            i += 1
            continue
        if line.text.startswith(BULLET + " "):
            flush()
            line = PdfLine(**{**line.__dict__, "text": line.text[2:]})

        # (e) Ordinary body text. A new PDF text block = a new paragraph.
        if para_lines and line.block_no != para_lines[-1].block_no:
            flush()
        para_lines.append(line)
        i += 1

    flush()
    # Keep heading-only sections (e.g. "5.4 Transportation" directly followed by 5.4.1): they
    # produce no chunks, but their titles are needed to name parent sections in the diagnosis.
    return [s for s in sections if s.paragraphs or s.section_id != f"{chapter_prefix}.0"]


# --------------------------------------------------------------------------------------------
# Pass 2: sections -> chunks
# --------------------------------------------------------------------------------------------
def _split_long_sentence(sentence: str, max_tokens: int) -> list[str]:
    """Rare: a 'sentence' longer than a whole chunk (e.g. a run-on list). Split on words."""
    words, pieces, current = sentence.split(), [], []
    for word in words:
        if current and estimate_tokens(" ".join(current + [word])) > max_tokens:
            pieces.append(" ".join(current))
            current = []
        current.append(word)
    if current:
        pieces.append(" ".join(current))
    return pieces


def _section_units(section: Section, max_tokens: int) -> list[_Unit]:
    units: list[_Unit] = []
    for paragraph in section.paragraphs:
        sentences: list[str] = []
        for sentence in split_sentences(paragraph.text):
            sentences.extend(_split_long_sentence(sentence, max_tokens) if estimate_tokens(sentence) > max_tokens else [sentence])
        for j, sentence in enumerate(sentences):
            units.append(_Unit(sentence, paragraph.page, j == len(sentences) - 1, estimate_tokens(sentence)))
    return units


def _overlap_tail(units: list[_Unit], overlap_tokens: int) -> list[_Unit]:
    """Last few whole sentences of a chunk (<= overlap_tokens) to repeat at the next chunk's start."""
    tail: list[_Unit] = []
    total = 0
    for unit in reversed(units):
        if total + unit.tokens > overlap_tokens:
            break
        tail.insert(0, unit)
        total += unit.tokens
    return tail


def _pack_units(units: list[_Unit], target: int, max_tokens: int, overlap: int) -> list[list[_Unit]]:
    """Greedy packing: close a chunk at a paragraph end once >= target, never exceed max."""
    groups: list[list[_Unit]] = []
    current: list[_Unit] = []
    fresh = 0  # units in `current` that are NOT overlap carried from the previous chunk

    def size(units_: list[_Unit]) -> int:
        """Tokens of the chunk text exactly as it will be stored (sentences joined by spaces)."""
        return estimate_tokens(" ".join(u.text for u in units_)) if units_ else 0

    def close() -> None:
        nonlocal current, fresh
        groups.append(current)
        current = _overlap_tail(current, overlap)
        fresh = 0

    for unit in units:
        if fresh and size(current + [unit]) > max_tokens:
            close()
        while current and size(current + [unit]) > max_tokens:  # overlap + huge unit: drop overlap
            current.pop(0)
        current.append(unit)
        fresh += 1
        if size(current) >= target and unit.ends_paragraph:
            close()

    if fresh:  # don't emit a chunk that is only overlap
        groups.append(current)
    return groups


def chunk_sections(
    sections: list[Section],
    chapter: ChapterInfo,
    chapter_no: int,
    target_tokens: int,
    max_tokens: int,
    overlap_tokens: int,
    include_exercises: bool = False,
) -> list[Chunk]:
    if not 0 <= overlap_tokens < target_tokens <= max_tokens:
        raise ValueError("Need 0 <= overlap < target <= max for chunk sizes")

    chunks: list[Chunk] = []
    for section in sections:
        if section.section_id == "exercises" and not include_exercises:
            # End-of-chapter exercises are questions without answers: they add noise to
            # retrieval and would leak into generated MCQs. Skipped by default.
            continue
        groups = _pack_units(_section_units(section, max_tokens), target_tokens, max_tokens, overlap_tokens)
        for n, group in enumerate(groups):
            text = " ".join(u.text for u in group)
            chunks.append(
                Chunk(
                    chunk_id=f"{chapter.chapter_key}::{section.section_id}::{n}",
                    chapter_key=chapter.chapter_key,
                    board=chapter.board,
                    class_level=chapter.class_level,
                    subject=chapter.subject,
                    chapter_no=chapter_no,
                    chapter_title=chapter.chapter_title,
                    section_id=section.section_id,
                    section_title=section.section_title,
                    parent_section_id=section.parent_section_id,
                    page_start=min(u.page for u in group),
                    page_end=max(u.page for u in group),
                    text=text,
                    token_count=estimate_tokens(text),
                )
            )
    return chunks
