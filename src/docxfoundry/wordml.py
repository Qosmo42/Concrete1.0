"""Shared OOXML package and element operations."""

from pathlib import Path
from zipfile import BadZipFile, ZipFile

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn


def load_doc(path: Path):
    if path.suffix.lower() != ".docx":
        raise ValueError("Use DOCX input")
    with ZipFile(path) as z:
        names = {x.lower() for x in z.namelist()}
        if not {"[content_types].xml", "_rels/.rels", "word/document.xml"} <= names or len(names) != len(
            z.filelist
        ):
            raise BadZipFile("Incomplete DOCX package or duplicate parts")
        if any(x.endswith("vbaproject.bin") or x.startswith("_xmlsignatures/") for x in names):
            raise ValueError("Signed and macro-enabled packages require manual editing")
    return Document(str(path))


def enabled(node, tag):
    x = node.find(qn(tag))
    return x is not None and x.get(qn("w:val"), "1") not in ("false", "off", "0")


def xml(tag, **attrs):
    node = OxmlElement("w:" + tag)
    for name, val in attrs.items():
        node.set(qn("w:" + name), str(val))
    return node
