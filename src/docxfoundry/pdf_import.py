"""Explicit trade-offs between editable PDF text, OCR and a page facsimile."""

import subprocess
from contextlib import contextmanager
from io import BytesIO
from pathlib import Path

import pypdfium2 as pdfium
from docx import Document
from docx.enum.section import WD_SECTION
from docx.oxml.ns import qn
from docx.shared import Mm, Pt

from .geometry import POINT
from .pages import PDF_LOCK, raster
from .tools import require


@contextmanager
def opened_page(doc, index):
    page = doc[index]
    try:
        yield page
    finally:
        page.close()


def page_text(page):
    text = page.get_textpage()
    try:
        return text.get_text_bounded().replace("\r\n", "\n").strip()
    finally:
        text.close()


def read_pdf(path: Path, start: int = 1, limit: int = 1, query: str = "") -> dict:
    if start < 1 or limit < 1:
        raise ValueError("Page numbers and limits start at one")
    rows = []
    with PDF_LOCK, pdfium.PdfDocument(path) as pdf:
        n = len(pdf)
        for i in range(start - 1, n):
            with opened_page(pdf, i) as page:
                text = page_text(page)
                if query not in text:
                    continue
                rows.append(dict(page=i + 1, text=text, needs_ocr=not text))
                if len(rows) == limit:
                    break
    return dict(
        page_count=n,
        pages=rows,
        next_page=rows[-1]["page"] + 1 if rows and rows[-1]["page"] < n else None,
    )


def _png(page, dpi, box_mm=None):
    crop = (0, 0, 0, 0)
    if box_mm is not None:
        x, y, r, b = box_mm
        width, height = page.get_size()
        if not 0 <= x < r or not 0 <= y < b or x >= width * POINT or y >= height * POINT:
            raise ValueError("Choose a nonempty page rectangle in millimetres")
        crop = (x / POINT, max(0, height - b / POINT), max(0, width - r / POINT), y / POINT)
    bitmap = raster(page, dpi / 72, crop)
    try:
        image = BytesIO()
        bitmap.to_pil().save(image, format="PNG")
        return image.getvalue()
    finally:
        bitmap.close()


def render_page(
    path: Path, page: int = 1, dpi: int = 144, box_mm: tuple[float, float, float, float] | None = None
) -> bytes:
    """Render a single physical page, without writing intermediate files."""
    if page < 1 or dpi <= 0:
        raise ValueError("Use a positive page number and resolution")
    with PDF_LOCK, pdfium.PdfDocument(path) as pdf:
        if page > len(pdf):
            raise ValueError(f"Page {page} exceeds the {len(pdf)} pages available")
        with opened_page(pdf, page - 1) as selected:
            return _png(selected, dpi, box_mm)


def _ocr(page, dpi, language):
    proc = subprocess.run(
        [require("tesseract"), "stdin", "stdout", "--dpi", str(dpi), "-l", language],
        input=_png(page, dpi),
        capture_output=True,
    )
    if proc.returncode:
        raise RuntimeError(proc.stderr.decode(errors="replace"))
    return proc.stdout.decode().strip()


def import_pdf(source: Path, dest: Path, mode: str, dpi: int, language: str) -> dict:
    """One Word section per page. Keep mixed paper sizes and explicit blank pages."""
    doc = Document()
    flat = mode == "facsimile"
    missing = []
    normal = doc.styles["Normal"]
    normal.font.name = "Cambria"
    normal.font.size = Pt(11)
    normal.element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:eastAsia"), "SimSun")
    normal.paragraph_format.space_after = Pt(0)
    normal.paragraph_format.line_spacing = 1.2
    with PDF_LOCK, pdfium.PdfDocument(source) as pdf:
        n = len(pdf)
        for i in range(n):
            with opened_page(pdf, i) as page:
                width, height = page.get_size()
                section = doc.add_section(WD_SECTION.NEW_PAGE) if i else doc.sections[0]
                section.page_width, section.page_height = Pt(width), Pt(height)
                section.header_distance = section.footer_distance = Pt(0)
                margin = Pt(0) if flat else min(Mm(20), Pt(min(width, height) * 0.1))
                section.top_margin = section.bottom_margin = section.left_margin = (
                    section.right_margin
                ) = margin
                if flat:
                    # Float relative to the physical page so inline baselines cannot add blank pages.
                    from docx.oxml import OxmlElement

                    p = doc.add_paragraph()
                    p.paragraph_format.line_spacing = Pt(1)
                    pic = p.add_run().add_picture(
                        BytesIO(_png(page, dpi)), width=Pt(width), height=Pt(height)
                    )
                    el = pic._inline
                    el.tag = qn("wp:anchor")
                    for key, val in dict(
                        simplePos=0,
                        relativeHeight=0,
                        behindDoc=1,
                        locked=1,
                        layoutInCell=1,
                        allowOverlap=1,
                    ).items():
                        el.set(key, str(val))
                    pos = OxmlElement("wp:simplePos")
                    pos.set("x", "0")
                    pos.set("y", "0")
                    el.insert(0, pos)
                    for idx, axis in enumerate(("H", "V"), 1):
                        pos = OxmlElement("wp:position" + axis)
                        pos.set("relativeFrom", "page")
                        offset = OxmlElement("wp:posOffset")
                        offset.text = "0"
                        pos.append(offset)
                        el.insert(idx, pos)
                    el.insert(4, OxmlElement("wp:wrapNone"))
                else:
                    text = _ocr(page, dpi, language) if mode == "ocr" else page_text(page)
                    if not text:
                        missing.append(i + 1)
                    for line in text.splitlines() or [""]:
                        doc.add_paragraph("".join(c for c in line if c == "\t" or ord(c) >= 32))
    if len(missing) == n:
        raise ValueError("No editable text found. Try OCR with an installed language or facsimile.")
    doc.save(str(dest))
    return dict(source_pages=n, empty_pages=missing, editable=not flat)
