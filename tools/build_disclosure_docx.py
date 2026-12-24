#!/usr/bin/env python3
"""
build_disclosure_docx.py — 交底书 Markdown → 行业规范 Word (.docx) 构建器

输出特性：
  - 一键输出双格式时间戳文件：{案件名}_{YYYYMMDDHHmmss}.md 与 {案件名}_{YYYYMMDDHHmmss}.docx（不覆盖旧稿）
  - 原生 Word OMML 公式渲染（通过 Pandoc tex_math_dollars 生成 <m:oMath>，块级公式封装为 <m:oMathPara> 置于居中/右对齐编号无框三列表格中，确保分式与求和上下限以 Display 独立数学版式渲染）
  - 居中页眉配底线（优先采用正文一级标题真实发明名称）+ 居中页脚页码
  - 自适应列宽三线表（按各列内容视觉宽度加权分配 w:tblGrid 与 w:tcW，消除均分导致的孤字折行与表后多余空行）
  - 全幅宽适配附图（横向架构图用足 16.0 cm 版心宽度，保证图内中文阅读清晰）
"""

from __future__ import annotations

import argparse
import copy
import re
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Dict, List

import docx
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Pt, RGBColor


LATEX_COMMANDS = {
    "leftarrow": "←",
    "rightarrow": "→",
    "subseteq": "⊆",
    "varnothing": "∅",
    "approx": "≈",
    "notin": "∉",
    "subset": "⊂",
    "times": "×",
    "cdot": "·",
    "odot": "⊙",
    "partial": "∂",
    "nabla": "∇",
    "infty": "∞",
    "forall": "∀",
    "exists": "∃",
    "alpha": "α",
    "beta": "β",
    "gamma": "γ",
    "delta": "δ",
    "epsilon": "ε",
    "varepsilon": "ε",
    "theta": "θ",
    "kappa": "κ",
    "lambda": "λ",
    "mu": "μ",
    "eta": "η",
    "rho": "ρ",
    "sigma": "σ",
    "tau": "τ",
    "phi": "φ",
    "psi": "ψ",
    "omega": "ω",
    "Sigma": "Σ",
    "Omega": "Ω",
    "Pi": "Π",
    "Delta": "Δ",
    "sum": "∑",
    "prod": "∏",
    "bigcup": "⋃",
    "cup": "∪",
    "cap": "∩",
    "leq": "≤",
    "geq": "≥",
    "neq": "≠",
    "top": "ᵀ",
    "pm": "±",
    "sqrt": "√",
    "le": "≤",
    "ge": "≥",
    "in": "∈",
    "to": "→",
    "quad": "  ",
    "qquad": "    ",
    "left": "",
    "right": "",
    "argmax": "argmax",
    "argmin": "argmin",
    "tanh": "tanh",
    "cos": "cos",
    "exp": "exp",
    "log": "log",
    "min": "min",
    "max": "max",
    "dots": "…",
}


def _latex_to_unicode_fallback(expr: str) -> str:
    """Safe regex-boundary LaTeX-to-Unicode fallback when Pandoc is unavailable."""
    s = expr.strip()
    s = s.replace(r"\|", "‖").replace(r"\,", " ").replace(r"\;", " ")
    s = re.sub(r"\\(?:text|mathrm|mathbf|mathbb)\{([^{}]+)\}", r"\1", s)
    for _ in range(4):
        s_new = re.sub(r"\\frac\{([^{}]+)\}\{([^{}]+)\}", r"(\1)/(\2)", s)
        if s_new == s:
            break
        s = s_new

    def _repl(m: re.Match) -> str:
        cmd = m.group(1)
        return LATEX_COMMANDS.get(cmd, "\\" + cmd)

    s = re.sub(r"\\([A-Za-z]+)\b", _repl, s)
    s = re.sub(r"_\{([^{}]+)\}", r"_\1", s)
    s = re.sub(r"\^\{([^{}]+)\}", r"^\1", s)
    s = s.replace(r"\{", "{").replace(r"\}", "}")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _compile_omml_map(expressions: List[str]) -> Dict[str, ET.Element]:
    """Batch-convert unique LaTeX math expressions to Word OMML <m:oMath> elements via Pandoc."""
    unique_exprs = []
    seen = set()
    for e in expressions:
        key = e.strip()
        if key and key not in seen:
            seen.add(key)
            unique_exprs.append(key)

    if not unique_exprs or shutil.which("pandoc") is None:
        return {}

    md_lines = []
    for idx, expr in enumerate(unique_exprs):
        clean_expr = re.sub(r"\s+", " ", expr).strip()
        md_lines.append(f"MTOKEN{idx}START ${clean_expr}$ MTOKEN{idx}END")
        md_lines.append("")

    omml_map: Dict[str, ET.Element] = {}
    try:
        with tempfile.TemporaryDirectory() as td:
            in_md = Path(td) / "math_batch.md"
            out_docx = Path(td) / "math_batch.docx"
            in_md.write_text("\n".join(md_lines), encoding="utf-8")
            subprocess.run(
                ["pandoc", str(in_md), "-f", "markdown+tex_math_dollars", "-t", "docx", "-o", str(out_docx)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            with zipfile.ZipFile(out_docx, "r") as zf:
                xml_bytes = zf.read("word/document.xml")

        root = ET.fromstring(xml_bytes)
        w_ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        m_ns = "http://schemas.openxmlformats.org/officeDocument/2006/math"
        for p in root.findall(f".//{{{w_ns}}}p"):
            full_t = "".join(t.text or "" for t in p.findall(f".//{{{w_ns}}}t"))
            m = re.search(r"MTOKEN(\d+)START", full_t)
            if not m:
                continue
            idx = int(m.group(1))
            omath = p.find(f".//{{{m_ns}}}oMath")
            if omath is not None and idx < len(unique_exprs):
                omml_map[unique_exprs[idx]] = omath
    except Exception:
        return {}

    return omml_map


def _append_omath_to_paragraph(paragraph, omath_elem: ET.Element, display: bool = False):
    """Deep-copy an ElementTree <m:oMath> node into a paragraph (optionally wrapped in <m:oMathPara> for Display mode)."""
    from lxml import etree as lxml_et  # type: ignore

    xml_str = ET.tostring(omath_elem, encoding="utf-8")
    lxml_node = lxml_et.fromstring(xml_str)
    if display:
        m_ns = "http://schemas.openxmlformats.org/officeDocument/2006/math"
        omath_para = lxml_et.Element(f"{{{m_ns}}}oMathPara")
        pr = lxml_et.SubElement(omath_para, f"{{{m_ns}}}oMathParaPr")
        jc = lxml_et.SubElement(pr, f"{{{m_ns}}}jc")
        jc.set(f"{{{m_ns}}}val", "center")
        omath_para.append(lxml_node)
        paragraph._p.append(omath_para)
    else:
        paragraph._p.append(lxml_node)


def _collect_all_math_expressions(lines: List[str]) -> List[str]:
    """Scan Markdown lines for all inline $...$ and block $$...$$ expressions."""
    exprs: List[str] = []
    i = 0
    n = len(lines)
    in_code = False
    while i < n:
        stripped = lines[i].strip()
        if stripped.startswith("```"):
            in_code = not in_code
            i += 1
            continue
        if in_code:
            i += 1
            continue
        if stripped.startswith("$$"):
            if stripped.endswith("$$") and len(stripped) > 4:
                raw = stripped[2:-2]
            else:
                buf = []
                i += 1
                while i < n and not lines[i].strip().endswith("$$"):
                    buf.append(lines[i])
                    i += 1
                raw = " ".join(l.strip() for l in buf)
            raw = re.sub(r"\\tag\{[^}]+\}", "", raw).strip()
            if raw:
                exprs.append(raw)
            i += 1
            continue
        for m in re.finditer(r"(?<!\$)\$([^$\n]+)\$(?!\$)", lines[i]):
            exprs.append(m.group(1).strip())
        i += 1
    return exprs


def _set_run_fonts(run, cn_font: str = "宋体", en_font: str = "Times New Roman", size_pt: float = 12.0, bold: bool = False):
    run.font.name = en_font
    run.font.size = Pt(size_pt)
    run.bold = bold
    run.font.color.rgb = RGBColor(0x00, 0x00, 0x00)
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.insert(0, rFonts)
    rFonts.set(qn("w:ascii"), en_font)
    rFonts.set(qn("w:hAnsi"), en_font)
    rFonts.set(qn("w:eastAsia"), cn_font)


def _add_inline_runs(
    paragraph,
    text: str,
    omml_map: Dict[str, ET.Element],
    cn_font: str = "宋体",
    size_pt: float = 12.0,
    base_bold: bool = False,
):
    """Parse **bold**, `code`, and $math$ inline spans cleanly with native Word OMML."""
    pattern = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`|\$[^$\n]+\$)")
    pos = 0
    for m in pattern.finditer(text):
        if m.start() > pos:
            r = paragraph.add_run(text[pos : m.start()])
            _set_run_fonts(r, cn_font=cn_font, size_pt=size_pt, bold=base_bold)
        tok = m.group(0)
        if tok.startswith("**") and tok.endswith("**"):
            inner = tok[2:-2]
            if "$" in inner or "`" in inner:
                _add_inline_runs(paragraph, inner, omml_map, cn_font=cn_font, size_pt=size_pt, base_bold=True)
            else:
                r = paragraph.add_run(inner)
                _set_run_fonts(r, cn_font=cn_font, size_pt=size_pt, bold=True)
        elif tok.startswith("`") and tok.endswith("`"):
            r = paragraph.add_run(tok[1:-1])
            _set_run_fonts(r, cn_font=cn_font, en_font="Consolas", size_pt=max(10.5, size_pt - 0.5), bold=base_bold)
        elif tok.startswith("$") and tok.endswith("$"):
            expr = tok[1:-1].strip()
            if expr in omml_map:
                _append_omath_to_paragraph(paragraph, copy.deepcopy(omml_map[expr]), display=False)
            else:
                math_u = _latex_to_unicode_fallback(expr)
                r = paragraph.add_run(math_u)
                _set_run_fonts(r, cn_font=cn_font, en_font="Cambria Math", size_pt=size_pt, bold=base_bold)
        pos = m.end()
    if pos < len(text):
        r = paragraph.add_run(text[pos:])
        _set_run_fonts(r, cn_font=cn_font, size_pt=size_pt, bold=base_bold)


def _configure_document_base(doc: docx.Document, header_title: str, header_align: str = "center"):
    sec = doc.sections[0]
    sec.page_width = Cm(21.00)
    sec.page_height = Cm(29.70)
    sec.top_margin = Cm(2.50)
    sec.bottom_margin = Cm(2.50)
    sec.left_margin = Cm(2.60)
    sec.right_margin = Cm(2.20)
    sec.header_distance = Cm(1.30)
    sec.footer_distance = Cm(1.40)

    # Header: centered by default with subtle bottom border rule
    hdr = sec.header
    hp = hdr.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT if header_align == "right" else WD_ALIGN_PARAGRAPH.CENTER
    hp.paragraph_format.space_after = Pt(2)
    pPr = hp._p.get_or_add_pPr()
    pBdr = parse_xml(f'<w:pBdr {nsdecls("w")}><w:bottom w:val="single" w:sz="4" w:space="4" w:color="888888"/></w:pBdr>')
    pPr.append(pBdr)
    hr = hp.add_run(f"技术交底书 — {header_title}")
    _set_run_fonts(hr, cn_font="宋体", size_pt=9.0, bold=False)

    # Footer: centered page number
    ftr = sec.footer
    fp = ftr.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fr1 = fp.add_run("第 ")
    _set_run_fonts(fr1, size_pt=9.0)
    fld_begin = parse_xml(r'<w:fldChar %s w:fldCharType="begin"/>' % nsdecls("w"))
    instr = parse_xml(r'<w:instrText %s xml:space="preserve"> PAGE </w:instrText>' % nsdecls("w"))
    fld_sep = parse_xml(r'<w:fldChar %s w:fldCharType="separate"/>' % nsdecls("w"))
    fld_end = parse_xml(r'<w:fldChar %s w:fldCharType="end"/>' % nsdecls("w"))
    r_pg = fp.add_run()
    _set_run_fonts(r_pg, size_pt=9.0)
    r_pg._r.append(fld_begin)
    r_pg._r.append(instr)
    r_pg._r.append(fld_sep)
    r_pg._r.append(fld_end)
    fr2 = fp.add_run(" 页")
    _set_run_fonts(fr2, size_pt=9.0)

    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(12.0)


def _add_body_paragraph(doc: docx.Document, text: str, omml_map: Dict[str, ET.Element], indent: bool = True, space_before_pt: float = 0.0):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.line_spacing = 1.5
    pf.space_before = Pt(space_before_pt)
    pf.space_after = Pt(3)
    if indent:
        pf.first_line_indent = Pt(24)
    _add_inline_runs(p, text, omml_map, cn_font="宋体", size_pt=12.0)
    return p


def _add_heading_paragraph(doc: docx.Document, text: str, level: int, omml_map: Dict[str, ET.Element]):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.keep_with_next = True
    if level == 1:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        pf.space_before = Pt(4)
        pf.space_after = Pt(12)
        _add_inline_runs(p, text, omml_map, cn_font="黑体", size_pt=18.0, base_bold=True)
    elif level == 2:
        pf.space_before = Pt(12)
        pf.space_after = Pt(6)
        _add_inline_runs(p, text, omml_map, cn_font="黑体", size_pt=14.0, base_bold=True)
    elif level == 3:
        pf.space_before = Pt(9)
        pf.space_after = Pt(4)
        _add_inline_runs(p, text, omml_map, cn_font="黑体", size_pt=12.5, base_bold=True)
    else:
        pf.space_before = Pt(6)
        pf.space_after = Pt(3)
        _add_inline_runs(p, text, omml_map, cn_font="宋体", size_pt=12.0, base_bold=True)
    return p


def _set_cell_borders(cell, top=None, bottom=None, left="none", right="none"):
    tcPr = cell._tc.get_or_add_tcPr()
    borders = OxmlElement("w:tcBorders")
    for side, val in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        el = OxmlElement(f"w:{side}")
        if val is None or val == "none":
            el.set(qn("w:val"), "none")
        else:
            el.set(qn("w:val"), "single")
            el.set(qn("w:sz"), str(val))
            el.set(qn("w:space"), "0")
            el.set(qn("w:color"), "000000")
        borders.append(el)
    tcPr.append(borders)


def _visual_len(s: str) -> float:
    clean = re.sub(r"\*\*|`|\$[^$]*\$", "XX", s)
    return sum(1.85 if ord(c) > 127 else 1.0 for c in clean)


def _compute_col_widths_cm(rows_data: List[List[str]], total_width_cm: float = 16.2) -> List[float]:
    cols = max(len(r) for r in rows_data)
    col_scores = [0.0] * cols
    for r_idx, row in enumerate(rows_data):
        for c_idx in range(cols):
            val = row[c_idx] if c_idx < len(row) else ""
            # Header gets slight extra weight so short headers don't wrap awkwardly
            w_val = _visual_len(val) * (1.15 if r_idx == 0 else 1.0)
            if r_idx == 0:
                col_scores[c_idx] = max(col_scores[c_idx], w_val)
            else:
                # Use 85th-percentile-like blend of max and average
                col_scores[c_idx] = max(col_scores[c_idx], min(w_val, 38.0))
    # Clamp minimum column score so narrow marker columns stay readable
    scores = [max(6.5, s) for s in col_scores]
    total_score = sum(scores) or 1.0
    widths = [total_width_cm * (s / total_score) for s in scores]
    # Enforce minimum column width of 1.65 cm when columns fit so short caps like DMFE don't wrap
    min_w = 1.65
    if any(w < min_w for w in widths) and cols * min_w < total_width_cm:
        widths = [max(min_w, w) for w in widths]
        scale = total_width_cm / sum(widths)
        widths = [w * scale for w in widths]
    return widths


def _set_table_col_widths(table, widths_cm: List[float]):
    table.autofit = False
    tblPr = table._tbl.tblPr
    tblLayout = parse_xml(f'<w:tblLayout {nsdecls("w")} w:type="fixed"/>')
    tblPr.append(tblLayout)
    tblGrid = table._tbl.tblGrid
    for idx, gridCol in enumerate(tblGrid.findall(qn("w:gridCol"))):
        if idx < len(widths_cm):
            gridCol.set(qn("w:w"), str(int(widths_cm[idx] * 567)))
    for row in table.rows:
        for idx, cell in enumerate(row.cells):
            if idx < len(widths_cm):
                cell.width = Cm(widths_cm[idx])
                tcPr = cell._tc.get_or_add_tcPr()
                tcW = tcPr.find(qn("w:tcW"))
                if tcW is None:
                    tcW = OxmlElement("w:tcW")
                    tcPr.append(tcW)
                tcW.set(qn("w:w"), str(int(widths_cm[idx] * 567)))
                tcW.set(qn("w:type"), "dxa")


def _add_table(doc: docx.Document, table_lines: List[str], omml_map: Dict[str, ET.Element]):
    rows_data: List[List[str]] = []
    for idx, line in enumerate(table_lines):
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if idx == 1 and all(re.match(r"^:?-{2,}:?$", c) for c in cells if c):
            continue
        rows_data.append(cells)
    if not rows_data:
        return
    cols = max(len(r) for r in rows_data)
    table = doc.add_table(rows=len(rows_data), cols=cols)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER

    widths_cm = _compute_col_widths_cm(rows_data, total_width_cm=16.2)
    _set_table_col_widths(table, widths_cm)

    total_rows = len(rows_data)
    for r_idx, row in enumerate(rows_data):
        for c_idx in range(cols):
            val = row[c_idx] if c_idx < len(row) else ""
            cell = table.cell(r_idx, c_idx)
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            top_b = 12 if r_idx == 0 else None
            bot_b = 6 if r_idx == 0 else (12 if r_idx == total_rows - 1 else None)
            _set_cell_borders(cell, top=top_b, bottom=bot_b)

            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(3)
            p.paragraph_format.space_after = Pt(3)
            p.paragraph_format.line_spacing = 1.25
            if r_idx == 0:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                tcPr = cell._tc.get_or_add_tcPr()
                tcPr.append(parse_xml(r'<w:shd %s w:fill="F4F4F4"/>' % nsdecls("w")))
                _add_inline_runs(p, val, omml_map, cn_font="黑体", size_pt=10.5, base_bold=True)
            else:
                # Center short checkmarks/numbers in multi-column data tables (keep 2-col KV left-aligned)
                if cols > 2 and c_idx > 0 and len(val) <= 6 and not re.search(r"[\u4e00-\u9fff]{3,}", val):
                    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                _add_inline_runs(p, val, omml_map, cn_font="宋体", size_pt=10.5, base_bold=False)


def _add_formula_block(doc: docx.Document, expr_lines: List[str], omml_map: Dict[str, ET.Element]):
    """Render block equation in a borderless 3-col table using Display <m:oMathPara> + right-aligned (N)."""
    raw = " ".join(l.strip() for l in expr_lines).strip()
    tag_match = re.search(r"\\tag\{([^}]+)\}", raw)
    tag = f"（{tag_match.group(1)}）" if tag_match else ""
    if tag_match:
        raw = (raw[: tag_match.start()] + raw[tag_match.end() :]).strip()

    tbl = doc.add_table(rows=1, cols=3)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_col_widths(tbl, [1.9, 12.4, 1.9])
    # Remove all borders on the formula layout table
    tblPr = tbl._tbl.tblPr
    tblPr.append(parse_xml(f'<w:tblBorders {nsdecls("w")}><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>'))

    for c in tbl.rows[0].cells:
        c.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        _set_cell_borders(c)
    # Zero left/right padding on tag cell so two-digit equation numbers never wrap
    tag_tcPr = tbl.cell(0, 2)._tc.get_or_add_tcPr()
    tag_tcPr.append(parse_xml(f'<w:tcMar {nsdecls("w")}><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tcMar>'))

    p_math = tbl.cell(0, 1).paragraphs[0]
    p_math.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_math.paragraph_format.space_before = Pt(4)
    p_math.paragraph_format.space_after = Pt(4)
    p_math.paragraph_format.first_line_indent = Pt(0)

    if raw in omml_map:
        _append_omath_to_paragraph(p_math, copy.deepcopy(omml_map[raw]), display=True)
    else:
        uni = _latex_to_unicode_fallback(raw)
        r_expr = p_math.add_run(uni)
        _set_run_fonts(r_expr, cn_font="宋体", en_font="Cambria Math", size_pt=12.0)

    if tag:
        p_tag = tbl.cell(0, 2).paragraphs[0]
        p_tag.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        p_tag.paragraph_format.space_before = Pt(4)
        p_tag.paragraph_format.space_after = Pt(4)
        r_tag = p_tag.add_run(tag)
        _set_run_fonts(r_tag, cn_font="宋体", size_pt=12.0)


def _add_image_block(doc: docx.Document, caption: str, img_ref: str, md_dir: Path, omml_map: Dict[str, ET.Element]):
    img_path = Path(img_ref)
    if not img_path.is_absolute():
        img_path = (md_dir / img_ref).resolve()

    if not img_path.exists():
        _add_body_paragraph(doc, f"[附图缺失: {caption} ({img_ref})]", omml_map, indent=False)
        return

    p_img = doc.add_paragraph()
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.paragraph_format.keep_with_next = True
    p_img.paragraph_format.space_before = Pt(6)
    p_img.paragraph_format.space_after = Pt(2)

    from PIL import Image

    with Image.open(img_path) as im:
        w_px, h_px = im.size
    ratio = h_px / max(1, w_px)
    # Give wide landscape diagrams full printable width (16.0 cm) for crisp legibility
    target_w_cm = 16.0 if ratio < 0.72 else 14.5
    if ratio > 1.25:
        target_w_cm = min(14.0, 18.5 / ratio)

    run_img = p_img.add_run()
    run_img.add_picture(str(img_path), width=Cm(target_w_cm))

    if caption:
        norm_cap = re.sub(r"^(图\s*\d+)\s+(.+)$", r"\1  \2", caption.strip())
        p_cap = doc.add_paragraph()
        p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_cap.paragraph_format.space_before = Pt(2)
        p_cap.paragraph_format.space_after = Pt(8)
        _add_inline_runs(p_cap, norm_cap, omml_map, cn_font="宋体", size_pt=10.5, base_bold=True)


def build_docx_from_md(md_path: Path, out_md_path: Path, out_docx_path: Path, case_name: str, header_align: str = "center"):
    text = md_path.read_text(encoding="utf-8-sig")
    lines = text.splitlines()

    # Extract true H1 title from Markdown for the running header
    header_title = case_name
    for l in lines:
        m_h1 = re.match(r"^#\s+(.+)$", l.strip())
        if m_h1:
            header_title = m_h1.group(1).strip()
            break

    all_exprs = _collect_all_math_expressions(lines)
    omml_map = _compile_omml_map(all_exprs)

    doc = docx.Document()
    _configure_document_base(doc, header_title, header_align=header_align)

    i = 0
    n = len(lines)
    in_code = False
    code_lang = ""
    code_buf: List[str] = []
    just_closed_table = False

    while i < n:
        line = lines[i]
        stripped = line.strip()

        if stripped.startswith("```"):
            if not in_code:
                in_code = True
                code_lang = stripped[3:].strip().lower()
                code_buf = []
            else:
                in_code = False
                if code_lang != "mermaid" and code_buf:
                    for cl in code_buf:
                        p = doc.add_paragraph()
                        p.paragraph_format.left_indent = Pt(18)
                        p.paragraph_format.line_spacing = 1.15
                        p.paragraph_format.space_after = Pt(1)
                        r = p.add_run(cl)
                        _set_run_fonts(r, cn_font="宋体", en_font="Consolas", size_pt=9.5)
                code_lang = ""
                code_buf = []
            i += 1
            continue

        if in_code:
            code_buf.append(line)
            i += 1
            continue

        if not stripped or stripped == "---":
            i += 1
            continue

        sb_extra = 6.0 if just_closed_table else 0.0

        if stripped.startswith("$$"):
            just_closed_table = False
            if stripped.endswith("$$") and len(stripped) > 4:
                _add_formula_block(doc, [stripped[2:-2]], omml_map)
                i += 1
                continue
            math_lines = []
            i += 1
            while i < n and not lines[i].strip().endswith("$$"):
                math_lines.append(lines[i])
                i += 1
            _add_formula_block(doc, math_lines, omml_map)
            i += 1
            continue

        m_img = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)$", stripped)
        if m_img:
            just_closed_table = False
            _add_image_block(doc, m_img.group(1).strip(), m_img.group(2).strip(), md_path.parent, omml_map)
            i += 1
            continue

        if re.match(r"^表\s*\d+", stripped) and i + 1 < n and (
            lines[i + 1].strip().startswith("|") or (i + 2 < n and lines[i + 2].strip().startswith("|"))
        ):
            just_closed_table = False
            p_tc = doc.add_paragraph()
            p_tc.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_tc.paragraph_format.keep_with_next = True
            p_tc.paragraph_format.space_before = Pt(8)
            p_tc.paragraph_format.space_after = Pt(3)
            _add_inline_runs(p_tc, stripped, omml_map, cn_font="黑体", size_pt=10.5, base_bold=True)
            i += 1
            continue

        if stripped.startswith("|") and i + 1 < n and lines[i + 1].strip().startswith("|"):
            tbl_lines = [line]
            i += 1
            while i < n and lines[i].strip().startswith("|"):
                tbl_lines.append(lines[i])
                i += 1
            _add_table(doc, tbl_lines, omml_map)
            just_closed_table = True
            continue

        m_head = re.match(r"^(#{1,4})\s+(.+)$", stripped)
        if m_head:
            just_closed_table = False
            level = len(m_head.group(1))
            _add_heading_paragraph(doc, m_head.group(2).strip(), level, omml_map)
            i += 1
            continue

        m_list = re.match(r"^([-*]|\d+\.)\s+(.+)$", stripped)
        if m_list:
            just_closed_table = False
            marker = m_list.group(1)
            body_txt = m_list.group(2).strip()
            if marker in ("-", "*"):
                if re.match(r"^(?:\*\*)?(步骤|图)\s*\d+", body_txt):
                    _add_body_paragraph(doc, body_txt, omml_map, indent=True, space_before_pt=sb_extra)
                else:
                    _add_body_paragraph(doc, "• " + body_txt, omml_map, indent=True, space_before_pt=sb_extra)
            else:
                _add_body_paragraph(doc, f"{marker} {body_txt}", omml_map, indent=True, space_before_pt=sb_extra)
            i += 1
            continue

        if stripped.startswith(">"):
            just_closed_table = False
            quote_txt = stripped.lstrip(">").strip()
            p = _add_body_paragraph(doc, quote_txt, omml_map, indent=False, space_before_pt=sb_extra)
            p.paragraph_format.left_indent = Pt(18)
            i += 1
            continue

        just_closed_table = False
        _add_body_paragraph(doc, stripped, omml_map, indent=True, space_before_pt=sb_extra)
        i += 1

    out_md_path.parent.mkdir(parents=True, exist_ok=True)
    if md_path.resolve() != out_md_path.resolve():
        out_figs = out_md_path.parent / "figs"
        updated_lines: List[str] = []
        for raw_l in lines:
            m_i = re.match(r"^(!\[[^\]]*\]\()([^)]+)(\))$", raw_l.strip())
            if m_i:
                ref = m_i.group(2).strip()
                src_img = Path(ref) if Path(ref).is_absolute() else (md_path.parent / ref).resolve()
                if src_img.exists():
                    out_figs.mkdir(parents=True, exist_ok=True)
                    dst_img = out_figs / src_img.name
                    if src_img.resolve() != dst_img.resolve():
                        shutil.copyfile(src_img, dst_img)
                    updated_lines.append(f"{m_i.group(1)}./figs/{src_img.name}{m_i.group(3)}")
                    continue
            updated_lines.append(raw_l)
        out_md_path.write_text("\n".join(updated_lines) + "\n", encoding="utf-8")
    doc.save(str(out_docx_path))


def main() -> int:
    parser = argparse.ArgumentParser(description="Build timestamped .md + .docx patent technical disclosure")
    parser.add_argument("--md", required=True, help="Source Markdown file")
    parser.add_argument("--out-dir", required=True, help="Output directory")
    parser.add_argument("--case-name", required=True, help="Case name prefix (without timestamp)")
    parser.add_argument("--inventor", default="", help="Optional inventor label")
    parser.add_argument("--header-align", default="center", choices=["center", "right"], help="Page header alignment")
    args = parser.parse_args()

    md_path = Path(args.md)
    out_dir = Path(args.out_dir)
    ts = datetime.now().strftime("%Y%m%d%H%M%S")
    safe_case = re.sub(r'[\\/:*?"<>|\s]+', "_", args.case_name).strip("_") or "patent_disclosure"

    out_md = out_dir / f"{safe_case}_{ts}.md"
    out_docx = out_dir / f"{safe_case}_{ts}.docx"

    build_docx_from_md(md_path, out_md, out_docx, safe_case, header_align=args.header_align)
    print(f"OUT_MD={out_md}")
    print(f"OUT_DOCX={out_docx}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
