"""Revision-scoped paragraph addresses and Word-native review operations."""

from bisect import bisect_right
from collections import defaultdict
from copy import deepcopy
from itertools import count
from pathlib import Path
from typing import Literal

from docx.oxml.ns import qn
from docx.text.run import Run
from pydantic import BaseModel, ConfigDict, Field

from .artifacts import RevisionConflict, output
from .document import Block, blocks, revision
from .manuscript import read_blocks
from .wordml import load_doc, xml


class Edit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    paragraph: int = Field(ge=0)
    old: str = Field(min_length=1)
    new: str
    action: Literal["replace", "comment"] = "replace"
    offset: int | None = Field(default=None, ge=0)


def _slice(node, text: str, *, deleted=False):
    result = deepcopy(node)
    for child in list(result):
        if child.tag != qn("w:rPr"):
            result.remove(child)
    t = xml("delText" if deleted else "t")
    t.set(qn("xml:space"), "preserve")
    t.text = text
    result.append(t)
    return result


def _span(block: Block, op: Edit, text: str):
    pos = op.offset if op.offset is not None else text.find(op.old)
    if pos < 0 or not text.startswith(op.old, pos):
        raise ValueError(f"Paragraph {block.index}: text does not match at requested offset")
    if op.offset is None and text.find(op.old, pos + 1) != -1:
        raise ValueError(f"Paragraph {block.index}: ambiguous match, specify offset")
    return pos, pos + len(op.old), op


def _apply_block(doc, block: Block, edits: list[Edit], author: str | None, ids):
    p = block.paragraph
    if block.protected:
        raise ValueError(f"Paragraph {block.index}: review protected objects manually")
    text = block.text
    spans = sorted((_span(block, e, text) for e in edits), key=lambda v: v[0])
    if any(b[0] < a[1] for a, b in zip(spans, spans[1:], strict=False)):
        raise ValueError("Overlapping changes in the same paragraph")
    # Right-to-left replacement keeps all positions relative to the reviewed text.
    runs = p.runs
    ends = []
    length = 0
    for run in runs:
        length += len(run.text)
        ends.append(length)
    if length != len(text):
        raise ValueError("Text is not directly editable")

    for start, end, op in reversed(spans):
        if any(c in op.old + op.new for c in "\t\r\n") or (
            op.action == "comment" and not op.new.strip()
        ):
            raise ValueError("Use a single line and nonempty comments")
        i, j = bisect_right(ends, start), bisect_right(ends, end - 1)
        nodes = [r._r for r in runs[i : j + 1]]
        if any(c.tag not in (qn("w:rPr"), qn("w:t")) for node in nodes for c in node) or any(
            a.getnext() is not b for a, b in zip(nodes, nodes[1:], strict=False)
        ):
            raise ValueError("Selection crosses a bookmark, field or non-text object")
        first = nodes[0]
        base = ends[i - 1] if i else 0
        prefix = runs[i].text[: start - base]
        suffix = runs[j].text[end - (ends[j - 1] if j else 0) :]
        selected = []
        for k, node in enumerate(nodes, i):
            left = ends[k - 1] if k else 0
            chunk = text[max(left, start) : min(ends[k], end)]
            if chunk:
                selected.append(_slice(node, chunk, deleted=bool(author and op.action == "replace")))
        if prefix:
            lead = _slice(first, prefix)
            first.addprevious(lead)
            runs[i] = Run(lead, p)
        if op.action == "comment":
            if not author:
                raise ValueError("Comments need an author")
            for node in selected:
                first.addprevious(node)
            doc.add_comment([Run(n, p) for n in selected], text=op.new, author=author, initials="")
        elif author:
            for kind, parts in [("del", selected), ("ins", [_slice(first, op.new)] if op.new else [])]:
                if parts:
                    change = xml(kind, id=next(ids), author=author)
                    change.extend(parts)
                    first.addprevious(change)
        elif op.new:
            first.addprevious(_slice(first, op.new))
        if suffix:
            first.addprevious(_slice(nodes[-1], suffix))
        for node in nodes:
            p._p.remove(node)
    return [
        dict(
            paragraph=block.index,
            table=block.table,
            start=start,
            end=end,
            action=op.action,
            old=op.old,
            new=op.new,
        )
        for start, end, op in spans
    ]


def patch(
    path: Path, dest: Path, edits: list[Edit], expected: str, author: str | None = None, *, preview=False
) -> dict:
    """Apply one revision-bound batch to a new file, or prepare it entirely in memory."""
    if not edits or not expected or revision(path) != expected:
        raise RevisionConflict("Missing edits or stale revision. Read the source again.")
    if author is not None and not author.strip():
        raise ValueError("Provide a nonempty author")
    grouped = defaultdict(list)
    for op in edits:
        grouped[op.paragraph].append(op)
    doc = load_doc(path)
    used = doc._element.xpath(".//@w:id") if author else []
    ids = count(1 + max((int(x) for x in used if x.isdecimal()), default=0))
    items = []
    for b in blocks(doc):
        if batch := grouped.pop(b.index, None):
            items.extend(_apply_block(doc, b, batch, author, ids))
            if not grouped:
                break
    if grouped:
        raise ValueError(f"Unknown paragraphs: {sorted(grouped)}")
    result = dict(
        changes=len(edits),
        items=items,
        comments=sum(e.action == "comment" for e in edits),
        author=author,
        preview=preview,
        source_revision=expected,
    )
    if not preview:
        with output(dest, ".docx") as tmp:
            doc.save(str(tmp))
            if revision(path) != expected:
                raise RevisionConflict("Source changed before publication")
        result.update(document=str(dest), revision=revision(dest))
    return result


def edit(
    path: Path, dest: Path, old: str, new: str, author: str | None = None, expected: str | None = None
):
    matches = read_blocks(path, old, limit=2)
    if len(matches["blocks"]) != 1:
        raise ValueError("Use read and patch to target one paragraph")
    op = Edit(paragraph=matches["blocks"][0]["paragraph"], old=old, new=new)
    return patch(path, dest, [op], expected or matches["revision"], author)
