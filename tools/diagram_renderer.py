#!/usr/bin/env python3
"""
diagram_renderer.py — 确定性专利级黑白线条图渲染器 (300 DPI PNG)

适配场景：
  - 系统总体架构框图（3.2）：支持虚线模块分组框 (groups)、矩形/圆角矩形节点、正交/直线数据流箭头
  - 核心方法流程图（3.4）：支持标准流程形状 (rect/roundrect/parallelogram/diamond/ellipse)、条件分支标注

规范对齐（参考 F:\\study\\参考专利 5篇定稿图例）：
  - 纯白底 (#FFFFFF)、纯黑线条 (#000000)、虚线分组 (#333333)
  - 统一线宽与箭头比例，自动中文换行与字体自适应，避免文字出框与重叠
"""

from __future__ import annotations

import argparse
import json
import textwrap
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch, Polygon


def _configure_cjk_font() -> str:
    """Pick the best available CJK sans/serif font so Chinese labels never render as boxes."""
    preferred = [
        "Microsoft YaHei",
        "SimHei",
        "SimSun",
        "Noto Sans CJK SC",
        "Source Han Sans CN",
        "PingFang SC",
        "WenQuanYi Micro Hei",
        "STSong",
    ]
    available = {f.name for f in font_manager.fontManager.ttflist}
    chosen = "DejaVu Sans"
    for name in preferred:
        if name in available:
            chosen = name
            break
    plt.rcParams["font.sans-serif"] = [chosen, "DejaVu Sans"]
    plt.rcParams["axes.unicode_minus"] = False
    return chosen


def _char_width(ch: str) -> float:
    return 1.0 if ord(ch) > 127 else 0.58


def _wrap_text(text: str, max_visual_units: float) -> str:
    """Wrap text respecting CJK vs ASCII character widths without splitting English words."""
    if "\n" in text:
        out = []
        for part in text.split("\n"):
            out.extend(_wrap_text(part, max_visual_units).split("\n"))
        return "\n".join(out)

    # Tokenize into ASCII words / punctuation / single CJK chars
    import re
    tokens = re.findall(r"[A-Za-z0-9_./+-]+|\s+|.", text)
    lines: List[str] = []
    cur = ""
    cur_w = 0.0
    for tok in tokens:
        tok_w = sum(_char_width(c) for c in tok)
        if cur and cur_w + tok_w > max_visual_units:
            lines.append(cur.rstrip())
            cur = tok.lstrip()
            cur_w = sum(_char_width(c) for c in cur)
        else:
            cur += tok
            cur_w += tok_w
    if cur:
        lines.append(cur.rstrip())
    return "\n".join(lines) or text


def _auto_layout_nodes(diagram: Dict[str, Any]) -> None:
    """Assign (x, y, w, h) to nodes when explicit coordinates are omitted."""
    nodes = diagram.get("nodes", [])
    kind = diagram.get("type", "flowchart")
    direction = diagram.get("direction", "TB" if kind == "flowchart" else "LR")

    # Check if every node already has x and y
    if all("x" in n and "y" in n for n in nodes):
        for n in nodes:
            n.setdefault("w", 3.2 if direction == "TB" else 2.2)
            n.setdefault("h", 0.9 if direction == "TB" else 0.95)
        return

    # Support grid (row, col) if provided, else linear sequential
    has_grid = any("row" in n or "col" in n for n in nodes)
    if has_grid:
        for idx, n in enumerate(nodes):
            row = n.get("row", idx if direction == "TB" else 0)
            col = n.get("col", 0 if direction == "TB" else idx)
            w = n.setdefault("w", 2.6 if direction == "LR" else 3.2)
            h = n.setdefault("h", 0.9)
            n.setdefault("x", col * (w + 1.1))
            n.setdefault("y", -row * (h + 0.8))
    else:
        for idx, n in enumerate(nodes):
            if direction == "LR":
                w = n.setdefault("w", 2.3)
                h = n.setdefault("h", 1.0)
                n.setdefault("x", idx * (w + 1.0))
                n.setdefault("y", 0.0)
            else:
                w = n.setdefault("w", 4.4)
                h = n.setdefault("h", 0.95)
                n.setdefault("x", 0.0)
                n.setdefault("y", -idx * (h + 0.65))


def _draw_node(ax: plt.Axes, node: Dict[str, Any], font_size: float) -> Tuple[float, float, float, float]:
    x = float(node["x"])
    y = float(node["y"])
    w = float(node.get("w", 3.0))
    h = float(node.get("h", 0.9))
    shape = node.get("shape", "rect")
    label = str(node.get("label", node["id"]))
    lw = float(node.get("lw", 1.4))

    cx, cy = x + w / 2.0, y + h / 2.0

    if shape == "roundrect":
        patch = FancyBboxPatch(
            (x, y),
            w,
            h,
            boxstyle="round,pad=0.02,rounding_size=0.14",
            facecolor="#FFFFFF",
            edgecolor="#000000",
            linewidth=lw,
            zorder=3,
        )
        ax.add_patch(patch)
    elif shape == "parallelogram":
        skew = min(0.22, w * 0.12)
        pts = [(x + skew, y + h), (x + w + skew * 0.3, y + h), (x + w - skew, y), (x - skew * 0.3, y)]
        ax.add_patch(Polygon(pts, closed=True, facecolor="#FFFFFF", edgecolor="#000000", linewidth=lw, zorder=3))
    elif shape == "diamond":
        pts = [(cx, y + h + 0.08), (x + w + 0.12, cy), (cx, y - 0.08), (x - 0.12, cy)]
        ax.add_patch(Polygon(pts, closed=True, facecolor="#FFFFFF", edgecolor="#000000", linewidth=lw, zorder=3))
    elif shape == "ellipse":
        from matplotlib.patches import Ellipse

        ax.add_patch(Ellipse((cx, cy), w, h, facecolor="#FFFFFF", edgecolor="#000000", linewidth=lw, zorder=3))
    else:
        patch = FancyBboxPatch(
            (x, y),
            w,
            h,
            boxstyle="square,pad=0.0",
            facecolor="#FFFFFF",
            edgecolor="#000000",
            linewidth=lw,
            zorder=3,
        )
        ax.add_patch(patch)

    # Estimate visual width capacity from box width, shape, and font size
    shape_factor = 0.82 if shape in ("parallelogram", "diamond", "ellipse") else 0.94
    max_visual = max(6.0, w * 4.4 * shape_factor * (10.5 / font_size))
    wrapped = _wrap_text(label, max_visual)
    ax.text(
        cx,
        cy,
        wrapped,
        ha="center",
        va="center",
        fontsize=font_size,
        color="#000000",
        linespacing=1.25,
        zorder=4,
    )
    return (x, y, w, h)


def _anchor_points(box_a: Tuple[float, float, float, float], box_b: Tuple[float, float, float, float]) -> Tuple[Tuple[float, float], Tuple[float, float], str]:
    ax0, ay0, aw, ah = box_a
    bx0, by0, bw, bh = box_b
    acx, acy = ax0 + aw / 2.0, ay0 + ah / 2.0
    bcx, bcy = bx0 + bw / 2.0, by0 + bh / 2.0

    dx = bcx - acx
    dy = bcy - acy
    if abs(dx) > abs(dy) * 1.15:
        if dx >= 0:
            return (ax0 + aw, acy), (bx0, bcy), "H"
        return (ax0, acy), (bx0 + bw, bcy), "H"
    else:
        if dy <= 0:
            return (acx, ay0), (bcx, by0 + bh), "V"
        return (acx, ay0 + ah), (bcx, by0), "V"


def _draw_edge(
    ax: plt.Axes,
    box_a: Tuple[float, float, float, float],
    box_b: Tuple[float, float, float, float],
    edge: Dict[str, Any],
    font_size: float,
) -> None:
    p1, p2, orient = _anchor_points(box_a, box_b)
    style = edge.get("style", "solid")
    ls = "--" if style == "dashed" else "-"
    ortho = edge.get("ortho", True)

    # Use orthogonal polyline if nodes are offset in both axes
    if ortho and abs(p1[0] - p2[0]) > 0.08 and abs(p1[1] - p2[1]) > 0.08:
        if orient == "V":
            mid_y = (p1[1] + p2[1]) / 2.0
            xs = [p1[0], p1[0], p2[0], p2[0]]
            ys = [p1[1], mid_y, mid_y, p2[1]]
            ax.plot(xs[:-1], ys[:-1], color="#000000", linewidth=1.2, linestyle=ls, zorder=2)
            arrow = FancyArrowPatch(
                (xs[-2], ys[-2]),
                (xs[-1], ys[-1]),
                arrowstyle="-|>,head_length=6,head_width=3.5",
                color="#000000",
                linewidth=1.2,
                linestyle=ls,
                zorder=2,
            )
            ax.add_patch(arrow)
            lbl_pos = ((p1[0] + p2[0]) / 2.0, mid_y + 0.12)
        else:
            mid_x = (p1[0] + p2[0]) / 2.0
            xs = [p1[0], mid_x, mid_x, p2[0]]
            ys = [p1[1], p1[1], p2[1], p2[1]]
            ax.plot(xs[:-1], ys[:-1], color="#000000", linewidth=1.2, linestyle=ls, zorder=2)
            arrow = FancyArrowPatch(
                (xs[-2], ys[-2]),
                (xs[-1], ys[-1]),
                arrowstyle="-|>,head_length=6,head_width=3.5",
                color="#000000",
                linewidth=1.2,
                linestyle=ls,
                zorder=2,
            )
            ax.add_patch(arrow)
            lbl_pos = (mid_x, (p1[1] + p2[1]) / 2.0 + 0.12)
    else:
        arrow = FancyArrowPatch(
            p1,
            p2,
            arrowstyle="-|>,head_length=6,head_width=3.5",
            color="#000000",
            linewidth=1.2,
            linestyle=ls,
            zorder=2,
        )
        ax.add_patch(arrow)
        lbl_pos = ((p1[0] + p2[0]) / 2.0 + (0.15 if orient == "V" else 0.0), (p1[1] + p2[1]) / 2.0 + (0.12 if orient == "H" else 0.0))

    label = edge.get("label", "").strip()
    if label:
        ax.text(
            lbl_pos[0],
            lbl_pos[1],
            label,
            ha="center",
            va="center",
            fontsize=max(8.5, font_size - 1.0),
            color="#000000",
            bbox=dict(boxstyle="square,pad=0.12", facecolor="#FFFFFF", edgecolor="none"),
            zorder=5,
        )


def render_diagram(diagram: Dict[str, Any], out_dir: Path) -> Path:
    _configure_cjk_font()
    _auto_layout_nodes(diagram)

    nodes = diagram.get("nodes", [])
    edges = diagram.get("edges", [])
    groups = diagram.get("groups", [])
    font_size = float(diagram.get("font_size", 10.5))

    min_x = min(float(n["x"]) for n in nodes)
    min_y = min(float(n["y"]) for n in nodes)
    max_x = max(float(n["x"]) + float(n.get("w", 3.0)) for n in nodes)
    max_y = max(float(n["y"]) + float(n.get("h", 0.9)) for n in nodes)

    pad_x = 0.75
    pad_y = 0.85 if groups else 0.55
    fig_w = max(5.2, (max_x - min_x + 2 * pad_x) * 0.92)
    fig_h = max(3.6, (max_y - min_y + 2 * pad_y) * 0.92)

    fig, ax = plt.subplots(figsize=(fig_w, fig_h), dpi=300)
    fig.patch.set_facecolor("#FFFFFF")
    ax.set_facecolor("#FFFFFF")

    boxes: Dict[str, Tuple[float, float, float, float]] = {}
    for n in nodes:
        boxes[n["id"]] = _draw_node(ax, n, font_size)

    # Draw dashed grouping boxes around member nodes
    for g in groups:
        members = [boxes[nid] for nid in g.get("nodes", []) if nid in boxes]
        if not members:
            continue
        gx0 = min(b[0] for b in members) - 0.30
        gy0 = min(b[1] for b in members) - 0.30
        gx1 = max(b[0] + b[2] for b in members) + 0.30
        gy1 = max(b[1] + b[3] for b in members) + 0.45
        g_patch = FancyBboxPatch(
            (gx0, gy0),
            gx1 - gx0,
            gy1 - gy0,
            boxstyle="square,pad=0.0",
            facecolor="none",
            edgecolor="#333333",
            linewidth=1.1,
            linestyle="--",
            zorder=1,
        )
        ax.add_patch(g_patch)
        glabel = g.get("label", "").strip()
        if glabel:
            pos = g.get("label_pos", "top")
            ly = gy1 - 0.08 if pos == "top" else gy0 - 0.22
            va = "top" if pos == "top" else "top"
            ax.text(
                (gx0 + gx1) / 2.0,
                ly,
                glabel,
                ha="center",
                va=va,
                fontsize=max(9.0, font_size - 0.5),
                fontweight="bold",
                color="#000000",
                bbox=dict(boxstyle="square,pad=0.12", facecolor="#FFFFFF", edgecolor="none"),
                zorder=4,
            )

    for e in edges:
        src, dst = e.get("from"), e.get("to")
        if src in boxes and dst in boxes:
            _draw_edge(ax, boxes[src], boxes[dst], e, font_size)

    ax.set_xlim(min_x - pad_x, max_x + pad_x)
    ax.set_ylim(min_y - pad_y, max_y + pad_y)
    ax.axis("off")

    out_dir.mkdir(parents=True, exist_ok=True)
    fname = diagram.get("filename") or f"{diagram.get('id', 'diagram')}.png"
    out_path = out_dir / fname
    plt.savefig(out_path, dpi=300, bbox_inches="tight", facecolor="#FFFFFF", pad_inches=0.15)
    plt.close(fig)
    return out_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Render CNIPA-style patent PNG diagrams from JSON spec")
    parser.add_argument("--spec", required=True, help="Path to diagram_spec.json")
    parser.add_argument("--out-dir", required=True, help="Output directory for PNG images")
    args = parser.parse_args()

    spec = json.loads(Path(args.spec).read_text(encoding="utf-8-sig"))
    diagrams = spec.get("diagrams") if isinstance(spec, dict) and "diagrams" in spec else ([spec] if isinstance(spec, dict) else spec)
    out_dir = Path(args.out_dir)

    rendered: List[str] = []
    for d in diagrams:
        p = render_diagram(d, out_dir)
        rendered.append(str(p))
        print(f"Rendered: {p}")

    if not rendered:
        print("No diagrams found in spec.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    import sys
    raise SystemExit(main())
