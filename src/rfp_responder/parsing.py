"""Turn an RFP (Markdown, PDF or DOCX) into sections and requirements.

Parsing is deliberately rule-based: requirement IDs, MUST/SHOULD keywords and
headings are reliable signals in real tenders, and a deterministic parser keeps
the compliance matrix stable between runs. The LLM is used later, for planning
and drafting, where judgement matters.
"""

from __future__ import annotations

import re
from pathlib import Path

from .models import Priority, Requirement, RfpDocument, RfpSection

_HEADING_RE = re.compile(r"^(#{1,6})\s+(.*\S)\s*$")
_NUMBERED_HEADING_RE = re.compile(r"^(\d+(?:\.\d+)*)\.?\s+([A-Z][^.:;]{2,80})$")
_ITEM_RE = re.compile(r"^\s*(?:[-*+•]|\(?\d+[.)]|\(?[a-z][.)])\s+(.*)$")
_REQ_ID_RE = re.compile(r"^\s*(?:\*\*)?\s*([A-Z]{2,}(?:-[A-Z0-9]+)*-\d+[A-Z]?)\b")
_TAG_RE = re.compile(
    r"\((MUST|SHOULD|SHALL|MANDATORY|DESIRABLE|M|S)\)|\[(MUST|SHOULD|M|S)\]", re.IGNORECASE
)
_MUST_RE = re.compile(r"\b(must|shall|is required to|are required to|mandatory)\b", re.I)
_SHOULD_RE = re.compile(r"\b(should|desirable|preferred|may|describe|please provide)\b", re.I)
_SECTION_NUMBER_RE = re.compile(r"^(\d+(?:\.\d+)*)\.?\s+(.*)$")


class ParseError(ValueError):
    pass


def load_text(path: str | Path) -> str:
    """Return the RFP as Markdown-ish text, whatever the input format."""
    path = Path(path)
    suffix = path.suffix.lower()
    if suffix in {".md", ".markdown", ".txt"}:
        return path.read_text(encoding="utf-8")
    if suffix == ".docx":
        return _docx_to_markdown(path)
    if suffix == ".pdf":
        return _pdf_to_markdown(path)
    raise ParseError(f"Unsupported RFP format: {suffix} (use .md, .pdf or .docx)")


def _docx_to_markdown(path: Path) -> str:
    import docx  # python-docx

    lines: list[str] = []
    for para in docx.Document(str(path)).paragraphs:
        text = para.text.strip()
        if not text:
            continue
        style = (para.style.name or "").lower() if para.style is not None else ""
        if style == "title":
            lines.append(f"# {text}")
        elif style.startswith("heading"):
            level = "".join(ch for ch in style if ch.isdigit()) or "2"
            lines.append(f"{'#' * (int(level) + 1)} {text}")
        elif "list" in style:
            lines.append(f"- {text}")
        else:
            lines.append(text)
        lines.append("")
    return "\n".join(lines)


def _pdf_to_markdown(path: Path) -> str:
    from pypdf import PdfReader

    raw_lines: list[str] = []
    for page in PdfReader(str(path)).pages:
        raw_lines.extend((page.extract_text() or "").splitlines())

    out: list[str] = []
    title_done = False
    for raw in raw_lines:
        line = raw.strip()
        if not line:
            out.append("")
            continue
        if not title_done:
            out.append(f"# {line}")
            title_done = True
            continue
        if _NUMBERED_HEADING_RE.match(line) and not _REQ_ID_RE.match(line):
            out.append(f"## {line}")
        elif _REQ_ID_RE.match(line) or _ITEM_RE.match(line):
            out.append(f"- {line}")
        elif out and out[-1].startswith("- "):
            out[-1] += " " + line  # wrapped requirement line
        else:
            out.append(line)
    return "\n".join(out)


def _clean(text: str) -> str:
    text = re.sub(r"\*\*|__|`", "", text)
    return " ".join(text.split())


def _priority(text: str) -> Priority | None:
    tag = _TAG_RE.search(text)
    if tag:
        value = (tag.group(1) or tag.group(2)).upper()
        return Priority.MUST if value in {"MUST", "SHALL", "MANDATORY", "M"} else Priority.SHOULD
    if _MUST_RE.search(text):
        return Priority.MUST
    if _SHOULD_RE.search(text):
        return Priority.SHOULD
    return None


def _strip_id_and_tag(text: str, req_id: str | None) -> str:
    if req_id:
        text = text.replace(req_id, "", 1)
    text = _TAG_RE.sub("", text)
    return _clean(text).lstrip(":-– ").strip()


def parse_text(text: str, source_path: str = "<memory>") -> RfpDocument:
    title: str | None = None
    sections: list[RfpSection] = []
    current: RfpSection | None = None
    body: list[str] = []
    candidates: list[tuple[RfpSection, str]] = []

    def close_section() -> None:
        if current is not None:
            current.body = "\n".join(body).strip()

    paragraph: list[str] = []

    def flush_paragraph() -> None:
        if paragraph and current is not None:
            candidates.append((current, " ".join(paragraph)))
        paragraph.clear()

    for line in text.splitlines():
        heading = _HEADING_RE.match(line)
        if heading:
            flush_paragraph()
            level, heading_text = len(heading.group(1)), _clean(heading.group(2))
            if title is None and level == 1:
                title = heading_text
                continue
            close_section()
            body = []
            number_match = _SECTION_NUMBER_RE.match(heading_text)
            number = number_match.group(1) if number_match else None
            name = number_match.group(2) if number_match else heading_text
            current = RfpSection(id=f"S{number or len(sections) + 1}", number=number, title=name)
            sections.append(current)
            continue
        if current is None:
            continue
        body.append(line)
        item = _ITEM_RE.match(line)
        if item:
            flush_paragraph()
            candidates.append((current, item.group(1)))
        elif not line.strip():
            flush_paragraph()
        else:
            paragraph.append(line.strip())
    flush_paragraph()
    close_section()

    if title is None:
        raise ParseError("RFP has no title (expected a top-level '# ' heading)")
    if not sections:
        raise ParseError("RFP has no sections (expected '## ' headings)")

    seen: set[str] = set()
    counters: dict[str, int] = {}
    for section, raw in candidates:
        id_match = _REQ_ID_RE.match(_clean(raw))
        req_id = id_match.group(1) if id_match else None
        # Only explicit IDs, tagged items or modal-verb items are requirements.
        priority = _priority(raw)
        if priority is None:
            continue
        if req_id is None:
            counters[section.id] = counters.get(section.id, 0) + 1
            req_id = f"{section.id}-R{counters[section.id]}"
        if req_id in seen:
            raise ParseError(f"Duplicate requirement ID {req_id}")
        seen.add(req_id)
        section.requirements.append(
            Requirement(
                id=req_id,
                section_id=section.id,
                text=_strip_id_and_tag(raw, id_match.group(1) if id_match else None),
                priority=priority,
            )
        )

    # Introductory prose ("Responses must address every requirement") is not a
    # requirement. When the RFP numbers its requirements, keep only those.
    def is_auto(req: Requirement) -> bool:
        return req.id.startswith(f"{req.section_id}-R")

    if any(not is_auto(r) for s in sections for r in s.requirements):
        for section in sections:
            section.requirements = [r for r in section.requirements if not is_auto(r)]

    return RfpDocument(title=title, source_path=source_path, sections=sections)


def parse_rfp(path: str | Path) -> RfpDocument:
    return parse_text(load_text(path), source_path=str(path))
