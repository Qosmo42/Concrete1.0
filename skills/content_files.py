"""
Make real .pptx / .docx files. The local LLM writes the content as structured JSON
(constrained decoding, so it's always valid), then we build a designed file from it.
"""
import os
import re
import time

import config
from core import llm

SLIDES_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"}, "subtitle": {"type": "string"},
        "slides": {"type": "array", "items": {"type": "object", "properties": {
            "title": {"type": "string"},
            "bullets": {"type": "array", "items": {"type": "string"}},
            "notes": {"type": "string"}}, "required": ["title", "bullets"]}}},
    "required": ["title", "slides"]}

DOC_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "sections": {"type": "array", "items": {"type": "object", "properties": {
            "heading": {"type": "string"},
            "paragraphs": {"type": "array", "items": {"type": "string"}},
            "bullets": {"type": "array", "items": {"type": "string"}}}, "required": ["heading"]}}},
    "required": ["title", "sections"]}


def _fail(msg):
    return {"success": False, "error": msg}


def _slug(text):
    return re.sub(r"[^a-zA-Z0-9]+", "_", text).strip("_")[:40] or "file"


def _source_block(source, source_text):
    if source_text:
        return "\n\nSource material (use only this for facts):\n" + source_text[:7000]
    if source:
        from skills.summarize import load_source
        text, err = load_source(source, 7000)
        if err:
            raise ValueError(err)
        return "\n\nSource material (use only this for facts):\n" + text
    return ""


# ------------------------------------------------------------- presentation
def make_presentation(topic, slides=6, source=None, source_text=None, notes=None):
    try:
        total = max(3, min(int(float(slides or 6)), 20))
    except (TypeError, ValueError):
        total = 6
    try:
        src = _source_block(source, source_text)
        prompt = (f"Write the content for a {total}-slide presentation about: {topic}.\n"
                  f"Slide 1 is the title slide (give a title and a short subtitle). Then exactly {total - 1} content slides, "
                  "the last one a summary or conclusion. Each content slide: a clear title and 3-5 concise bullets "
                  "(max 14 words each) plus 1-2 sentences of speaker notes. Be accurate and specific."
                  + (f"\nExtra instructions: {notes}" if notes else "") + src)
        data = llm.generate_json(prompt, SLIDES_SCHEMA, system="You write clear, well-structured presentation content.")
    except Exception as e:
        return _fail(str(e) if isinstance(e, ValueError) else llm.friendly_error(e))
    items = [s for s in data.get("slides", []) if isinstance(s, dict) and s.get("title")]
    if not items:
        return _fail("The model returned no slides.")
    try:
        path = os.path.join(config.OUTPUT_DIR, f"{_slug(data.get('title', topic))}_{int(time.time())}.pptx")
        os.makedirs(config.OUTPUT_DIR, exist_ok=True)
        build_pptx(data.get("title", topic), data.get("subtitle", ""), items, path)
        from pptx import Presentation
        count = len(Presentation(path).slides)
    except Exception as e:
        return _fail(f"Couldn't build the presentation file: {e}")
    return {"success": True, "output": f"Created '{data.get('title', topic)}' with {count} slides",
            "file_path": path, "slide_count": count, "topic": topic}


def build_pptx(title, subtitle, items, path):
    from lxml import etree
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.enum.shapes import MSO_SHAPE
    from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
    from pptx.oxml.ns import qn
    from pptx.util import Emu, Inches, Pt

    NAVY, BLUE = RGBColor(0x0F, 0x1B, 0x3D), RGBColor(0x3B, 0x82, 0xF6)
    INK, MUTED, WHITE = RGBColor(0x1F, 0x29, 0x37), RGBColor(0x9C, 0xA3, 0xAF), RGBColor(0xFF, 0xFF, 0xFF)
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    blank = prs.slide_layouts[6]

    def rect(slide, x, y, w, h, color):
        shp = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, x, y, w, h)
        shp.fill.solid()
        shp.fill.fore_color.rgb = color
        shp.line.fill.background()
        return shp

    def textbox(slide, x, y, w, h, anchor=MSO_ANCHOR.TOP):
        tb = slide.shapes.add_textbox(x, y, w, h)
        tf = tb.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = anchor
        return tf

    def run(paragraph, text, size, color, bold=False):
        r = paragraph.add_run()
        r.text = text
        r.font.size, r.font.bold, r.font.color.rgb, r.font.name = Pt(size), bold, color, "Calibri"

    # title slide
    s = prs.slides.add_slide(blank)
    rect(s, 0, 0, prs.slide_width, prs.slide_height, NAVY)
    rect(s, Inches(0.9), Inches(3.55), Inches(1.6), Inches(0.09), BLUE)
    tf = textbox(s, Inches(0.9), Inches(1.7), Inches(11.5), Inches(1.8), MSO_ANCHOR.BOTTOM)
    run(tf.paragraphs[0], title, 44, WHITE, True)
    if subtitle:
        tf2 = textbox(s, Inches(0.9), Inches(3.85), Inches(11.5), Inches(1.2))
        run(tf2.paragraphs[0], subtitle, 22, MUTED)

    for n, item in enumerate(items, 2):
        s = prs.slides.add_slide(blank)
        rect(s, 0, 0, Inches(0.28), prs.slide_height, BLUE)
        tf = textbox(s, Inches(0.9), Inches(0.5), Inches(11.6), Inches(1.1), MSO_ANCHOR.MIDDLE)
        run(tf.paragraphs[0], item["title"], 34, NAVY, True)
        rect(s, Inches(0.9), Inches(1.65), Inches(1.2), Inches(0.06), BLUE)
        bullets = [b for b in item.get("bullets", []) if str(b).strip()][:7]
        size = 26 if sum(len(b) for b in bullets) < 380 else 21
        body = textbox(s, Inches(0.9), Inches(2.0), Inches(11.5), Inches(4.9))
        for i, b in enumerate(bullets):
            p = body.paragraphs[0] if i == 0 else body.add_paragraph()
            p.space_after = Pt(14)
            pPr = p._p.get_or_add_pPr()
            pPr.set("marL", str(int(Inches(0.4))))
            pPr.set("indent", str(-int(Inches(0.35))))
            bu = etree.SubElement(pPr, qn("a:buChar"))
            bu.set("char", "\u2022")
            run(p, str(b), size, INK)
        num = textbox(s, Inches(12.0), Inches(6.85), Inches(1.0), Inches(0.4))
        num.paragraphs[0].alignment = PP_ALIGN.RIGHT
        run(num.paragraphs[0], str(n), 12, MUTED)
        if item.get("notes"):
            s.notes_slide.notes_text_frame.text = item["notes"]
    prs.save(path)


# ----------------------------------------------------------------- document
def make_document(topic, instructions=None, source=None, source_text=None):
    try:
        src = _source_block(source, source_text)
        prompt = (f"Write a well-structured document about: {topic}.\n"
                  + (f"Requirements: {instructions}\n" if instructions else "")
                  + "Use a clear title and sensible sections (introduction, body sections, conclusion). "
                    "Write full, accurate paragraphs; use bullets only where they help." + src)
        data = llm.generate_json(prompt, DOC_SCHEMA, system="You are a careful writer producing polished documents.")
    except Exception as e:
        return _fail(str(e) if isinstance(e, ValueError) else llm.friendly_error(e))
    sections = [s for s in data.get("sections", []) if isinstance(s, dict) and s.get("heading")]
    if not sections:
        return _fail("The model returned an empty document.")
    try:
        from docx import Document
        from docx.shared import Pt
        doc = Document()
        doc.styles["Normal"].font.name = "Calibri"
        doc.styles["Normal"].font.size = Pt(11)
        doc.add_heading(data.get("title", topic), 0)
        for sec in sections:
            doc.add_heading(sec["heading"], 1)
            for para in sec.get("paragraphs", []):
                doc.add_paragraph(para)
            for b in sec.get("bullets", []):
                doc.add_paragraph(b, style="List Bullet")
        path = os.path.join(config.OUTPUT_DIR, f"{_slug(data.get('title', topic))}_{int(time.time())}.docx")
        os.makedirs(config.OUTPUT_DIR, exist_ok=True)
        doc.save(path)
        Document(path)                                    # re-open to prove it's valid
    except Exception as e:
        return _fail(f"Couldn't build the document: {e}")
    return {"success": True, "output": f"Created '{data.get('title', topic)}' ({len(sections)} sections)",
            "file_path": path, "topic": topic}
