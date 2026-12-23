"""Plain-text extraction from .docx files with the standard library only (no extra dependency).

A .docx is a zip archive; the body text lives in word/document.xml as <w:t> runs inside <w:p>
paragraphs. Size guards protect against zip bombs."""
import io
import zipfile
from xml.etree import ElementTree

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
MAX_XML_BYTES = 20 * 1024 * 1024


class DocxError(Exception):
    pass


def is_docx(data: bytes) -> bool:
    if not data.startswith(b"PK\x03\x04"):
        return False
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            return "word/document.xml" in z.namelist()
    except zipfile.BadZipFile:
        return False


def extract_docx(data: bytes, max_chars: int = 200_000) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            info = z.getinfo("word/document.xml")
            if info.file_size > MAX_XML_BYTES:
                raise DocxError("Document Word trop volumineux.")
            xml = z.read(info)
    except (zipfile.BadZipFile, KeyError) as exc:
        raise DocxError("Fichier Word illisible.") from exc
    if b"<!DOCTYPE" in xml[:2048] or b"<!ENTITY" in xml:
        raise DocxError("Fichier Word refusé (structure inattendue).")
    try:
        root = ElementTree.fromstring(xml)
    except ElementTree.ParseError as exc:
        raise DocxError("Fichier Word illisible.") from exc
    paragraphs = []
    for p in root.iter(f"{W}p"):
        parts = []
        for node in p.iter():
            if node.tag == f"{W}t" and node.text:
                parts.append(node.text)
            elif node.tag == f"{W}tab":
                parts.append("\t")
            elif node.tag == f"{W}br":
                parts.append("\n")
        paragraphs.append("".join(parts))
    return "\n".join(paragraphs).strip()[:max_chars]
