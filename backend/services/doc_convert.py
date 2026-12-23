"""Course documents in more formats (v9.2).

Teachers rarely have only PDFs: Word files, plain text / Markdown notes and photos of a page are
common. Every accepted file is turned into ONE PDF (what students open, print and download, as
before), and its text is indexed for the assistant:

* PDF            kept as is; scanned pages are read by OCR when Tesseract is installed.
* DOCX           paragraphs, headings, lists and tables -> PDF (the text indexed is the original).
* TXT / MD       -> PDF with headings and lists.
* JPG/PNG/WEBP   -> one-page PDF, text by OCR (Tesseract) when available.

Conversions use PyMuPDF only (already a dependency): no LibreOffice, nothing to install.
"""
from __future__ import annotations

import html
import io
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path
from xml.etree import ElementTree as ET

import pymupdf

from .pdf_extract import PageText

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"
EXTENSIONS = {".pdf": "pdf", ".docx": "docx", ".txt": "txt", ".md": "md", ".markdown": "md",
              ".jpg": "image", ".jpeg": "image", ".png": "image", ".webp": "image"}
ACCEPT = ",".join(EXTENSIONS)
PAGE_CHARS = 3000
MAX_DOCX_XML = 30 * 1024 * 1024
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


class ConvertError(ValueError):
    pass


@dataclass
class Converted:
    pdf: bytes                    # what is stored and served
    pages: list[PageText] | None  # text to index, or None = extract it from the PDF
    source: str                   # pdf | docx | txt | md | image


def detect(filename: str, head: bytes) -> str | None:
    ext = Path(filename or "").suffix.lower()
    kind = EXTENSIONS.get(ext)
    if kind == "pdf":
        return "pdf" if head.startswith(b"%PDF-") else None
    if kind == "docx":
        return "docx" if head.startswith(b"PK\x03\x04") else None
    if kind == "image":
        if head.startswith(b"\xff\xd8\xff") or head.startswith(b"\x89PNG\r\n\x1a\n") or \
                (head[:4] == b"RIFF" and head[8:12] == b"WEBP"):
            return "image"
        return None
    if kind in ("txt", "md"):
        return kind if b"\x00" not in head else None
    return None


# --------------------------------------------------------------------------- text -> html
def _inline_md(text: str) -> str:
    t = html.escape(text)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?!\w)", r"<i>\1</i>", t)
    t = re.sub(r"`([^`]+)`", r"<code>\1</code>", t)
    return t


def _dir(text: str) -> str:
    return ' dir="rtl"' if re.search(r"[؀-ۿ]", text) and not re.search(r"[A-Za-zÀ-ÿ]{4,}", text[:40]) else ""


def markdown_to_html(text: str) -> str:
    out, para, list_tag = [], [], None

    def flush():
        nonlocal para
        if para:
            joined = " ".join(para)
            out.append(f"<p{_dir(joined)}>{_inline_md(joined)}</p>")
            para = []

    def close_list():
        nonlocal list_tag
        if list_tag:
            out.append(f"</{list_tag}>")
            list_tag = None

    for line in text.replace("\r\n", "\n").split("\n"):
        s = line.strip()
        if not s:
            flush()
            close_list()
            continue
        if m := re.match(r"^(#{1,6})\s+(.*)", s):
            flush()
            close_list()
            level = min(len(m.group(1)) + 0, 4)
            out.append(f"<h{level}{_dir(m.group(2))}>{_inline_md(m.group(2))}</h{level}>")
        elif m := re.match(r"^[-*•]\s+(.*)", s):
            flush()
            if list_tag != "ul":
                close_list()
                out.append("<ul>")
                list_tag = "ul"
            out.append(f"<li{_dir(m.group(1))}>{_inline_md(m.group(1))}</li>")
        elif m := re.match(r"^\d+[.)]\s+(.*)", s):
            flush()
            if list_tag != "ol":
                close_list()
                out.append("<ol>")
                list_tag = "ol"
            out.append(f"<li{_dir(m.group(1))}>{_inline_md(m.group(1))}</li>")
        else:
            close_list()
            para.append(s)
    flush()
    close_list()
    return "\n".join(out)


def text_to_html(text: str) -> str:
    blocks = re.split(r"\n\s*\n", text.replace("\r\n", "\n"))
    return "\n".join(f"<p{_dir(b)}>{html.escape(b.strip()).replace(chr(10), '<br/>')}</p>" for b in blocks if b.strip())


def docx_to_html(data: bytes) -> tuple[str, str]:
    """(html, plain text) from a .docx: paragraphs, headings, list items and tables."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            info = z.getinfo("word/document.xml")
            if info.file_size > MAX_DOCX_XML:
                raise ConvertError("Document Word trop volumineux.")
            root = ET.fromstring(z.read(info))
    except (zipfile.BadZipFile, KeyError, ET.ParseError):
        raise ConvertError("Fichier Word illisible (.docx attendu, pas .doc).")
    body = root.find(f"{W}body")
    parts, plain = [], []

    def para_text(p) -> str:
        bits = []
        for node in p.iter():
            if node.tag == f"{W}t" and node.text:
                bits.append(node.text)
            elif node.tag in (f"{W}tab",):
                bits.append(" ")
            elif node.tag in (f"{W}br", f"{W}cr"):
                bits.append("\n")
        return "".join(bits).strip()

    def para_html(p):
        text = para_text(p)
        if not text:
            return
        plain.append(text)
        style = p.find(f"{W}pPr/{W}pStyle")
        sval = (style.get(f"{W}val") if style is not None else "") or ""
        esc = html.escape(text).replace("\n", "<br/>")
        if m := re.search(r"(?:heading|titre|title)\s*(\d)?", sval, re.I):
            level = min(int(m.group(1) or 1) + (0 if sval.lower().startswith("title") else 0), 4)
            parts.append(f"<h{level}{_dir(text)}>{esc}</h{level}>")
        elif p.find(f"{W}pPr/{W}numPr") is not None or re.match(r"(?i)list", sval):
            parts.append(f"<ul><li{_dir(text)}>{esc}</li></ul>")
        else:
            parts.append(f"<p{_dir(text)}>{esc}</p>")

    for el in list(body) if body is not None else []:
        if el.tag == f"{W}p":
            para_html(el)
        elif el.tag == f"{W}tbl":
            rows = []
            for tr in el.iter(f"{W}tr"):
                cells = [" ".join(para_text(p) for p in tc.iter(f"{W}p")).strip() for tc in tr.iter(f"{W}tc")]
                plain.append(" | ".join(cells))
                rows.append("<tr>" + "".join(f"<td>{html.escape(c)}</td>" for c in cells) + "</tr>")
            parts.append("<table>" + "".join(rows) + "</table>")
    if not plain:
        raise ConvertError("Le document Word ne contient pas de texte.")
    return "\n".join(parts), "\n".join(plain)


# --------------------------------------------------------------------------- html -> pdf
CSS = """
@font-face { font-family: dv; src: url(DejaVuSans.ttf); }
@font-face { font-family: dv; src: url(DejaVuSans-Bold.ttf); font-weight: bold; }
* { font-family: dv; font-size: 10.5pt; line-height: 1.45; }
h1 { font-size: 17pt; margin: 0 0 8pt; } h2 { font-size: 14pt; margin: 10pt 0 6pt; }
h3 { font-size: 12pt; margin: 8pt 0 4pt; } h4 { font-size: 11pt; }
p { margin: 0 0 6pt; } li { margin: 0 0 3pt; } code { font-size: 9.5pt; }
table { border-collapse: collapse; margin: 6pt 0; } td { border: 0.5pt solid #888; padding: 3pt 5pt; }
.doc-title { font-size: 9pt; color: #666; margin-bottom: 12pt; }
"""


def html_to_pdf(body_html: str, title: str) -> bytes:
    page_html = f'<p class="doc-title">{html.escape(title)}</p>{body_html}'
    story = pymupdf.Story(html=page_html, user_css=CSS, archive=pymupdf.Archive(str(FONT_DIR)))
    buf = io.BytesIO()
    writer = pymupdf.DocumentWriter(buf)
    media = pymupdf.paper_rect("a4")
    where = media + (48, 48, -48, -48)
    more, pages = 1, 0
    while more:
        pages += 1
        if pages > 400:
            break
        device = writer.begin_page(media)
        more, _ = story.place(where)
        story.draw(device)
        writer.end_page()
    writer.close()
    return buf.getvalue()


def _pseudo_pages(text: str) -> list[PageText]:
    """Index converted text in ~PAGE_CHARS blocks cut on paragraph boundaries."""
    pages, cur = [], ""
    for block in re.split(r"\n\s*\n|\n", text):
        if len(cur) + len(block) > PAGE_CHARS and cur:
            pages.append(cur)
            cur = ""
        cur += block + "\n"
    if cur.strip():
        pages.append(cur)
    return [PageText(i + 1, p) for i, p in enumerate(pages)]


def image_to_pdf(data: bytes) -> bytes:
    try:
        with pymupdf.open(stream=data) as img:
            pdf_bytes = img.convert_to_pdf()
    except Exception as exc:  # noqa: BLE001 - corrupt image
        raise ConvertError(f"Image illisible : {exc}")
    return pdf_bytes


def convert(data: bytes, filename: str, kind: str, title: str) -> Converted:
    if kind == "pdf":
        return Converted(data, None, "pdf")
    if kind == "image":
        return Converted(image_to_pdf(data), None, "image")
    if kind == "docx":
        body, plain = docx_to_html(data)
        return Converted(html_to_pdf(body, title), _pseudo_pages(plain), "docx")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp1252", errors="replace")
    if not text.strip():
        raise ConvertError("Le fichier texte est vide.")
    body = markdown_to_html(text) if kind == "md" else text_to_html(text)
    return Converted(html_to_pdf(body, title), _pseudo_pages(text), kind)


def ocr_pdf(path: str, max_pages: int = 40) -> list[PageText]:
    """Text of a scanned PDF through Tesseract (empty list when Tesseract is missing)."""
    from .attachments import _jpeg_data_url, _ocr, _render_page, tesseract_available
    if not tesseract_available():
        return []
    pages = []
    with pymupdf.open(path) as doc:
        for i, page in enumerate(doc):
            if i >= max_pages:
                break
            text = _ocr([_jpeg_data_url(_render_page(page))])
            if text.strip():
                pages.append(PageText(i + 1, text))
    return pages
