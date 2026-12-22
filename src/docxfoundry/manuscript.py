"""Revision-bound document indexing shared by CLI, studio and MCP."""

from collections import Counter
from dataclasses import dataclass
from hashlib import blake2b
from pathlib import Path
from threading import Lock

from docx.oxml.ns import qn
from markdown_it import MarkdownIt

from .artifacts import RevisionConflict
from .document import blocks, revision
from .wordml import load_doc


def markdown_rows(source):
    lines = source.splitlines(keepends=True)
    offsets = [0]
    for line in lines:
        offsets.append(offsets[-1] + len(line))
    tokens = MarkdownIt("commonmark").enable(["table", "strikethrough"]).parse(source)
    for token in tokens:
        if token.level or not token.map or token.nesting < 0:
            continue
        start, stop = token.map
        raw = source[offsets[start] : offsets[stop]].rstrip("\r\n")
        kind = token.type.removesuffix("_open")
        depth = int(token.tag[1:]) if kind == "heading" else 0
        if kind == "paragraph" and raw.startswith("$$") and raw.endswith("$$"):
            kind = "equation"
        yield dict(
            kind=kind,
            level=depth,
            text=raw,
            line=start + 1,
            end_line=stop,
            start=offsets[start],
            end=offsets[start] + len(raw),
            table=kind == "table",
        )


def word_rows(doc):
    cells = {}
    for table_id, table in enumerate(doc.element.body.xpath(".//w:tbl"), 1):
        for r, tr in enumerate(table.xpath("./w:tr"), 1):
            for col, cell in enumerate(tr.xpath("./w:tc"), 1):
                cells[cell] = dict(table=table_id, row=r, column=col)
    styles = {s.style_id: s.name for s in doc.styles}
    for block in blocks(doc):
        p = block.paragraph._p
        style = styles.get(p.style or "Normal", p.style or "Normal")
        levels = p.xpath("./w:pPr/w:outlineLvl/@w:val")
        depth = int(levels[0]) + 1 if levels and int(levels[0]) < 9 else 0
        if not depth and style.startswith("Heading ") and style[8:].isdigit():
            depth = int(style[8:])
        kind = "heading" if depth else "cell" if block.table else "paragraph"
        if p.xpath(".//m:oMath"):
            kind = "equation"
        elif p.xpath(".//w:drawing | .//w:pict"):
            kind = "figure"
        elif p.xpath(".//w:fldChar | .//w:fldSimple"):
            kind = "field"
        row = dict(
            text=block.text,
            style=style,
            kind=kind,
            level=depth,
            table=block.table,
            protected=block.protected
            or bool(p.xpath(".//w:drawing|.//w:pict|.//w:sectPr|.//w:bookmarkStart|.//w:bookmarkEnd")),
        )
        if block.table:
            row["cell"] = cells.get(next(p.iterancestors(qn("w:tc"))))
        pid = p.get("{http://schemas.microsoft.com/office/word/2010/wordml}paraId")
        if pid:
            row["word_id"] = pid
        yield row


@dataclass(slots=True)
class Index:
    revision: str
    rows: list[dict]
    sections: dict[str, tuple[int, int]]

    @classmethod
    def build(cls, path: Path, doc=None):
        version = revision(path)
        if path.suffix.lower() == ".md":
            rows = list(markdown_rows(path.read_bytes().decode("utf-8-sig")))
        else:
            rows = list(word_rows(doc if doc is not None else load_doc(path)))
        stack = []
        counts = Counter()
        sections = {}
        for i, row in enumerate(rows):
            key = (
                row.get("word_id")
                or blake2b((row["kind"] + "\0" + row["text"]).encode(), digest_size=12).hexdigest()
            )
            counts[key] += 1
            row["id"] = f"{key}-{counts[key]}"
            row["paragraph"] = i
            level = row.pop("level")
            if level:
                while stack and stack[-1][0] >= level:
                    _, start = stack.pop()
                    sections[rows[start]["id"]] = (start, i)
                stack.append((level, i))
                row["level"] = level
            if stack:
                row["section"] = rows[stack[-1][1]]["id"]
        for _, start in stack:
            sections[rows[start]["id"]] = (start, len(rows))
        if revision(path) != version:
            raise RevisionConflict("Document changed while reading")
        return cls(version, rows, sections)

    def window(self, query="", cursor=0, limit=20, *, section=None, kind=None):
        if cursor < 0 or limit < 1:
            raise ValueError("Use a nonnegative cursor and positive limit")
        start, stop = self.sections[section] if section else (0, len(self.rows))
        result = []
        next_cursor = None
        for i in range(max(start, cursor), stop):
            row = self.rows[i]
            if (kind and row["kind"] != kind) or query not in row["text"]:
                continue
            if len(result) == limit:
                next_cursor = i
                break
            result.append(row)
        return dict(
            revision=self.revision, blocks=result, next_cursor=next_cursor, total_blocks=len(self.rows)
        )


class Session:
    """A single active manuscript per client. No global manuscript cache."""

    def __init__(self):
        self._lock = Lock()
        self._key = None
        self._index = None

    def read(self, path: Path, *, query="", cursor=None, limit=None, section=None, kind=None):
        if path.suffix.lower() == ".pdf":
            from .pdf_import import read_pdf

            if section or kind:
                raise ValueError("Section and kind filters require Markdown or Word")
            return read_pdf(path, 1 if cursor is None else cursor, 1 if limit is None else limit, query)
        if path.suffix.lower() not in (".docx", ".md"):
            raise ValueError("Use DOCX, Markdown or PDF")

        stat = path.stat()
        key = (
            path.resolve(),
            stat.st_dev,
            stat.st_ino,
            stat.st_size,
            stat.st_mtime_ns,
            stat.st_ctime_ns,
        )
        with self._lock:
            if self._index is None or key != self._key:
                self._index = Index.build(path)
                self._key = key
            index = self._index
        return index.window(
            query,
            0 if cursor is None else cursor,
            20 if limit is None else limit,
            section=section,
            kind=kind,
        )


def read_blocks(
    path: Path, query: str = "", cursor: int = 0, limit: int = 20, *, section=None, kind=None
):
    return Index.build(path).window(query, cursor, limit, section=section, kind=kind)


def _stationary(order: list[int]) -> set[int]:
    """Longest increasing subsequence of baseline positions in the new manuscript."""
    from bisect import bisect_left

    ends: list[int] = []
    previous = {}
    for position in order:
        i = bisect_left(ends, position)
        previous[position] = ends[i - 1] if i else None
        if i == len(ends):
            ends.append(position)
        else:
            ends[i] = position
    keep = set()
    if ends:
        tail = ends[-1]
        while tail is not None:
            keep.add(tail)
            tail = previous[tail]
    return keep


def changes(path: Path, baseline: Path, cursor: int = 0, limit: int = 20) -> dict:
    """A text and paragraph-style diff, including moves. Repeated blocks pair by occurrence."""
    if cursor < 0 or limit < 1:
        raise ValueError("Use a nonnegative cursor and positive limit")
    if path.suffix.lower() not in (".docx", ".md") or path.suffix.lower() != baseline.suffix.lower():
        raise ValueError("Select two Word documents or two Markdown files")
    before, after = Index.build(baseline), Index.build(path)
    old = {b["id"]: b for b in before.rows}
    order = [old[b["id"]]["paragraph"] for b in after.rows if b["id"] in old]
    keep = _stationary(order)
    counts = Counter()
    window = []
    total = 0

    def record(kind, prior, current):
        nonlocal total
        counts[kind] += 1
        if cursor <= total < cursor + limit:
            window.append(dict(change=kind, before=prior, after=current))
        total += 1

    for row in after.rows:
        previous = old.pop(row["id"], None)
        if not previous:
            record("inserted", None, row)
            continue
        moved = previous["paragraph"] not in keep
        edited = any(row.get(k) != previous.get(k) for k in ("text", "style", "kind", "level"))
        if edited or moved:
            record("moved_edited" if moved and edited else "moved" if moved else "edited", previous, row)
    for previous in old.values():
        record("removed", previous, None)
    return dict(
        revision=after.revision,
        baseline_revision=before.revision,
        changes=window,
        counts=dict(counts),
        total=total,
        next_cursor=cursor + limit if cursor + limit < total else None,
    )
