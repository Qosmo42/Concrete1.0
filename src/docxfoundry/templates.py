"""Fill named plain-text Word controls and publish personalized copies locally."""

import csv
import re
from dataclasses import dataclass
from io import StringIO
from pathlib import Path, PureWindowsPath
from tempfile import TemporaryDirectory

from docx import Document
from docx.oxml.ns import qn
from docx.oxml.xmlchemy import BaseOxmlElement
from pydantic import TypeAdapter

from .artifacts import RevisionConflict, output
from .document import revision
from .wordml import load_doc, xml

FillValues = TypeAdapter(dict[str, str])
MergeRecords = TypeAdapter(dict[str, dict[str, str]])

STORIES = {"document", "header", "footer"}
XML_CONTROL = re.compile(r"[\x00-\x08\x0a-\x1f\ud800-\udfff\ufffe\uffff]")
PORTABLE_NAME = re.compile(r"\w[\w -]*")


@dataclass(frozen=True, slots=True)
class Control:
    part: str
    tag: str
    properties: BaseOxmlElement
    runs: list

    @property
    def editable(self):
        return bool(self.runs)


def _controls(doc):
    for part in doc.part.package.parts:
        story = part.content_type.partition(".wordprocessingml.")[2].split(".")[0].split("+")[0]
        if story not in STORIES or not hasattr(part, "element"):
            continue
        for node in part.element.xpath(".//w:sdt[w:sdtPr/w:tag]"):
            properties = node.find(qn("w:sdtPr"))
            tag = properties.find(qn("w:tag")).get(qn("w:val"))
            if not tag:
                continue
            content = node.find(qn("w:sdtContent"))
            lock = properties.find(qn("w:lock"))
            runs = []
            if (
                content is not None
                and properties.find(qn("w:text")) is not None
                and properties.find(qn("w:dataBinding")) is None
                and (lock is None or lock.get(qn("w:val")) == "unlocked")
                and not list(node.iterancestors(qn("w:sdt")))
            ):
                # Limit editing to a single text story with plain runs and stable formatting.
                elements = list(content)
                if len(elements) == 1 and elements[0].tag == qn("w:p"):
                    elements = [child for child in elements[0] if child.tag != qn("w:pPr")]
                if elements and all(
                    run.tag == qn("w:r") and all(node.tag in (qn("w:rPr"), qn("w:t")) for node in run)
                    for run in elements
                ):
                    runs = elements
            yield Control(str(part.partname), tag, properties, runs)


def inventory(source: Path):
    version = revision(source)
    doc = load_doc(source)
    items = [dict(tag=c.tag, part=c.part, editable=c.editable) for c in _controls(doc)]
    if revision(source) != version:
        raise RevisionConflict("Template changed while reading")
    return dict(revision=version, controls=items)


def _bind(doc, values: dict[str, str], *, apply: bool):
    if not values:
        raise ValueError("Supply values by control tag")
    controls = list(_controls(doc))
    matches = {tag: [] for tag in values}
    for c in controls:
        if c.tag in matches:
            matches[c.tag].append(c)
    for tag, value in values.items():
        if not matches[tag]:
            raise ValueError(f"Unknown control tag: {tag}")
        if not all(c.editable for c in matches[tag]):
            raise ValueError(f"Control {tag} is locked, bound, nested or contains rich content")
        if XML_CONTROL.search(value) or "\t" in value:
            raise ValueError(f"Control {tag} requires one line of text")
    if not apply:
        return {tag: len(items) for tag, items in matches.items()}
    for tag, value in values.items():
        for control in matches[tag]:
            control.runs[0].text = value
            for run in control.runs[1:]:
                run.getparent().remove(run)
            for marker in control.properties.findall(qn("w:showingPlcHdr")):
                control.properties.remove(marker)
    return {tag: len(items) for tag, items in matches.items()}


def fill(source: Path, dest: Path, values: dict[str, str], expected: str, *, preview=True):
    if revision(source) != expected:
        raise RevisionConflict("Template changed. Inspect controls again.")
    doc = load_doc(source)
    counts = _bind(doc, values, apply=not preview)
    result = dict(preview=preview, source_revision=expected, controls=counts)
    if not preview:
        with output(dest, ".docx") as candidate:
            doc.save(candidate)
            if revision(source) != expected:
                raise RevisionConflict("Template changed during filling")
        result.update(document=str(dest), revision=revision(dest))
    return result


def read_records(text: str, extension: str) -> dict[str, dict[str, str]]:
    if extension != ".csv":
        return MergeRecords.validate_json(text)
    text = text.removeprefix("\ufeff")
    rows = csv.DictReader(StringIO(text), strict=True)
    try:
        fields = rows.fieldnames or []
    except csv.Error as exc:
        raise ValueError(f"Invalid CSV header: {exc}") from exc
    if (
        len(fields) < 2
        or "filename" not in fields
        or len(set(fields)) != len(fields)
        or any(not f for f in fields)
    ):
        raise ValueError("CSV needs unique headers, including filename and a column per tag")
    records = {}
    try:
        for row in rows:
            if None in row or None in row.values():
                raise ValueError(f"CSV line {rows.line_num}: expected {len(fields)} columns")
            name = row.pop("filename")
            if name in records:
                raise ValueError(f"CSV line {rows.line_num}: repeated filename")
            records[name] = row
    except csv.Error as exc:
        raise ValueError(f"CSV line {rows.line_num}: {exc}") from exc
    return records


def merge(
    source: Path, folder: Path, records: dict[str, dict[str, str]], expected: str, *, preview=True
):
    if not records:
        raise ValueError("Supply output names and record values")
    if any(
        not PORTABLE_NAME.fullmatch(name)
        or name.endswith(" ")
        or PureWindowsPath(name + ".docx").is_reserved()
        for name in records
    ):
        raise ValueError("Use simple portable file names without extensions")
    if len({name.casefold() for name in records}) != len(records):
        raise ValueError("Output names must be distinct, ignoring letter case")
    if revision(source) != expected:
        raise RevisionConflict("Template changed. Inspect controls again.")
    if not preview and folder.exists():
        raise FileExistsError(folder)
    results: dict[str, dict[str, int]] = {}
    result = dict(preview=preview, source_revision=expected, records=results)
    # A release directory becomes visible only after every record is ready.
    if preview:
        doc = load_doc(source)
        for name, record in records.items():
            results[name] = _bind(doc, record, apply=False)
        return result
    folder.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=folder.parent) as temp:
        bundle = Path(temp) / "bundle"
        bundle.mkdir()
        for name, record in records.items():
            doc = load_doc(source)
            results[name] = _bind(doc, record, apply=True)
            doc.save(bundle / f"{name}.docx")
        if revision(source) != expected:
            raise RevisionConflict("Template changed during merge")
        if folder.exists():
            raise FileExistsError(folder)
        bundle.rename(folder)
    return result | {"folder": str(folder)}


def sample(dest: Path):
    """Create a starter template with reusable tags and editable formatting."""
    doc = Document()
    doc.add_heading("Workshop note", 1)
    for tag, label in (("participant", "Participant"), ("session", "Session"), ("date", "Date")):
        p = doc.add_paragraph(label + "  ")
        control = xml("sdt")
        props = xml("sdtPr")
        props.append(xml("alias", val=label))
        props.append(xml("tag", val=tag))
        props.append(xml("text"))
        content = xml("sdtContent")
        run = xml("r")
        text = xml("t")
        text.text = "[" + label + "]"
        run.append(text)
        content.append(run)
        control.extend((props, content))
        p._p.append(control)
    with output(dest, ".docx") as candidate:
        doc.save(candidate)
