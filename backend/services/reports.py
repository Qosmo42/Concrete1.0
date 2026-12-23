"""Report files built on the server: Excel (.xlsx, openpyxl) and PDF (PyMuPDF Story).

A report is plain data: a title, a few key figures and tables. The same data feeds the
dashboard page, the Excel export and the PDF export, so the three always agree.

Safety: every value is written as data, never as a formula (a name such as "=HYPERLINK(...)"
typed by a student stays text), and the PDF HTML is escaped.
"""
from __future__ import annotations

import html
import io
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

FONTS = Path(__file__).resolve().parent.parent / "assets" / "fonts"   # DejaVu Sans: Latin + Arabic


@dataclass
class Table:
    title: str
    headers: list[str]
    rows: list[list]
    note: str = ""


@dataclass
class Report:
    title: str
    subtitle: str = ""
    kpis: list[tuple[str, object]] = field(default_factory=list)
    tables: list[Table] = field(default_factory=list)
    generated_at: datetime = field(default_factory=datetime.now)


def _cell(v):
    if v is None:
        return ""
    if isinstance(v, float):
        return round(v, 2)
    return v


# --------------------------------------------------------------------------- Excel
def to_xlsx(rep: Report) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = "Résumé"
    ws["A1"] = rep.title
    ws["A1"].font = Font(bold=True, size=14)
    ws["A2"] = rep.subtitle
    ws["A3"] = f"Généré le {rep.generated_at:%d/%m/%Y %H:%M}"
    ws["A3"].font = Font(italic=True, color="666666")
    for i, (label, value) in enumerate(rep.kpis, start=5):
        _put(ws, i, 1, label).font = Font(bold=True)
        _put(ws, i, 2, _cell(value))
    ws.column_dimensions["A"].width = 42
    ws.column_dimensions["B"].width = 18

    head_fill = PatternFill("solid", fgColor="1E3A5F")
    used = {"Résumé"}
    for t in rep.tables:
        name = _sheet_name(t.title, used)
        sh = wb.create_sheet(name)
        for c, h in enumerate(t.headers, start=1):
            cell = _put(sh, 1, c, h)
            cell.font, cell.fill = Font(bold=True, color="FFFFFF"), head_fill
            cell.alignment = Alignment(vertical="center", wrap_text=True)
        for r, row in enumerate(t.rows, start=2):
            for c, v in enumerate(row, start=1):
                _put(sh, r, c, _cell(v))
        if t.note:
            _put(sh, len(t.rows) + 3, 1, t.note).font = Font(italic=True, color="666666")
        for c, h in enumerate(t.headers, start=1):
            width = max([len(str(h))] + [len(str(_cell(row[c - 1]))) for row in t.rows[:300] if c - 1 < len(row)])
            sh.column_dimensions[get_column_letter(c)].width = min(48, max(10, width + 2))
        sh.freeze_panes = "A2"
        if t.rows:
            sh.auto_filter.ref = f"A1:{get_column_letter(len(t.headers))}{len(t.rows) + 1}"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _put(ws, row, col, value):
    cell = ws.cell(row=row, column=col, value=value)
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@"):
        cell.data_type = "s"                        # text, never a formula
    return cell


def _sheet_name(title: str, used: set) -> str:
    base = "".join(ch for ch in title if ch not in '[]:*?/\\')[:31] or "Feuille"
    name, n = base, 2
    while name in used:
        name, n = f"{base[:25]} {n}", n + 1
    used.add(name)
    return name


# --------------------------------------------------------------------------- PDF
CSS = """
@font-face { font-family: dv; src: url(DejaVuSans.ttf); }
@font-face { font-family: dv; font-weight: bold; src: url(DejaVuSans-Bold.ttf); }
* { font-family: dv; }
body { font-size: 9pt; color: #111827; }
h1 { font-size: 17pt; margin: 0 0 2pt 0; color: #0f2b46; }
h2 { font-size: 11.5pt; margin: 14pt 0 5pt 0; color: #0f2b46; }
p.sub { color: #4b5563; margin: 0 0 2pt 0; }
p.meta { color: #6b7280; font-size: 7.5pt; margin: 0 0 8pt 0; }
p.note { color: #6b7280; font-size: 7.5pt; margin: 3pt 0 0 0; }
table { border-collapse: collapse; width: 100%; }
th { background-color: #1e3a5f; color: #ffffff; font-weight: bold; text-align: left; padding: 3pt 4pt; font-size: 8pt; }
td { border-bottom: 0.5pt solid #d1d5db; padding: 2.5pt 4pt; font-size: 8pt; }
td.k { font-weight: bold; font-size: 12pt; color: #0f2b46; }
td.l { color: #4b5563; font-size: 7.5pt; }
"""


def to_pdf(rep: Report) -> bytes:
    import pymupdf

    e = html.escape
    parts = [f"<h1>{e(rep.title)}</h1>"]
    if rep.subtitle:
        parts.append(f"<p class='sub'>{e(rep.subtitle)}</p>")
    parts.append(f"<p class='meta'>Généré le {rep.generated_at:%d/%m/%Y à %H:%M} · Ilmova</p>")
    if rep.kpis:
        cells = [(e(str(_cell(v))), e(label)) for label, v in rep.kpis]
        parts.append("<table>")
        for i in range(0, len(cells), 4):
            chunk = cells[i:i + 4]
            parts.append("<tr>" + "".join(f"<td class='k'>{v}</td>" for v, _ in chunk) + "</tr>")
            parts.append("<tr>" + "".join(f"<td class='l'>{lab}</td>" for _, lab in chunk) + "</tr>")
        parts.append("</table>")
    for t in rep.tables:
        parts.append(f"<h2>{e(t.title)}</h2>")
        if not t.rows:
            parts.append("<p class='note'>Aucune donnée.</p>")
            continue
        parts.append("<table><tr>" + "".join(f"<th>{e(str(h))}</th>" for h in t.headers) + "</tr>")
        for row in t.rows:
            parts.append("<tr>" + "".join(f"<td>{e(str(_cell(v)))}</td>" for v in row) + "</tr>")
        parts.append("</table>")
        if t.note:
            parts.append(f"<p class='note'>{e(t.note)}</p>")

    story = pymupdf.Story(html="<body>" + "".join(parts) + "</body>", user_css=CSS, archive=pymupdf.Archive(str(FONTS)))
    buf = io.BytesIO()
    writer = pymupdf.DocumentWriter(buf)
    page = pymupdf.paper_rect("a4")
    where = page + (36, 40, -36, -46)
    more, n = 1, 0
    while more and n < 200:                             # a hard cap: a report is never a book
        dev = writer.begin_page(page)
        more, _ = story.place(where)
        story.draw(dev)
        writer.end_page()
        n += 1
    writer.close()
    # page numbers
    doc = pymupdf.open("pdf", buf.getvalue())
    for i, pg in enumerate(doc, start=1):
        pg.insert_text((page.width - 90, page.height - 22), f"Page {i} / {len(doc)}", fontsize=7, color=(0.45, 0.45, 0.45))
    return doc.tobytes(garbage=3, deflate=True)


def send(rep: Report, fmt: str, filename: str):
    """Flask response with the report as a download (fmt: xlsx | pdf)."""
    from flask import Response
    safe = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in filename)[:80] or "rapport"
    if fmt == "xlsx":
        return Response(to_xlsx(rep), mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        headers={"Content-Disposition": f'attachment; filename="{safe}.xlsx"', "Cache-Control": "no-store"})
    return Response(to_pdf(rep), mimetype="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{safe}.pdf"', "Cache-Control": "no-store"})
