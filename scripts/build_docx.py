# -*- coding: utf-8 -*-
"""生成软著正式材料 DOCX。

用法：
  python build_docx.py code   --stream 代码清单.json --out 前30页.docx --lines 1680 --start-page 1 --header "全称 V1.0"
  python build_docx.py manual --md 操作手册.md --out 操作手册.docx --header "全称 V1.0" --images images.json

排版常量与软著材料要求一致：代码 8pt/13pt 固定行距、1.8cm 页边距、页眉左侧"全称 版本号"右侧"第 N 页"。
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import zipfile
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

CJK_BODY = "宋体"
LATIN_BODY = "Times New Roman"
CODE_LATIN = "Consolas"
CODE_SIZE = 8
CODE_LINE_PT = 13
MANUAL_SIZE = 10.5


def set_run_font(run, latin: str, cjk: str, size: float | None = None, bold: bool = False, color=None) -> None:
    run.font.name = latin
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    rfonts.set(qn("w:ascii"), latin)
    rfonts.set(qn("w:hAnsi"), latin)
    rfonts.set(qn("w:eastAsia"), cjk)
    rfonts.set(qn("w:cs"), latin)
    if size is not None:
        run.font.size = Pt(size)
    run.font.bold = bold
    if color is not None:
        run.font.color.rgb = color


def setup_section(section, margin_cm: float) -> None:
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(margin_cm)
    section.bottom_margin = Cm(margin_cm)
    section.left_margin = Cm(margin_cm)
    section.right_margin = Cm(margin_cm)
    section.header_distance = Cm(0.9)
    section.footer_distance = Cm(0.9)


def add_page_field(paragraph) -> None:
    run = paragraph.add_run()
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), " PAGE ")
    r = OxmlElement("w:r")
    t = OxmlElement("w:t")
    t.text = "1"
    r.append(t)
    fld.append(r)
    run._element.addnext(fld)


def build_header(section, header_text: str, body_width_cm: float) -> None:
    header = section.header
    header.is_linked_to_previous = False
    para = header.paragraphs[0]
    para.text = ""
    para.paragraph_format.tab_stops.add_tab_stop(Cm(body_width_cm), WD_TAB_ALIGNMENT.RIGHT)
    run = para.add_run(header_text + "\t" + "第 ")
    set_run_font(run, LATIN_BODY, CJK_BODY, 9)
    add_page_field(para)
    run2 = para.add_run(" 页")
    set_run_font(run2, LATIN_BODY, CJK_BODY, 9)
    # 页眉不加边框线：wordprocessingml 对页眉段落 pPr 的 pBdr 子元素在部分严格校验器里会判定为
    # 非预期元素，为保证提交文件零结构告警，这里保持纯文本页眉。


def set_page_start(section, start: int) -> None:
    """设置节的起始页码。pgNumType 在 sectPr 里必须排在 cols / docGrid / vAlign 等元素之前。"""
    sect_pr = section._sectPr
    pg = OxmlElement("w:pgNumType")
    pg.set(qn("w:start"), str(start))
    for tag in ("w:cols", "w:formProt", "w:vAlign", "w:noEndnote", "w:titlePg", "w:textDirection", "w:bidi", "w:rtlGutter", "w:docGrid"):
        anchor = sect_pr.find(qn(tag))
        if anchor is not None:
            anchor.addprevious(pg)
            return
    sect_pr.append(pg)


def clean_theme(docx_path: Path) -> None:
    """把主题字体统一为 Times New Roman / 宋体，避免 WPS 提示缺少 Calibri、等线等字体。"""
    tmp = docx_path.with_suffix(".theme.tmp")
    with zipfile.ZipFile(docx_path, "r") as src, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename.startswith("word/theme/"):
                text = data.decode("utf-8")
                for old, new in (
                    ("Calibri Light", LATIN_BODY),
                    ("Calibri", LATIN_BODY),
                    ("Cambria", LATIN_BODY),
                    ("等线 Light", CJK_BODY),
                    ("等线", CJK_BODY),
                    ("微软雅黑", CJK_BODY),
                ):
                    text = text.replace(old, new)
                data = text.encode("utf-8")
            dst.writestr(item, data)
    shutil.move(str(tmp), str(docx_path))


def build_code(args) -> None:
    payload = json.loads(Path(args.stream).read_text(encoding="utf-8"))
    stream: list[str] = payload["stream"]
    total = len(stream)
    lines = args.lines
    if lines <= 0:
        lines = total
    if lines > total:
        raise SystemExit("可用物理行不足：需要 %d 行，只有 %d 行" % (lines, total))
    chunk = stream[:lines] if args.position == "front" else stream[total - lines:]

    doc = Document()
    setup_section(doc.sections[0], 1.8)
    normal = doc.styles["Normal"]
    normal.font.name = CODE_LATIN
    normal.font.size = Pt(CODE_SIZE)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), CJK_BODY)
    pf = normal.paragraph_format
    pf.space_before = Pt(0)
    pf.space_after = Pt(0)
    pf.line_spacing_rule = WD_LINE_SPACING.EXACTLY
    pf.line_spacing = Pt(CODE_LINE_PT)

    build_header(doc.sections[0], args.header, 17.4)
    if args.start_page and args.start_page > 1:
        set_page_start(doc.sections[0], args.start_page)

    for raw in chunk:
        para = doc.add_paragraph()
        fmt = para.paragraph_format
        fmt.space_before = Pt(0)
        fmt.space_after = Pt(0)
        fmt.line_spacing_rule = WD_LINE_SPACING.EXACTLY
        fmt.line_spacing = Pt(CODE_LINE_PT)
        try:
            fmt.widow_control = False
        except Exception:
            pass
        run = para.add_run(raw if raw else " ")
        set_run_font(run, CODE_LATIN, CJK_BODY, CODE_SIZE)

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out))
    clean_theme(out)
    print("已生成 %s，代码 %d 行，起始页码 %s" % (out.name, len(chunk), args.start_page or 1))


def add_body_paragraph(doc, text: str, indent: bool = True, align=WD_ALIGN_PARAGRAPH.JUSTIFY) -> None:
    para = doc.add_paragraph()
    fmt = para.paragraph_format
    fmt.line_spacing = 1.25
    fmt.space_after = Pt(4)
    fmt.space_before = Pt(0)
    if indent:
        fmt.first_line_indent = Pt(MANUAL_SIZE * 2)
    para.alignment = align
    run = para.add_run(text)
    set_run_font(run, LATIN_BODY, CJK_BODY, MANUAL_SIZE)


def add_heading(doc, text: str, level: int) -> None:
    para = doc.add_paragraph()
    fmt = para.paragraph_format
    fmt.space_before = Pt(12 if level == 1 else 9)
    fmt.space_after = Pt(8 if level == 1 else 6)
    fmt.line_spacing = 1.4
    fmt.keep_with_next = True
    size = 16 if level == 0 else (14 if level == 1 else 12)
    para.alignment = WD_ALIGN_PARAGRAPH.LEFT if level > 0 else WD_ALIGN_PARAGRAPH.CENTER
    run = para.add_run(text)
    set_run_font(run, LATIN_BODY, "黑体", size, bold=True)


def add_table(doc, rows: list[list[str]]) -> None:
    if not rows:
        return
    cols = max(len(r) for r in rows)
    table = doc.add_table(rows=len(rows), cols=cols)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, row in enumerate(rows):
        for j in range(cols):
            cell = table.cell(i, j)
            cell.text = ""
            para = cell.paragraphs[0]
            para.paragraph_format.line_spacing = 1.15
            para.paragraph_format.space_after = Pt(2)
            text = row[j] if j < len(row) else ""
            run = para.add_run(text.replace("`", ""))
            set_run_font(run, LATIN_BODY, CJK_BODY, 9.5, bold=(i == 0))
    add_body_paragraph(doc, "", indent=False)


IMAGE_MARK = re.compile(r"^\{\{IMG:(.+?)\}\}$")


def add_picture(doc, path: Path, width_cm: float = 13.2) -> None:
    para = doc.add_paragraph()
    para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    para.paragraph_format.space_before = Pt(6)
    para.paragraph_format.space_after = Pt(8)
    run = para.add_run()
    run.add_picture(str(path), width=Cm(width_cm))


def build_manual(args) -> None:
    images = {}
    if args.images and Path(args.images).exists():
        images = json.loads(Path(args.images).read_text(encoding="utf-8"))

    md_lines = Path(args.md).read_text(encoding="utf-8").splitlines()
    doc = Document()
    setup_section(doc.sections[0], 2.5)
    normal = doc.styles["Normal"]
    normal.font.name = LATIN_BODY
    normal.font.size = Pt(MANUAL_SIZE)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), CJK_BODY)
    build_header(doc.sections[0], args.header, 16.0)

    i = 0
    placeholder_index = 0
    while i < len(md_lines):
        line = md_lines[i].rstrip()
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        if stripped.startswith("|"):
            rows: list[list[str]] = []
            while i < len(md_lines) and md_lines[i].strip().startswith("|"):
                cells = [c.strip() for c in md_lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{2,}:?", c or "-") for c in cells):
                    rows.append(cells)
                i += 1
            add_table(doc, rows)
            continue

        if stripped.startswith("### "):
            add_heading(doc, stripped[4:].strip(), 2)
            i += 1
            continue
        if stripped.startswith("## "):
            add_heading(doc, stripped[3:].strip(), 1)
            i += 1
            continue
        if stripped.startswith("# "):
            add_heading(doc, stripped[2:].strip(), 0)
            i += 1
            continue

        marker = IMAGE_MARK.match(stripped)
        if marker:
            key = marker.group(1).strip()
            target = images.get(key)
            if target and Path(target).exists():
                add_picture(doc, Path(target))
            else:
                add_body_paragraph(doc, "【图示：" + key + "】", indent=False, align=WD_ALIGN_PARAGRAPH.CENTER)
            i += 1
            continue

        if stripped.startswith("【截图预留：") or stripped.startswith("【图示："):
            target = None
            if images:
                keys = list(images.keys())
                if placeholder_index < len(keys):
                    target = images[keys[placeholder_index]]
                placeholder_index += 1
            if target and Path(target).exists():
                add_picture(doc, Path(target))
                add_body_paragraph(doc, stripped.strip("【】"), indent=False, align=WD_ALIGN_PARAGRAPH.CENTER)
            else:
                add_body_paragraph(doc, stripped, indent=False, align=WD_ALIGN_PARAGRAPH.CENTER)
            i += 1
            continue

        add_body_paragraph(doc, stripped.replace("`", ""))
        i += 1

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out))
    clean_theme(out)
    print("已生成手册 %s" % out.name)


def main() -> int:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_code = sub.add_parser("code")
    p_code.add_argument("--stream", required=True)
    p_code.add_argument("--out", required=True)
    p_code.add_argument("--lines", type=int, default=0)
    p_code.add_argument("--position", choices=["front", "back"], default="front")
    p_code.add_argument("--start-page", type=int, default=1)
    p_code.add_argument("--header", required=True)

    p_manual = sub.add_parser("manual")
    p_manual.add_argument("--md", required=True)
    p_manual.add_argument("--out", required=True)
    p_manual.add_argument("--header", required=True)
    p_manual.add_argument("--images", default="")

    args = parser.parse_args()
    if args.cmd == "code":
        build_code(args)
    else:
        build_manual(args)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
