# -*- coding: utf-8 -*-
"""阶段三报告的排版工具箱（版式对齐修订后的阶段二报告）。

与 pdf_kit.py 的差别（后者保留给阶段二脚本，避免改动已提交的版本）：
  * 标题居中，副标题居中灰字；
  * 一级标题下加一条通栏细线（h1 + rule），二级标题不加；
  * 表格改为带竖线的网格表，表头浅紫灰底，不用三线表；
  * 图表表注左对齐、8 pt 灰字，位于图表下方；
  * 页脚居中「ComplaintTriage · 阶段三报告（Phase 3/5） · 第 N 页」，页眉不加线；
  * 正文用真实字重的华文中宋做粗体（宋体本身没有 bold 字形）。

字体：正文 SimSun（宋体），粗体/标题 STZhongsong（华文中宋），
二者均为 Windows 自带，随 PDF 嵌入子集。
"""
from __future__ import annotations

from typing import Sequence

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, Flowable, Frame, KeepTogether,
                                PageTemplate, Paragraph, Table, TableStyle,
                                XPreformatted)

SONG = "Song"
HEI = "ZhongSong"
for _name, _path, _idx in ((SONG, r"C:\Windows\Fonts\simsun.ttc", 0),
                           (HEI, r"C:\Windows\Fonts\STZHONGS.TTF", None)):
    try:
        pdfmetrics.registerFont(TTFont(_name, _path) if _idx is None
                                else TTFont(_name, _path, subfontIndex=_idx))
    except Exception:  # 字体缺失时退回 CID 宋体，保证仍能出图
        from reportlab.pdfbase.cidfonts import UnicodeCIDFont
        pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
        SONG = HEI = "STSong-Light"
        break
pdfmetrics.registerFontFamily(SONG, normal=SONG, bold=HEI, italic=SONG, boldItalic=HEI)

PAGE_W, PAGE_H = A4
MARGIN_X = 2.2 * cm
MARGIN_TOP = 2.0 * cm
MARGIN_BOTTOM = 1.9 * cm
CONTENT_W = PAGE_W - 2 * MARGIN_X  # 16.8 cm

RULE_C = colors.HexColor("#3a4a5e")
GRID_C = colors.HexColor("#c2c1cf")
HEAD_BG = colors.HexColor("#eae9f3")
LABEL_BG = colors.HexColor("#efedf6")
HEAD_INK = colors.HexColor("#1c2a3a")
CODE_BG = colors.HexColor("#f6f5f9")
GREY = colors.HexColor("#4d4d4d")

S = {
    "title": ParagraphStyle("title", fontName=HEI, fontSize=17, leading=23,
                            alignment=TA_CENTER, textColor=colors.HexColor("#16222f"),
                            spaceBefore=2, spaceAfter=4, wordWrap="CJK"),
    "subtitle": ParagraphStyle("subtitle", fontName=SONG, fontSize=10.4, leading=15,
                               alignment=TA_CENTER, textColor=colors.HexColor("#55555c"),
                               spaceAfter=12, wordWrap="CJK"),
    "h1": ParagraphStyle("h1", fontName=HEI, fontSize=11.5, leading=15.2, spaceBefore=11.5,
                         spaceAfter=1.5, textColor=HEAD_INK, wordWrap="CJK",
                         keepWithNext=1),
    "h2": ParagraphStyle("h2", fontName=HEI, fontSize=10.1, leading=14, spaceBefore=8,
                         spaceAfter=2.5, textColor=colors.HexColor("#22364d"), wordWrap="CJK",
                         keepWithNext=1),
    "body": ParagraphStyle("body", fontName=SONG, fontSize=9.6, leading=14.0,
                           alignment=TA_JUSTIFY, spaceAfter=3.0, firstLineIndent=19.2,
                           wordWrap="CJK"),
    "body0": ParagraphStyle("body0", parent=None, fontName=SONG, fontSize=9.6,
                            leading=14.0, alignment=TA_JUSTIFY, spaceAfter=3.0,
                            wordWrap="CJK"),
    "bullet": ParagraphStyle("bullet", fontName=SONG, fontSize=9.4, leading=13.8,
                             alignment=TA_JUSTIFY, leftIndent=14, bulletIndent=2,
                             spaceAfter=2, wordWrap="CJK"),
    "caption": ParagraphStyle("caption", fontName=SONG, fontSize=8, leading=11,
                              alignment=TA_LEFT, textColor=GREY,
                              spaceBefore=2.5, spaceAfter=6.5, wordWrap="CJK"),
    "cell": ParagraphStyle("cell", fontName=SONG, fontSize=7.9, leading=10.6,
                           wordWrap="CJK"),
    "cellh": ParagraphStyle("cellh", fontName=HEI, fontSize=7.9, leading=10.6,
                            wordWrap="CJK"),
    "small": ParagraphStyle("small", fontName=SONG, fontSize=8.5, leading=12.2,
                            alignment=TA_JUSTIFY, spaceAfter=3, wordWrap="CJK"),
    "quote": ParagraphStyle("quote", fontName=SONG, fontSize=8.3, leading=11.8,
                            alignment=TA_JUSTIFY, leftIndent=11, rightIndent=3,
                            textColor=colors.HexColor("#42424b"), spaceBefore=1.2,
                            spaceAfter=2.0, wordWrap="CJK"),
    "code": ParagraphStyle("code", fontName=SONG, fontSize=8.3, leading=12.4,
                           textColor=colors.HexColor("#2b2b28"), wordWrap="CJK",
                           leftIndent=0, spaceAfter=0),
    "ref": ParagraphStyle("ref", fontName=SONG, fontSize=8.25, leading=10.7,
                          leftIndent=17, firstLineIndent=-17, spaceAfter=1.9,
                          wordWrap="CJK"),
    "meta": ParagraphStyle("meta", fontName=SONG, fontSize=8.6, leading=12,
                           wordWrap="CJK"),
    "lead": ParagraphStyle("lead", fontName=SONG, fontSize=9.6, leading=14.0,
                           alignment=TA_JUSTIFY, spaceAfter=4, firstLineIndent=19.2,
                           wordWrap="CJK"),
}


def P(text: str, style: str = "body") -> Paragraph:
    """段落工厂：去掉 Markdown 反引号（reportlab 不解析）。"""
    return Paragraph(text.replace("`", ""), S[style])


class HR(Flowable):
    """一级标题下的通栏细线。"""

    def __init__(self, width: float = CONTENT_W, thickness: float = 0.7,
                 color=RULE_C, pad_before: float = 1.5, pad_after: float = 6):
        super().__init__()
        self.width = width
        self.thickness = thickness
        self.color = color
        self.pad_before = pad_before
        self.pad_after = pad_after
        self.height = pad_before + thickness + pad_after

    def wrap(self, availWidth, availHeight):
        return self.width, self.height

    def draw(self):
        c = self.canv
        c.setStrokeColor(self.color)
        c.setLineWidth(self.thickness)
        y = self.pad_after
        c.line(0, y, self.width, y)


def caption(text: str) -> Paragraph:
    """图表注：左对齐、8 pt 灰字；编号前缀加粗，便于扫读。"""
    import re
    t = text.replace("`", "")
    t = re.sub(r"^((?:表|图|附录)\s?[0-9A-Z]+)", r"<b>\1</b>", t)
    return Paragraph(t, S["caption"])


def table(header: Sequence[str], rows: Sequence[Sequence[str]],
          widths: Sequence[float], *, align: Sequence[str] | None = None,
          font_size: float | None = None, zebra: bool = True,
          width_frac: float = 1.0) -> Table:
    """网格表：全框线 + 表头浅底；width_frac<1 时收窄居中。"""
    align = align or ["LEFT"] * len(header)
    amap = {"LEFT": TA_LEFT, "CENTER": TA_CENTER, "RIGHT": TA_RIGHT}

    data = []
    head = []
    for i, h in enumerate(header):
        st = ParagraphStyle(f"h{i}", parent=S["cellh"], alignment=TA_CENTER)
        head.append(Paragraph(str(h), st))
    data.append(head)

    for r in rows:
        cells = []
        for i, c in enumerate(r):
            st = ParagraphStyle(f"c{i}", parent=S["cell"], alignment=amap[align[i]])
            if font_size:
                st.fontSize = font_size
                st.leading = font_size * 1.34
            cells.append(Paragraph(str(c), st))
        data.append(cells)

    total = sum(widths)
    scale = CONTENT_W * min(1.0, max(0.4, width_frac)) / total
    t = Table(data, colWidths=[w * scale for w in widths], repeatRows=1,
              hAlign="LEFT" if width_frac >= 0.999 else "CENTER")
    style = [
        ("FONTNAME", (0, 0), (-1, -1), SONG),
        ("BACKGROUND", (0, 0), (-1, 0), HEAD_BG),
        ("LINEBELOW", (0, 0), (-1, 0), 0.7, GRID_C),
        ("GRID", (0, 0), (-1, -1), 0.45, GRID_C),
        ("TOPPADDING", (0, 0), (-1, -1), 2.3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.3),
        ("LEFTPADDING", (0, 0), (-1, -1), 3.4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3.4),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]
    if zebra:
        for i in range(1, len(data)):
            if i % 2 == 0:
                style.append(("BACKGROUND", (0, i), (-1, i), colors.HexColor("#f7f6fa")))
    t.setStyle(TableStyle(style))
    return t


def info_table(rows: Sequence[Sequence[str]], label_w: float = 3.9 * cm) -> Table:
    """首页信息表：两列网格，左列浅底。"""
    data = []
    for k, v in rows:
        data.append([Paragraph(k, ParagraphStyle("k", parent=S["cellh"], fontSize=8.5)),
                     Paragraph(v, ParagraphStyle("v", parent=S["cell"], fontSize=8.5,
                                                 leading=11.6))])
    t = Table(data, colWidths=[label_w, CONTENT_W - label_w], hAlign="LEFT")
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), LABEL_BG),
        ("GRID", (0, 0), (-1, -1), 0.45, GRID_C),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def codebox(lines: Sequence[str]) -> Table:
    """浅底代码框（复现命令），保留多空格对齐。"""
    inner = [XPreformatted(line, S["code"]) for line in lines]
    t = Table([[inner]], colWidths=[CONTENT_W], hAlign="LEFT")
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), CODE_BG),
        ("BOX", (0, 0), (-1, -1), 0.45, GRID_C),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    return t


class ReportDoc(BaseDocTemplate):
    """A4 文档：无页眉，页脚居中「名称 · 阶段 · 第 N 页」。"""

    def __init__(self, filename: str, title: str, footer: str):
        super().__init__(filename, pagesize=A4,
                         leftMargin=MARGIN_X, rightMargin=MARGIN_X,
                         topMargin=MARGIN_TOP, bottomMargin=MARGIN_BOTTOM,
                         title=title, author="第四组 · ComplaintTriage")
        self.footer = footer
        frame = Frame(MARGIN_X, MARGIN_BOTTOM, CONTENT_W,
                      PAGE_H - MARGIN_TOP - MARGIN_BOTTOM, id="body",
                      leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
        self.addPageTemplates([PageTemplate(id="main", frames=[frame],
                                            onPage=self._decorate)])

    def _decorate(self, canv, doc):
        canv.saveState()
        canv.setStrokeColor(colors.HexColor("#d9d8e2"))
        canv.setLineWidth(0.4)
        canv.line(MARGIN_X, MARGIN_BOTTOM - 11, PAGE_W - MARGIN_X, MARGIN_BOTTOM - 11)
        canv.setFont(SONG, 8)
        canv.setFillColor(colors.HexColor("#6b6b73"))
        canv.drawCentredString(PAGE_W / 2, MARGIN_BOTTOM - 21,
                               f"{self.footer}　·　第 {doc.page} 页")
        canv.restoreState()
