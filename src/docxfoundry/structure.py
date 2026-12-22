"""Atomic structural edits against a single manuscript revision."""

from copy import deepcopy
from pathlib import Path
from typing import Literal

from docx.text.paragraph import Paragraph
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from .artifacts import RevisionConflict, output
from .document import revision
from .manuscript import Index
from .wordml import load_doc, xml


class ParagraphSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str
    style: str | None = None
    page_break_before: bool = False


class Change(BaseModel):
    model_config = ConfigDict(extra="forbid")
    target: str
    action: Literal[
        "replace",
        "delete",
        "insert_before",
        "insert_after",
        "move_after",
        "style",
        "split",
        "merge_next",
    ]
    value: str = ""
    paragraphs: list[ParagraphSpec] = Field(default_factory=list)


CHANGES = TypeAdapter(list[Change])


def _markdown(data, changes):
    bom = b"\xef\xbb\xbf" if data.startswith(b"\xef\xbb\xbf") else b""
    source = data.decode("utf-8-sig")
    newline = "\r\n" if "\r\n" in source else "\n"
    sep = newline * 2
    edits = []
    for op, row, other in changes:
        start, end = row["start"], row["end"]
        if op.paragraphs:
            raise ValueError("Use Markdown source in value for a Markdown document")
        value = op.value.replace("\r\n", "\n").replace("\n", newline)
        match op.action:
            case "replace":
                edits.append((start, end, value))
            case "insert_before":
                edits.append((start, start, value + sep))
            case "insert_after":
                edits.append((end, end, sep + value))
            case "delete":
                edits.append((start, end, ""))
            case "move_after":
                edits.extend([(start, end, ""), (other["end"], other["end"], sep + row["text"])])
            case _:
                raise ValueError("For Markdown, replace a block to change its internal structure")
    parts = []
    cursor = 0
    for a, b, text in sorted(edits, key=lambda e: e[0]):
        parts.extend((source[cursor:a], text))
        cursor = b
    parts.append(source[cursor:])
    return bom + "".join(parts).encode()


def _word(doc, changes):
    nodes = doc.element.body.xpath(".//w:p[not(ancestor::w:p)]")

    def plain(p):
        if p._p.xpath("./*[not(self::w:r or self::w:pPr)]|./w:r/*[not(self::w:rPr or self::w:t)]"):
            raise ValueError("Selection contains a non-text object")

    for op, row, other in changes:
        node = nodes[row["paragraph"]]
        p = Paragraph(node, doc)
        if row["protected"] or (other and other["protected"]):
            raise ValueError("Protected Word block")
        if row["table"] and op.action not in {"replace", "style"}:
            raise ValueError("Use replace or style inside cells")
        if op.action == "style":
            p.style = op.value
        elif op.action in {"insert_after", "insert_before"}:
            anchor = node
            for spec in op.paragraphs or [ParagraphSpec(text=op.value)]:
                new = xml("p")
                (anchor.addnext if op.action == "insert_after" else anchor.addprevious)(new)
                inserted = Paragraph(new, doc)
                if spec.style:
                    inserted.style = spec.style
                if spec.page_break_before:
                    inserted.paragraph_format.page_break_before = True
                inserted.add_run(spec.text)
                if op.action == "insert_after":
                    anchor = new
        elif op.action == "move_after":
            target = nodes[other["paragraph"]]
            if target.getparent() is not node.getparent():
                raise ValueError("Cannot move between containers")
            target.addnext(node)
        elif op.action == "delete":
            plain(p)
            node.getparent().remove(node)
        elif op.action == "merge_next":
            tail = nodes[other["paragraph"]]
            if node.getnext() is not tail:
                raise ValueError("Merge needs adjacent paragraphs")
            plain(p)
            plain(Paragraph(tail, doc))
            if op.value:
                p.add_run(op.value)
            node.extend(tail.xpath("./w:r"))
            tail.getparent().remove(tail)
        else:
            plain(p)
            runs = p.runs
            if op.action == "replace":
                if len(runs) > 1:
                    raise ValueError("Use patch for text spanning several styled runs")
                (runs[0] if runs else p.add_run()).text = op.value
                continue
            pos = int(op.value)
            if not 0 < pos < len(row["text"]):
                raise ValueError("Split offset must be inside the paragraph")
            new = xml("p")
            if node.pPr is not None:
                new.append(deepcopy(node.pPr))
            node.addnext(new)
            for run in runs:
                value = run.text
                if pos <= 0:
                    new.append(run._r)
                elif pos < len(value):
                    new.append(deepcopy(run._r))
                    Paragraph(new, doc).runs[0].text = value[pos:]
                    run.text = value[:pos]
                pos -= len(value)


def restructure(
    path: Path, dest: Path, operations: list[Change], expected: str, *, preview: bool = True
):
    if not operations or not expected or revision(path) != expected:
        raise RevisionConflict("Read the source and submit changes with its current revision")
    suffix = path.suffix.lower()
    doc = None if suffix == ".md" else load_doc(path)
    index = Index.build(path, doc)
    by_id = {row["id"]: row for row in index.rows}
    changes = []
    used = set()
    for op in operations:
        if op.paragraphs and (op.value or op.action not in {"insert_before", "insert_after"}):
            raise ValueError("Use paragraphs only for an insertion in place of value")
        row = by_id[op.target]
        other = None
        if op.action == "move_after":
            other = by_id[op.value]
        if op.action == "merge_next":
            i = row["paragraph"] + 1
            if i == len(index.rows):
                raise ValueError("No next paragraph")
            other = index.rows[i]
        for target in (row, other):
            if target is None:
                continue
            if target["id"] in used:
                raise ValueError("Overlapping operations")
            used.add(target["id"])
        changes.append((op, row, other))
    result = dict(
        preview=preview,
        source_revision=expected,
        items=[
            op.model_dump() | dict(paragraph=row["paragraph"], original=row["text"])
            for op, row, _ in changes
        ],
    )
    if doc is not None:
        _word(doc, changes)
    else:
        data = _markdown(path.read_bytes(), changes)
    if revision(path) != expected:
        raise RevisionConflict("Source changed during editing")
    if not preview:
        with output(dest, suffix) as tmp:
            if doc is not None:
                doc.save(str(tmp))
            else:
                tmp.write_bytes(data)
            if revision(path) != expected:
                raise RevisionConflict("Source changed before publication")
        result.update(document=str(dest), revision=revision(dest))
    return result
