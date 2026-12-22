"""One ordered stream for every format. Inputs are plain text, never markup."""
from html import escape
import os
from pathlib import Path
import re

from rules import require


def stream(guide, chapter=None, feature=None):
    sections = [s for s in guide["sections"] if (chapter is None or chapter == s["chapter"])
                and (feature is None or feature == s["feature"])]
    require(sections, "No matching chapter or feature")
    yield "title", guide["title"]
    for s in sections:
        yield "heading", s["heading"]
        for b in s["blocks"]:
            k = b["type"]
            if k == "table":
                yield k, b["rows"]
            elif k in ("question", "answer"):
                yield k, f'{b["n"]}. {b["text"]}'
            else:
                yield k, b["text"]


def cards(rows):
    for row in rows[1:]:
        yield "   ".join(f"{key} = {value}" for key, value in zip(rows[0], row))


def plain(items, md):
    def safe(t):
        if not md:
            return t
        return re.sub(r"([\\\x60*_{}\[\]#!|~>])", r"\\\1", t.replace("&", "&amp;").replace("<", "&lt;"))

    for k, t in items:
        if k == "table":
            if md:
                for i, r in enumerate(t):
                    yield "| " + " | ".join(safe(x).replace("\n", "<br>") for x in r) + " |"
                    if not i:
                        yield "| " + " | ".join(["---"] * len(r)) + " |"
            else:
                yield from cards(t)
        else:
            prefix = {"title": "# ", "heading": "## ", "subhead": "### "}.get(k, "") if md else ""
            value = safe(t)
            if md and k in ("question", "answer"):
                value = value.replace(".", r"\.", 1)
            yield prefix + value
        yield ""


def web(items, lang):
    yield f'<!doctype html><html lang="{escape(lang, quote=True)}"><meta charset="utf-8">'
    yield """<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">"""
    yield "<title>" + escape(items[0][1]) + "</title>"
    yield """<style>
body{max-width:42rem;margin:4vh auto;padding:0 5%;font:17px/1.8 system-ui,sans-serif;color:#19282f}
h1{font-size:1.55em}h2{font-size:1.18em;margin:1.6em 0 .35em;color:#175955}
h1,h2,h3{break-after:avoid}p,td,th,h1,h2,h3{white-space:pre-wrap;overflow-wrap:anywhere}
p{margin:.5em 0}div{overflow:auto}table{width:100%;border-collapse:collapse}
td,th{border-bottom:1px solid #ccd8d7;text-align:left;padding:.4em}th,.formula{background:#edf5f4}
.formula{padding:.6em}tr{break-inside:avoid}
@media print{div{overflow:visible}table{table-layout:fixed}body{font-size:11pt}}
</style><body>"""
    for k, t in items:
        if k == "table":
            yield "<div><table>"
            for i, row in enumerate(t):
                tag = "th" if i == 0 else "td"
                yield "<tr>" + "".join(f"<{tag}>{escape(v)}</{tag}>" for v in row) + "</tr>"
            yield "</table></div>"
        else:
            tag = {"title": "h1", "heading": "h2", "subhead": "h3"}.get(k, "p")
            yield f'<{tag} class="{k}">{escape(t)}</{tag}>'
    yield "</body></html>"


def word(items, path):
    from docx import Document
    from docx.shared import Pt, RGBColor
    from docx.oxml.ns import qn
    from docx.oxml import OxmlElement
    doc = Document()
    doc.core_properties.author = "FinalKit"
    for name, size in (("Normal", 12), ("Title", 18), ("Heading 1", 15), ("Heading 2", 13)):
        style = doc.styles[name]
        style.font.name = "Times New Roman"
        style.font.size = Pt(size)
        style.font.color.rgb = RGBColor.from_string("151F23")
        fonts = style.element.rPr.rFonts
        for attr in list(fonts.attrib):
            if "theme" in attr.lower():
                del fonts.attrib[attr]
        fonts.set(qn("w:eastAsia"), "Microsoft YaHei")
        for edge in style.element.xpath("./w:pPr/w:pBdr/w:bottom"):
            edge.set(qn("w:val"), "nil")
        style.paragraph_format.space_after = Pt(6)
        style.paragraph_format.line_spacing = 1.25
        style.paragraph_format.widow_control = True
        style.paragraph_format.keep_with_next = name != "Normal"
        if name.startswith("Heading"):
            style.paragraph_format.space_before = Pt(12)
    for k, t in items:
        if k == "table" and len(t[0]) <= 5:
            table = doc.add_table(rows=0, cols=len(t[0]))
            table.style = "Light Shading Accent 1"
            for i, values in enumerate(t):
                row = table.add_row()
                if not i:
                    row._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))
                for cell, value in zip(row.cells, values):
                    cell.text = value
        elif k == "table":
            for line in cards(t):
                doc.add_paragraph(line)
        elif k in ("question", "answer"):
            number, body = t.split(" ", 1)
            paragraph = doc.add_paragraph()
            paragraph.paragraph_format.keep_together = len(t) <= 400
            paragraph.add_run(number + "\u00a0").bold = True
            for phrase in re.split(r"(?<=[。！？；，])", body):
                if phrase:
                    paragraph.add_run(phrase)
        else:
            doc.add_paragraph(t, style={"title": "Title", "heading": "Heading 1",
                                        "subhead": "Heading 2"}.get(k, "Normal"))
    doc.save(path)


def pdf(items, path, font):
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.platypus import SimpleDocTemplate, Paragraph, LongTable, Spacer

    win = Path(os.environ.get("SystemRoot", "/")) / "Fonts"
    candidates = [font] if font else [
        os.getenv("FINALKIT_FONT"), win / "msyh.ttc", win / "simsun.ttc",
        "/System/Library/Fonts/Supplemental/Songti.ttc",
        "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
    chars = {c for line in plain(items, False) for c in line if not c.isspace()}
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            try:
                face = TTFont("Study", candidate)
            except Exception:
                continue
            missing = [c for c in chars if not face.face.charToGlyph.get(ord(c))]
            if not missing:
                pdfmetrics.registerFont(face)
                break
    else:
        raise ValueError("Supply --font with a trusted, embeddable TrueType font covering all text and formulas")
    doc = SimpleDocTemplate(str(path), pagesize=A4, leftMargin=48, rightMargin=48,
                            topMargin=42, bottomMargin=48, title=items[0][1], author="FinalKit")

    def para(k, t):
        size = {"title": 18, "heading": 14, "subhead": 12, "cell": 10}.get(k, 11)
        head = k in ("title", "heading", "subhead")
        style = ParagraphStyle(k, fontName="Study", fontSize=size, leading=size*1.55,
                               spaceBefore=9 if head else 0, spaceAfter=0 if k == "cell" else 6,
                               wordWrap="CJK", keepWithNext=head, allowOrphans=0,
                               textColor=colors.HexColor("#145953" if head else "#17262E"))
        return Paragraph(escape(t).replace("\n", "<br/>"), style)

    story = []
    for k, t in items:
        if k != "table":
            story.append(para(k, t))
        elif len(t[0]) > 5 or any(len(c) > 160 or c.count("\n") > 8 for r in t for c in r):
            story.extend(para("text", line) for line in cards(t))
        else:
            n = len(t[0])
            story.append(LongTable([[para("cell", c) for c in r] for r in t],
                                   colWidths=[(doc.width-14)/n]*n, repeatRows=1, splitInRow=1,
                                   style=[("VALIGN", (0, 0), (-1, -1), "TOP"),
                                          ("GRID", (0, 0), (-1, -1), .4, colors.lightgrey),
                                          ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E5F2EF"))]))
            story.append(Spacer(1, 6))

    def footer(canvas, doc):
        canvas.setFont("Study", 9)
        canvas.drawCentredString(A4[0]/2, 26, str(doc.page))
    doc.build(story, onFirstPage=footer, onLaterPages=footer)


def export(guide, folder, fmt="all", chapter=None, feature=None, font=None):
    items = list(stream(guide, chapter, feature))
    files = []
    formats = ("md", "html", "txt", "docx", "pdf")
    require(fmt in formats + ("all",), "Unsupported format")
    for ext in formats if fmt == "all" else [fmt]:
        path = folder / ("review." + ext)
        if ext == "docx":
            word(items, path)
        elif ext == "pdf":
            pdf(items, path, font)
        else:
            lines = web(items, guide.get("lang", "zh-CN")) if ext == "html" else plain(items, ext == "md")
            path.write_text("\n".join(lines), encoding="utf8")
        files.append(path)
    return files
