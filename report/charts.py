# -*- coding: utf-8 -*-
"""用 reportlab 的矢量图元直接绘制报告图表（不依赖 matplotlib，保证可复现）。

所有函数返回 reportlab.graphics.shapes.Drawing，可直接作为 flowable 放入文档。
配色统一为低饱和的蓝/橙双色系，灰度打印仍可区分（蓝→深灰、橙→中灰）。
"""
from __future__ import annotations

import math
from typing import List, Sequence, Tuple

from reportlab.graphics.shapes import Drawing, Line, Rect, String
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont

CN = "STSong-Light"
try:
    pdfmetrics.registerFont(UnicodeCIDFont(CN))
except Exception:
    pass

BLUE = colors.HexColor("#3b6ea5")
ORANGE = colors.HexColor("#d08a3e")
GREY = colors.HexColor("#9a9a94")
LIGHT = colors.HexColor("#e8e6df")
INK = colors.HexColor("#333333")


def _axis(d: Drawing, x0: float, y0: float, w: float, h: float,
          ymax: float, yticks: Sequence[float], fmt=lambda v: f"{v:g}",
          grid: bool = True, ymin: float = 0.0) -> None:
    span = (ymax - ymin) or 1.0
    if grid:
        for t in yticks:
            y = y0 + h * (t - ymin) / span
            d.add(Line(x0, y, x0 + w, y, strokeColor=LIGHT, strokeWidth=0.5))
            d.add(String(x0 - 4, y - 2.5, fmt(t), fontName=CN, fontSize=6,
                         fillColor=GREY, textAnchor="end"))
    d.add(Line(x0, y0, x0, y0 + h, strokeColor=GREY, strokeWidth=0.6))
    d.add(Line(x0, y0, x0 + w, y0, strokeColor=GREY, strokeWidth=0.6))


def grouped_hbar(labels: Sequence[str], series: Sequence[Tuple[str, Sequence[float], colors.Color]],
                 width: float = 460, row_h: float = 15, left: float = 92,
                 xmax: float = 0.85, value_fmt: str = "{:.0f}%") -> Drawing:
    """水平分组条形图（类别名较长时比竖版更省空间）。"""
    n = len(labels)
    height = row_h * n + 26
    d = Drawing(width, height)
    plot_w = width - left - 30
    top = height - 12
    for i, lb in enumerate(labels):
        y = top - row_h * (i + 1) + 3
        d.add(String(left - 6, y + 3, lb, fontName=CN, fontSize=7, fillColor=INK,
                     textAnchor="end"))
        bars = len(series)
        bh = (row_h - 5) / bars
        for k, (_, vals, col) in enumerate(series):
            v = vals[i]
            bw = plot_w * min(v, xmax) / xmax
            d.add(Rect(left, y + k * bh, bw, bh - 0.8, fillColor=col, strokeColor=None))
            d.add(String(left + bw + 3, y + k * bh + 0.8, value_fmt.format(v * 100),
                         fontName=CN, fontSize=6, fillColor=INK))
    # x 轴
    d.add(Line(left, top - row_h * n, left + plot_w, top - row_h * n,
               strokeColor=GREY, strokeWidth=0.6))
    for t in (0, 0.2, 0.4, 0.6, 0.8):
        if t > xmax:
            continue
        x = left + plot_w * t / xmax
        d.add(Line(x, top - row_h * n, x, top - row_h * n + 2, strokeColor=GREY, strokeWidth=0.6))
        d.add(String(x, top - row_h * n - 8, f"{t*100:.0f}%", fontName=CN, fontSize=6,
                     fillColor=GREY, textAnchor="middle"))
    # 图例
    lx = left
    for name, _, col in series:
        d.add(Rect(lx, height - 7, 7, 4, fillColor=col, strokeColor=None))
        d.add(String(lx + 10, height - 8, name, fontName=CN, fontSize=6.5, fillColor=INK))
        lx += 14 + len(name) * 6.2
    return d


def vbar(labels: Sequence[str], values: Sequence[float], width: float = 460,
         height: float = 150, left: float = 34, bottom: int = 30,
         ymax: float | None = None, color=BLUE, value_fmt: str = "{:.0f}%",
         rotate_labels: bool = False) -> Drawing:
    """单系列竖版条形图，用于"叙述可得率 by product"。"""
    d = Drawing(width, height)
    plot_w = width - left - 12
    plot_h = height - bottom - 14
    if ymax is None:
        top = max(values) * 1.18
        ymax = 20 * math.ceil(top / 20)  # 统一到 20 的整数倍，刻度好读
    step = ymax / 4 if ymax > 40 else ymax / 2
    ticks = [step * i for i in range(int(ymax / step) + 1)]
    _axis(d, left, bottom, plot_w, plot_h, ymax, ticks, fmt=lambda v: f"{v:.0f}%")
    n = len(values)
    slot = plot_w / n
    bw = slot * 0.62
    for i, (lb, v) in enumerate(zip(labels, values)):
        x = left + slot * i + (slot - bw) / 2
        bh = plot_h * v / ymax
        d.add(Rect(x, bottom, bw, bh, fillColor=color, strokeColor=None))
        d.add(String(x + bw / 2, bottom + bh + 3, value_fmt.format(v), fontName=CN,
                     fontSize=6, fillColor=INK, textAnchor="middle"))
        d.add(String(x + bw / 2, bottom - 10, lb, fontName=CN, fontSize=5.8,
                     fillColor=INK, textAnchor="middle"))
    return d


def grouped_vbar(labels: Sequence[str], series: Sequence[Tuple[str, Sequence[float], colors.Color]],
                 width: float = 460, height: float = 150, left: float = 34, bottom: int = 34,
                 ymax: float | None = None) -> Drawing:
    """分组竖版条形图，用于基线对比（准确率 vs 宏 F1）。"""
    d = Drawing(width, height)
    plot_w = width - left - 12
    plot_h = height - bottom - 14
    allv = [v for _, vals, _ in series for v in vals]
    if ymax is None:
        ymax = 0.2 * math.ceil(max(allv) * 1.15 / 0.2)  # 统一到 20% 的整数倍
    step = ymax / 4
    ticks = [step * i for i in range(int(ymax / step) + 1)]
    _axis(d, left, bottom, plot_w, plot_h, ymax, ticks, fmt=lambda v: f"{v*100:.0f}%")
    n = len(labels)
    slot = plot_w / n
    bars = len(series)
    bw = slot * 0.7 / bars
    for i, lb in enumerate(labels):
        for k, (_, vals, col) in enumerate(series):
            x = left + slot * i + slot * 0.15 + k * bw
            v = vals[i]
            bh = plot_h * v / ymax
            d.add(Rect(x, bottom, bw - 1, bh, fillColor=col, strokeColor=None))
            d.add(String(x + (bw - 1) / 2, bottom + bh + 3, f"{v*100:.1f}", fontName=CN,
                         fontSize=5.8, fillColor=INK, textAnchor="middle"))
        d.add(String(left + slot * i + slot / 2, bottom - 10, lb, fontName=CN, fontSize=6.2,
                     fillColor=INK, textAnchor="middle"))
    lx = left
    for name, _, col in series:
        d.add(Rect(lx, height - 8, 7, 4, fillColor=col, strokeColor=None))
        d.add(String(lx + 10, height - 9, name, fontName=CN, fontSize=6.5, fillColor=INK))
        lx += 14 + len(name) * 6.4
    return d


def line_months(months: Sequence[str], values: Sequence[float], width: float = 460,
                height: float = 140, left: float = 40, bottom: int = 24,
                splits: Sequence[Tuple[int, int, str, colors.Color]] = ()) -> Drawing:
    """月度体量折线图；splits 给出 (起, 止, 名称, 底色) 的划分着色带。"""
    d = Drawing(width, height)
    plot_w = width - left - 12
    plot_h = height - bottom - 12
    ymax = max(values) * 1.15 or 1
    _axis(d, left, bottom, plot_w, plot_h, ymax,
          [0, ymax / 2, ymax], fmt=lambda v: f"{v:.0f}")

    for i0, i1, name, col in splits:
        x0 = left + plot_w * i0 / max(1, len(months) - 1)
        x1 = left + plot_w * i1 / max(1, len(months) - 1)
        d.add(Rect(x0, bottom, max(1, x1 - x0), plot_h, fillColor=col, strokeColor=None))
        d.add(String((x0 + x1) / 2, bottom + plot_h - 9, name, fontName=CN, fontSize=6,
                     fillColor=GREY, textAnchor="middle"))

    pts: List[Tuple[float, float]] = []
    for i, v in enumerate(values):
        x = left + plot_w * i / max(1, len(months) - 1)
        y = bottom + plot_h * v / ymax
        pts.append((x, y))
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        d.add(Line(x0, y0, x1, y1, strokeColor=BLUE, strokeWidth=1.0))
    # 年份刻度
    last_year = None
    for i, m in enumerate(months):
        yr = m[:4]
        if yr != last_year and m[5:7] in ("01", "03"):
            x = left + plot_w * i / max(1, len(months) - 1)
            d.add(Line(x, bottom, x, bottom - 2, strokeColor=GREY, strokeWidth=0.6))
            d.add(String(x, bottom - 9, yr, fontName=CN, fontSize=6, fillColor=GREY,
                         textAnchor="middle"))
            last_year = yr
    return d


def multi_line(xs: Sequence[float], series: Sequence[Tuple[str, Sequence[float], colors.Color]],
               width: float = 460, height: float = 150, left: float = 40, bottom: int = 28,
               ymin: float = 0.0, ymax: float | None = None, yfmt: str = "{:.0f}%",
               yscale: float = 100.0,
               xlabels: Sequence[str] | None = None, xfmt: str = "{:g}",
               markers: bool = True, vlines: Sequence[Tuple[float, str]] = ()) -> Drawing:
    """多系列折线：学习曲线、弃权门限曲线、校准曲线共用。

    xs 为各点横坐标（数值），xlabels 给出刻度文字；y 值按 0–1 的比例传入，
    刻度文字由 yfmt 乘以 100 后格式化（默认 "{:.0f}%"）。
    """
    d = Drawing(width, height)
    plot_w = width - left - 14
    plot_h = height - bottom - 12
    allv = [v for _, vals, _ in series for v in vals]
    if ymax is None:
        hi = max(allv) if allv else 1.0
        ymax = 0.2 * math.ceil(hi * 1.12 / 0.2) if hi > 0.5 else 1.0
    step = (ymax - ymin) / 4
    ticks = [ymin + step * i for i in range(5)]
    _axis(d, left, bottom, plot_w, plot_h, ymax, ticks,
          fmt=lambda v: yfmt.format(v * yscale), grid=True, ymin=ymin)
    lo, hi = min(xs), max(xs)
    span = (hi - lo) or 1.0

    def px(x):
        return left + plot_w * (x - lo) / span

    for name, vals, col in series:
        pts = [(px(x), bottom + plot_h * (v - ymin) / (ymax - ymin)) for x, v in zip(xs, vals)]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            d.add(Line(x0, y0, x1, y1, strokeColor=col, strokeWidth=1.1))
        if markers:
            for (x, y), v in zip(pts, vals):
                d.add(Rect(x - 1.6, y - 1.6, 3.2, 3.2, fillColor=col, strokeColor=None))
    if xlabels:
        n = len(xs)
        for i, lb in enumerate(xlabels):
            if n == 1:
                x = left + plot_w / 2
            else:
                x = px(xs[i])
            d.add(String(x, bottom - 9, lb, fontName=CN, fontSize=6, fillColor=GREY,
                         textAnchor="middle"))
    for xv, label in vlines:
        x = px(xv)
        d.add(Line(x, bottom, x, bottom + plot_h, strokeColor=INK, strokeWidth=0.55,
                   strokeDashArray=[2.2, 2.2]))
        if label:
            d.add(String(x + 4, bottom + 4, label, fontName=CN, fontSize=5.6,
                         fillColor=GREY))
    lx = left + 4
    for name, _, col in series:
        d.add(Line(lx, height - 6, lx + 10, height - 6, strokeColor=col, strokeWidth=1.4))
        d.add(String(lx + 14, height - 8, name, fontName=CN, fontSize=6.4, fillColor=INK))
        lx += 20 + len(name) * 6.4
    return d


def heatmap(labels: Sequence[str], mat: Sequence[Sequence[float]],
            side: float = 300, width: float | None = None, show: float = 0.02) -> Drawing:
    """混淆矩阵热力图：行=真实，列=预测，按行归一化后上色。

    画布宽度按内容自适应（左标签栏 + 矩阵 + 右侧留白），避免右侧大片空框；
    对角线（召回率）始终标数，非对角线只在占比超过 show 时标数。
    """
    n = len(labels)
    left, top_pad = 74, 24
    cell = side / n
    width = width or (left + side + 16)
    d = Drawing(width, side + top_pad + 28)
    for i in range(n):
        row_sum = sum(mat[i]) or 1
        for j in range(n):
            share = mat[i][j] / row_sum
            x = left + j * cell
            y = top_pad + (n - 1 - i) * cell
            if i == j:
                # 对角线：蓝色，下限 0.30 保证小类也看得见
                col = colors.Color(0.23, 0.43, 0.65, alpha=min(0.96, 0.30 + 0.8 * share))
            else:
                col = colors.Color(0.82, 0.54, 0.24, alpha=min(0.92, 0.04 + share * 2.4))
            d.add(Rect(x, y, cell - 1.4, cell - 1.4, fillColor=col, strokeColor=None))
            if share >= show or i == j:
                strong = (0.30 + 0.8 * share) if i == j else (0.04 + share * 2.4)
                ink = colors.white if strong > 0.62 else INK
                d.add(String(x + (cell - 1.4) / 2, y + (cell - 1.4) / 2 - 2.4,
                             f"{share * 100:.0f}", fontName=CN, fontSize=6,
                             fillColor=ink, textAnchor="middle"))
    for i, lb in enumerate(labels):
        y = top_pad + (n - 1 - i) * cell + cell / 2 - 2.4
        d.add(String(left - 5, y, lb, fontName=CN, fontSize=6.3, fillColor=INK,
                     textAnchor="end"))
        x = left + i * cell + cell / 2
        d.add(String(x, top_pad + n * cell + 5, lb, fontName=CN, fontSize=6.3,
                     fillColor=INK, textAnchor="middle"))
    d.add(String(left - 5, top_pad + n * cell + 13, "真实↓ / 预测→", fontName=CN,
                 fontSize=6, fillColor=GREY, textAnchor="end"))
    return d


def _box(d: Drawing, x: float, y: float, w: float, h: float, title: str,
         sub: str = "", fill=colors.white, stroke=BLUE, fs: float = 6.6,
         dashed: bool = False) -> None:
    d.add(Rect(x, y, w, h, fillColor=fill, strokeColor=stroke, strokeWidth=0.8,
               strokeDashArray=[2, 2] if dashed else None))
    d.add(String(x + w / 2, y + h - 10.0, title, fontName=CN, fontSize=fs,
                 fillColor=INK, textAnchor="middle"))
    if sub:
        for i, line in enumerate(sub.split("\n")):
            d.add(String(x + w / 2, y + h - 21.3 - i * 8.6, line, fontName=CN,
                         fontSize=fs - 1.1, fillColor=GREY, textAnchor="middle"))


def _arrow(d: Drawing, x0: float, y0: float, x1: float, y1: float,
           color=GREY, dashed: bool = False) -> None:
    d.add(Line(x0, y0, x1, y1, strokeColor=color, strokeWidth=0.7,
               strokeDashArray=[2, 2] if dashed else None))
    ax, ay = (x0 + x1) / 2, (y0 + y1) / 2
    if abs(y1 - y0) > abs(x1 - x0):
        s = 1 if y1 > y0 else -1
        d.add(Line(x1 - 2.4, y1 - 3.2 * s, x1, y1, strokeColor=color, strokeWidth=0.7))
        d.add(Line(x1 + 2.4, y1 - 3.2 * s, x1, y1, strokeColor=color, strokeWidth=0.7))


def arch_diagram(width: float = 468, height: float = 272) -> Drawing:
    """端到端架构图：入口 → 校验 → 预处理 → 模型 → 路由 → 三个出口。"""
    d = Drawing(width, height)
    W = width
    bw = (W - 16 - 2 * 8) / 3
    cx = [8 + i * (bw + 8) + bw / 2 for i in range(3)]

    # 第一层：调用方
    for i, (t, s_) in enumerate([("Web 表单", "消费者/坐席填写"),
                                 ("工单系统适配器", "批量导入"),
                                 ("CLI / 脚本", "离线回放")]):
        _box(d, 8 + i * (bw + 8), 214, bw, 40, t, s_, fill=colors.HexColor("#f2f4f7"))
        _arrow(d, cx[i], 214, cx[i], 204)

    # 汇流母线：三个入口都走同一个 HTTP 端点
    d.add(Line(cx[0], 204, cx[2], 204, strokeColor=GREY, strokeWidth=0.7))
    _arrow(d, cx[0], 204, cx[0], 196)

    # 第二层：入口与校验
    _box(d, 8, 154, 200, 42, "HTTP 入口（标准库 http.server）",
         "/triage  /health  /model\n1 MB 上限 · JSON 必填 · 请求 id", fs=6.9)
    _box(d, 244, 154, W - 252, 42, "输入校验（6 条规则，最前置）",
         "长度 40–20,000 · 控制字符 ≤1%\nASCII 字母 ≥55% · 实词 ≥6", fs=6.9)
    _arrow(d, 208, 175, 244, 175)

    # 第三层：处理
    cw = (W - 16 - 2 * 6) / 3
    _box(d, 8, 100, cw, 40, "清洗与分词", "去 URL / 占位符\n小写 · 停用词", fs=6.9)
    _box(d, 8 + cw + 6, 100, cw, 40, "TF-IDF（冻结）", "20,000 维 · bigram\n只在 train 拟合", fs=6.9)
    _box(d, 8 + 2 * (cw + 6), 100, cw, 40, "线性 SVM", "10 类 · balanced\nsoftmax(2z)→伪概率", fs=6.9)
    _arrow(d, 108, 154, 8 + cw / 2, 140)
    _arrow(d, 8 + cw + 3, 120, 8 + cw + 9, 120)
    _arrow(d, 8 + 2 * cw + 9, 120, 8 + 2 * cw + 15, 120)

    # 第四层：路由
    _box(d, 8, 50, 244, 42, "三段式路由（门限由 dev 期望代价最小化选定）",
         "τ_auto = 0.50　τ_review = 0.20\nother 类与短叙述强制转人工", fs=6.9,
         fill=colors.HexColor("#eef2f6"))
    _box(d, 262, 50, W - 270, 42, "输出与解释",
         "队列 · top-3 · 加性权重解释\n理由码 · 审计日志", fs=6.9)
    _arrow(d, 8 + 2.5 * cw, 100, 130, 92)
    _arrow(d, 252, 71, 262, 71)

    # 第五层：出口（先汇流再分配，避免三条长斜线穿过输出框）
    ew = (W - 16 - 2 * 8) / 3
    ecx = [8 + i * (ew + 8) + ew / 2 for i in range(3)]
    outs = [("自动派单", "对应产品队列\n占比见 §6", colors.HexColor("#e7efe7")),
            ("人工复核台", "带建议标签\n复核后回写", colors.HexColor("#f6efe2")),
            ("专家分诊台", "不给建议\n从零判断", colors.HexColor("#f2eeee"))]
    for i, (t, s_, fc) in enumerate(outs):
        _box(d, 8 + i * (ew + 8), 4, ew, 34, t, s_, fill=fc, fs=6.9)
    d.add(Line(45, 46, ecx[2], 46, strokeColor=GREY, strokeWidth=0.7))
    for x in (45, 130, 240):
        d.add(Line(x, 50, x, 46, strokeColor=GREY, strokeWidth=0.7))
    for x in ecx:
        _arrow(d, x, 46, x, 38)
    return d
