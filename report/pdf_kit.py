# -*- coding: utf-8 -*-
"""报告排版工具箱：中文字体、段落样式、表格、图注、页眉页脚。

排版约定（与阶段一保持一致，便于合并为期末报告）：
  * 正文 STSong-Light 10 pt / 行距 14.5 pt，首行缩进 2 字符（20 pt）；
  * wordWrap='CJK'：中文逐字断行，避免 reportlab 按空格断词留下的行尾空洞；
  * 表格统一铺满 16.8 cm 版心，单元格 8 pt，表头浅灰底；
  * 图注在图下方，字号 8.5 pt，居中。
"""
from __future__ import annotations

from typing import Sequence

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.platypus import (BaseDocTemplate, Frame, KeepTogether, PageTemplate,
                                Paragraph, Spacer, Table, TableStyle)

CN = "STSong-Light"
pdfmetrics.registerFont(UnicodeCIDFont(CN))

PAGE_W, PAGE_H = A4
MARGIN_X = 2.2 * cm
MARGIN_TOP = 2.0 * cm
MARGIN_BOTTOM = 2.0 * cm
CONTENT_W = PAGE_W - 2 * MARGIN_X  # 16.8 cm

ACCENT = colors.HexColor("#3b6ea5")
RULE = colors.HexColor("#c9c6bd")
HEAD_BG = colors.HexColor("#eeede7")
ZEBRA = colors.HexColor("#f7f6f1")

S = {
    "title": ParagraphStyle("title", fontName=CN, fontSize=19, leading=25,
                            alignment=TA_LEFT, textColor=colors.HexColor("#1f2a37"),
                            spaceAfter=3, wordWrap="CJK"),
    "subtitle": ParagraphStyle("subtitle", fontName=CN, fontSize=11.5, leading=16,
                               textColor=colors.HexColor("#5a5a52"), spaceAfter=10,
                               wordWrap="CJK"),
    "h1": ParagraphStyle("h1", fontName=CN, fontSize=13, leading=18, spaceBefore=10,
                         spaceAfter=5, textColor=colors.HexColor("#1f2a37"), wordWrap="CJK",
                         keepWithNext=1),
    "h2": ParagraphStyle("h2", fontName=CN, fontSize=10.8, leading=15, spaceBefore=7,
                         spaceAfter=3, textColor=colors.HexColor("#2c3e50"), wordWrap="CJK",
                         keepWithNext=1),
    "body": ParagraphStyle("body", fontName=CN, fontSize=10, leading=14.5,
                           alignment=TA_JUSTIFY, spaceAfter=4, firstLineIndent=20,
                           wordWrap="CJK"),
    "body0": ParagraphStyle("body0", parent=None, fontName=CN, fontSize=10, leading=14.5,
                            alignment=TA_JUSTIFY, spaceAfter=4, wordWrap="CJK"),
    "bullet": ParagraphStyle("bullet", fontName=CN, fontSize=9.6, leading=14,
                             alignment=TA_JUSTIFY, leftIndent=14, bulletIndent=2,
                             spaceAfter=2.5, wordWrap="CJK"),
    "caption": ParagraphStyle("caption", fontName=CN, fontSize=8.5, leading=11.5,
                              alignment=TA_CENTER, textColor=colors.HexColor("#555550"),
                              spaceBefore=2, spaceAfter=6, wordWrap="CJK"),
    "cell": ParagraphStyle("cell", fontName=CN, fontSize=8, leading=10.6, wordWrap="CJK"),
    "cellb": ParagraphStyle("cellb", fontName=CN, fontSize=8, leading=10.6, wordWrap="CJK",
                            textColor=colors.white),
    "cellh": ParagraphStyle("cellh", fontName=CN, fontSize=8, leading=10.6, wordWrap="CJK",
                            textColor=colors.HexColor("#1f2a37")),
    "small": ParagraphStyle("small", fontName=CN, fontSize=8.6, leading=12,
                            alignment=TA_JUSTIFY, spaceAfter=3, wordWrap="CJK"),
    "code": ParagraphStyle("code", fontName=CN, fontSize=8.4, leading=12.4,
                           textColor=colors.HexColor("#2b2b28"), wordWrap="CJK",
                           leftIndent=10, spaceAfter=1.5),
    "ref": ParagraphStyle("ref", fontName=CN, fontSize=8.4, leading=11.2,
                          leftIndent=17, firstLineIndent=-17, spaceAfter=2.5, wordWrap="CJK"),
    "meta": ParagraphStyle("meta", fontName=CN, fontSize=8.6, leading=12, wordWrap="CJK"),
}

S["h1k"] = ParagraphStyle("h1k", parent=S["h1"], keepWithNext=1)
S["h2k"] = ParagraphStyle("h2k", parent=S["h2"], keepWithNext=1)


def P(text: str, style: str = "body") -> Paragraph:
    """段落工厂：去掉 Markdown 反引号（reportlab 不解析），保留纯文本。"""
    return Paragraph(text.replace("`", ""), S[style])


def table(header: Sequence[str], rows: Sequence[Sequence[str]],
          widths: Sequence[float], *, align: Sequence[str] | None = None,
          font_size: float | None = None, zebra: bool = True,
          header_bg=HEAD_BG, text_color=None, width_frac: float = 1.0) -> Table:
    """构造统一风格的三线表。

    默认铺满 16.8 cm 版心；纯数值的窄表传 width_frac<1 收窄并居中，
    避免三五列的数字被拉开到版心两端、显得空。
    """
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
                st.leading = font_size * 1.32
            cells.append(Paragraph(str(c), st))
        data.append(cells)

    total = sum(widths)
    scale = CONTENT_W * min(1.0, max(0.4, width_frac)) / total
    t = Table(data, colWidths=[w * scale for w in widths], repeatRows=1,
              hAlign="LEFT" if width_frac >= 0.999 else "CENTER")
    style = [
        ("FONTNAME", (0, 0), (-1, -1), CN),
        ("BACKGROUND", (0, 0), (-1, 0), header_bg),
        ("TOPPADDING", (0, 0), (-1, -1), 2.4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.4),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LINEABOVE", (0, 0), (-1, 0), 0.9, ACCENT),
        ("LINEBELOW", (0, 0), (-1, 0), 0.5, ACCENT),
        ("LINEBELOW", (0, -1), (-1, -1), 0.9, ACCENT),
    ]
    if zebra:
        for i in range(1, len(data)):
            if i % 2 == 0:
                style.append(("BACKGROUND", (0, i), (-1, i), ZEBRA))
    t.setStyle(TableStyle(style))
    return t


def caption(text: str) -> Paragraph:
    """图注/表注：去掉 Markdown 反引号（reportlab 不解析标记）。"""
    return Paragraph(text.replace("`", ""), S["caption"])


class ReportDoc(BaseDocTemplate):
    """带页眉页脚的 A4 文档模板。"""

    def __init__(self, filename: str, title: str, running_head: str):
        super().__init__(filename, pagesize=A4,
                         leftMargin=MARGIN_X, rightMargin=MARGIN_X,
                         topMargin=MARGIN_TOP, bottomMargin=MARGIN_BOTTOM,
                         title=title, author="第四组 · ComplaintTriage")
        self.running_head = running_head
        frame = Frame(MARGIN_X, MARGIN_BOTTOM, CONTENT_W,
                      PAGE_H - MARGIN_TOP - MARGIN_BOTTOM, id="body",
                      leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
        self.addPageTemplates([PageTemplate(id="main", frames=[frame],
                                            onPage=self._decorate)])

    def _decorate(self, canv, doc):
        canv.saveState()
        canv.setFont(CN, 7.6)
        canv.setFillColor(colors.HexColor("#8a8a82"))
        canv.drawString(MARGIN_X, PAGE_H - MARGIN_TOP + 12, self.running_head)
        canv.drawRightString(PAGE_W - MARGIN_X, PAGE_H - MARGIN_TOP + 12, "第 %d 页" % doc.page)
        canv.setStrokeColor(RULE)
        canv.setLineWidth(0.4)
        canv.line(MARGIN_X, PAGE_H - MARGIN_TOP + 8, PAGE_W - MARGIN_X, PAGE_H - MARGIN_TOP + 8)
        canv.restoreState()
