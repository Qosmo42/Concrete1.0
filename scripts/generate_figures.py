#!/usr/bin/env python3
"""Generate publication-quality SVG figures from data/*.csv.

Zero external dependencies (Python standard library only).
Reads structured CSV files from ../data/ and writes crisp vector figures to ../assets/figures/.
"""

from __future__ import annotations

import csv
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
OUT_DIR = ROOT / "assets" / "figures"

FONT_SANS = '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
FONT_MONO = '"SFMono-Regular", Menlo, Monaco, Consolas, "Liberation Mono", monospace'

# Cohesive editorial color palette
BG = "#FFFFFF"
BORDER = "#E2E8F0"
INK = "#0F172A"
INK_SEC = "#475569"
INK_MUTED = "#94A3B8"
GRID = "#E2E8F0"
GRID_LIGHT = "#F1F5F9"

TEAL = "#0D9488"
TEAL_SOFT = "#CCFBF1"
TEAL_DARK = "#115E59"

BLUE = "#2563EB"
BLUE_SOFT = "#EFF6FF"
BLUE_BORDER = "#93C5FD"

ROSE = "#E11D48"
ROSE_SOFT = "#FFE4E6"
ROSE_DARK = "#9F1239"

AMBER = "#D97706"
AMBER_SOFT = "#FEF3C7"
AMBER_DARK = "#92400E"

VIOLET = "#7C3AED"
VIOLET_SOFT = "#EDE9FE"

SLATE = "#64748B"
SLATE_SOFT = "#F1F5F9"


def read_csv(name: str) -> list[dict[str, str]]:
    with (DATA_DIR / name).open("r", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def svg_header(width: int, height: int, title: str, subtitle: str) -> list[str]:
    return [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}" role="img" aria-label="{escape(title)}">',
        "<defs>",
        "  <style>",
        f"    .sans {{ font-family: {FONT_SANS}; }}",
        f"    .mono {{ font-family: {FONT_MONO}; }}",
        "  </style>",
        '  <pattern id="hatch-rose" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">',
        f'    <rect width="6" height="6" fill="{ROSE_SOFT}"/>',
        f'    <line x1="0" y1="0" x2="0" y2="6" stroke="{ROSE}" stroke-width="1.6" stroke-opacity="0.55"/>',
        "  </pattern>",
        "</defs>",
        f'<rect x="0.5" y="0.5" width="{width - 1}" height="{height - 1}" rx="12" fill="{BG}" stroke="{BORDER}"/>',
        f'<text x="32" y="38" class="sans" font-size="18" font-weight="700" fill="{INK}">{escape(title)}</text>',
        f'<text x="32" y="59" class="sans" font-size="12.5" fill="{INK_SEC}">{escape(subtitle)}</text>',
        f'<line x1="32" y1="74" x2="{width - 32}" y2="74" stroke="{GRID_LIGHT}" stroke-width="1"/>',
    ]


def svg_footer(width: int, height: int, note: str) -> list[str]:
    return [
        f'<text x="32" y="{height - 16}" class="sans" font-size="11" fill="{INK_MUTED}">{escape(note)}</text>',
        f'<text x="{width - 32}" y="{height - 16}" text-anchor="end" class="mono" font-size="10.5" fill="{INK_MUTED}">archlab · 2026-12-15</text>',
        "</svg>",
    ]


def pill(
    x: float,
    y: float,
    text: str,
    fill: str,
    fg: str,
    stroke: str | None = None,
    anchor: str = "middle",
    font_size: float = 10.5,
    pad_x: float = 8,
    height: float = 20,
    mono: bool = False,
) -> str:
    char_w = 6.3 if mono else 5.8
    w = max(36.0, len(text) * char_w + pad_x * 2)
    if anchor == "middle":
        rx = x - w / 2
    elif anchor == "end":
        rx = x - w
    else:
        rx = x
    ry = y - height / 2
    stroke_attr = f' stroke="{stroke}" stroke-width="1"' if stroke else ""
    cls = "mono" if mono else "sans"
    return (
        f"<g>"
        f'<rect x="{rx:.1f}" y="{ry:.1f}" width="{w:.1f}" height="{height:.1f}" rx="{height/2:.1f}" fill="{fill}"{stroke_attr}/>'
        f'<text x="{rx + w/2:.1f}" y="{y + font_size * 0.35:.1f}" text-anchor="middle" class="{cls}" '
        f'font-size="{font_size}" font-weight="600" fill="{fg}">{escape(text)}</text>'
        f"</g>"
    )


def generate_bpb_progression() -> None:
    rows = {r["stage"]: r for r in read_csv("baseline_progression.csv")}
    w, h = 960, 460
    out = svg_header(
        w,
        h,
        "34M Wall-Clock Baseline Progression vs. 10× Model Target",
        "Validation bits-per-byte (val bpb, lower is better) across 8 autonomous rounds (~600–620s GPU budget)",
    )

    px0, px1 = 90, 720
    py0, py1 = 106, 378
    y_max, y_min = 1.210, 1.090

    def map_y(val: float) -> float:
        return py0 + (y_max - val) / (y_max - y_min) * (py1 - py0)

    for t in [1.21, 1.19, 1.17, 1.15, 1.13, 1.11, 1.09]:
        yy = map_y(t)
        out.append(f'<line x1="{px0}" y1="{yy:.1f}" x2="{px1}" y2="{yy:.1f}" stroke="{GRID}" stroke-width="1"/>')
        out.append(
            f'<text x="{px0 - 12}" y="{yy + 4:.1f}" text-anchor="end" class="mono" font-size="11" fill="{INK_SEC}">{t:.2f}</text>'
        )

    out.append(
        f'<text x="26" y="{(py0 + py1)/2:.1f}" text-anchor="middle" class="sans" font-size="11.5" font-weight="600" '
        f'fill="{INK_SEC}" transform="rotate(-90 26 {(py0 + py1)/2:.1f})">Validation bpb (↓ better)</text>'
    )

    # Target band (1.10 - 1.12)
    ty_top = map_y(1.12)
    ty_bot = map_y(1.10)
    out.append(
        f'<rect x="{px0}" y="{ty_top:.1f}" width="{px1 - px0}" height="{ty_bot - ty_top:.1f}" '
        f'fill="{BLUE_SOFT}" stroke="{BLUE_BORDER}" stroke-width="1" stroke-dasharray="4 3"/>'
    )
    out.append(
        f'<text x="{px0 + 14}" y="{(ty_top + ty_bot)/2 + 4:.1f}" class="sans" font-size="11.5" font-weight="600" fill="{BLUE}">'
        f"10× Model Target Band: 1.10 – 1.12 val bpb (Not Reached)</text>"
    )

    stages = [
        ("initial_baseline_3090", "R1 Baseline", "RTX 3090 (3 seeds)", None, SLATE),
        ("emb_reinjection", "R3 +Emb Re-inj", "RTX 3090 (3 seeds)", "−0.0041", BLUE),
        ("bpe_merge_tree", "R4 +BPE Tree", "RTX 3090 (3 seeds)", "−0.0052", BLUE),
        ("final_best_3seed", "R6–8 Final Mean", "RTX 4090 (3 seeds)", "−0.0274", TEAL),
        ("final_best_same_pod", "R8 Same-Pod", "RTX 4090 (repro)", "−0.0283", TEAL_DARK),
    ]

    xs = [px0 + 58 + i * ((px1 - px0 - 116) / (len(stages) - 1)) for i in range(len(stages))]
    pts = []
    for x, (key, lbl, sub, delta, col) in zip(xs, stages):
        r = rows[key]
        val = float(r["val_bpb"])
        std = float(r["std_bpb"]) if r["std_bpb"] else 0.0
        pts.append((x, map_y(val), val, std, lbl, sub, delta, col))

    path_d = " ".join(f"{'M' if i == 0 else 'L'} {p[0]:.1f} {p[1]:.1f}" for i, p in enumerate(pts))
    out.append(f'<path d="{path_d}" fill="none" stroke="#CBD5E1" stroke-width="2.5"/>')

    # Gap bracket on right edge of plot
    bx = px1 + 16
    out.append(f'<line x1="{pts[4][0]:.1f}" y1="{pts[4][1]:.1f}" x2="{bx}" y2="{pts[4][1]:.1f}" stroke="{ROSE}" stroke-width="1" stroke-dasharray="3 3"/>')
    out.append(f'<line x1="{px1}" y1="{ty_top:.1f}" x2="{bx}" y2="{ty_top:.1f}" stroke="{ROSE}" stroke-width="1" stroke-dasharray="3 3"/>')
    out.append(f'<line x1="{bx}" y1="{pts[4][1]:.1f}" x2="{bx}" y2="{ty_top:.1f}" stroke="{ROSE}" stroke-width="2"/>')
    out.append(f'<line x1="{bx - 4}" y1="{pts[4][1]:.1f}" x2="{bx + 4}" y2="{pts[4][1]:.1f}" stroke="{ROSE}" stroke-width="2"/>')
    out.append(f'<line x1="{bx - 4}" y1="{ty_top:.1f}" x2="{bx + 4}" y2="{ty_top:.1f}" stroke="{ROSE}" stroke-width="2"/>')

    # Right-side summary scorecard
    cx, cy, cw, ch = 754, 104, 174, 274
    out.append(f'<rect x="{cx}" y="{cy}" width="{cw}" height="{ch}" rx="10" fill="#F8FAFC" stroke="{BORDER}"/>')
    out.append(f'<text x="{cx + 14}" y="{cy + 24}" class="sans" font-size="11.5" font-weight="700" fill="{INK}">Summary Scorecard</text>')
    out.append(f'<line x1="{cx + 14}" y1="{cy + 34}" x2="{cx + cw - 14}" y2="{cy + 34}" stroke="{BORDER}"/>')

    cards = [
        ("TOTAL GAIN", "−0.028 bpb", "1.1989 → 1.171", TEAL_DARK),
        ("REMAINING GAP", "0.05–0.07 bpb", "Target: 1.10–1.12", ROSE),
        ("4090 STACK", "−0.0096 Muon+c", "−0.0044 PPMI · −0.0037 VR", INK_SEC),
        ("RUNPOD SPEND", "$17.60 / $20", "R1–8 $16.29 + HWSIM $1.31", AMBER_DARK),
    ]
    for idx, (k, v, s, col) in enumerate(cards):
        by = cy + 54 + idx * 55
        out.append(f'<text x="{cx + 14}" y="{by}" class="sans" font-size="9.5" font-weight="700" fill="{INK_MUTED}" letter-spacing="0.6">{k}</text>')
        out.append(f'<text x="{cx + 14}" y="{by + 17}" class="mono" font-size="12.5" font-weight="700" fill="{col}">{escape(v)}</text>')
        out.append(f'<text x="{cx + 14}" y="{by + 31}" class="sans" font-size="10" fill="{INK_SEC}">{escape(s)}</text>')

    for i, (x, y, val, std, lbl, sub, delta, col) in enumerate(pts):
        if std > 0:
            y_hi = map_y(val + std)
            y_lo = map_y(val - std)
            out.append(f'<line x1="{x:.1f}" y1="{y_hi:.1f}" x2="{x:.1f}" y2="{y_lo:.1f}" stroke="{col}" stroke-width="2"/>')
            out.append(f'<line x1="{x - 5:.1f}" y1="{y_hi:.1f}" x2="{x + 5:.1f}" y2="{y_hi:.1f}" stroke="{col}" stroke-width="1.6"/>')
            out.append(f'<line x1="{x - 5:.1f}" y1="{y_lo:.1f}" x2="{x + 5:.1f}" y2="{y_lo:.1f}" stroke="{col}" stroke-width="1.6"/>')
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="6.5" fill="{BG}" stroke="{col}" stroke-width="3"/>')
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="2.8" fill="{col}"/>')

        val_y = y - 16 if i != 4 else y + 22
        out.append(
            f'<text x="{x:.1f}" y="{val_y:.1f}" text-anchor="middle" class="mono" font-size="11.5" font-weight="700" fill="{col}">{val:.5f}</text>'
        )
        if delta:
            pill_y = y - 35 if i != 4 else y + 40
            pfill = TEAL_SOFT if i >= 3 else BLUE_SOFT
            pfg = TEAL_DARK if i >= 3 else BLUE
            out.append(pill(x, pill_y, delta, pfill, pfg, font_size=10, height=18, pad_x=6, mono=True))

        out.append(f'<text x="{x:.1f}" y="{py1 + 22}" text-anchor="middle" class="sans" font-size="11.5" font-weight="600" fill="{INK}">{escape(lbl)}</text>')
        out.append(f'<text x="{x:.1f}" y="{py1 + 37}" text-anchor="middle" class="sans" font-size="10" fill="{INK_MUTED}">{escape(sub)}</text>')

    out.extend(
        svg_footer(
            w,
            h,
            "All surviving gains were known techniques or speedups (Principle 4). RTX 3060 reference: 1.19892 ± 0.00317.",
        )
    )
    (OUT_DIR / "bpb_progression.svg").write_text("\n".join(out) + "\n", encoding="utf-8")


def generate_rounds6_8_ablation() -> None:
    rows = [r for r in read_csv("rounds_6_8_experiments.csv") if r["delta_bpb"]]
    order_rank = {"adopted": 0, "keep_w4": 1, "control": 2, "keep_002": 3, "rejected": 4}
    rows.sort(key=lambda r: (order_rank.get(r["status"], 9), float(r["delta_bpb"])))

    w = 960
    row_h = 28
    top_y = 122
    h = top_y + len(rows) * row_h + 76

    out = svg_header(
        w,
        h,
        "Rounds 6–8 Controlled Experiments (RTX 4090, 34M, Same-Pod Control)",
        "Equal wall-clock Δ val bpb (left / negative = better). Hatched bars improved bpb slightly but lost on wall-clock time.",
    )

    # Compact 1-line legend safely within [32..928]
    legend_items = [
        (32, TEAL, "Adopted"),
        (120, SLATE, "PPMI variant (keep w=4)"),
        (292, AMBER, "Mechanistic control (vs w=4)"),
        (498, ROSE, "Rejected / tuning kept"),
        (666, "url(#hatch-rose)", "Rejected (wall-clock penalty)"),
    ]
    ly = 95
    for lx, fill, label in legend_items:
        stroke = ROSE if fill.startswith("url") else "none"
        out.append(f'<rect x="{lx}" y="{ly - 9}" width="12" height="12" rx="2.5" fill="{fill}" stroke="{stroke}" stroke-width="0.9"/>')
        out.append(f'<text x="{lx + 17}" y="{ly + 1}" class="sans" font-size="11" fill="{INK_SEC}">{escape(label)}</text>')

    # Generous non-overlapping column layout:
    # Labels: [32..295] (right-aligned at x=292)
    # Bar + numeric value zone: [365..785], with x_zero=575 and max bar half-span = 148px
    # Left numeric labels have 73px buffer to the left of -0.010 bar; right labels have 62px buffer!
    # Verdict pills: right-aligned at x=928
    label_x = 290.0
    x_zero = 578.0
    half_span = 142.0  # maps ±0.010 to ±142px (so -0.0096 reaches 442, leaving 152px to label_x=290!)

    def map_x(val: float) -> float:
        return x_zero + (val / 0.010) * half_span

    ticks = [-0.010, -0.005, 0.0, 0.005, 0.010]
    plot_bot = top_y + len(rows) * row_h + 6
    for t in ticks:
        xx = map_x(t)
        stroke = INK_MUTED if t == 0 else GRID
        sw = 1.4 if t == 0 else 1.0
        dash = "" if t == 0 else ' stroke-dasharray="3 3"'
        out.append(f'<line x1="{xx:.1f}" y1="{top_y - 4}" x2="{xx:.1f}" y2="{plot_bot}" stroke="{stroke}" stroke-width="{sw}"{dash}/>')
        lbl = "0.000" if t == 0 else f"{t:+.3f}"
        out.append(f'<text x="{xx:.1f}" y="{plot_bot + 16}" text-anchor="middle" class="mono" font-size="10.5" fill="{INK_SEC}">{lbl}</text>')

    out.append(f'<text x="{x_zero - 74:.1f}" y="{plot_bot + 34}" text-anchor="middle" class="sans" font-size="10.5" font-weight="600" fill="{TEAL_DARK}">← Better (lower val bpb)</text>')
    out.append(f'<text x="{x_zero + 74:.1f}" y="{plot_bot + 34}" text-anchor="middle" class="sans" font-size="10.5" font-weight="600" fill="{ROSE}">Worse (higher val bpb) →</text>')

    prev_group = None
    for idx, r in enumerate(rows):
        y_mid = top_y + idx * row_h + row_h / 2
        val = float(r["delta_bpb"])
        status = r["status"]
        time_note = r["time_note"]
        has_time_penalty = "시간 +" in time_note

        grp = 0 if status == "adopted" else (1 if status in ("keep_w4", "control") else 2)
        if prev_group is not None and grp != prev_group:
            out.append(f'<line x1="32" y1="{y_mid - row_h/2:.1f}" x2="{w - 32}" y2="{y_mid - row_h/2:.1f}" stroke="{GRID}" stroke-width="1"/>')
        prev_group = grp

        if status == "adopted":
            out.append(f'<rect x="32" y="{y_mid - row_h/2 + 2:.1f}" width="{w - 64}" height="{row_h - 4}" rx="4" fill="#F0FDFA"/>')
        elif status == "control":
            out.append(f'<rect x="32" y="{y_mid - row_h/2 + 2:.1f}" width="{w - 64}" height="{row_h - 4}" rx="4" fill="#FFFBEB"/>')

        name = r["method_en"]
        if r["delta_ref"] == "vs_w4":
            name += " (vs w=4)"
        fw = "600" if status in ("adopted", "control") else "400"
        out.append(f'<text x="{label_x:.1f}" y="{y_mid + 4:.1f}" text-anchor="end" class="sans" font-size="11.2" font-weight="{fw}" fill="{INK}">{escape(name)}</text>')

        x_val = map_x(val)
        bx = min(x_zero, x_val)
        bw = max(2.5, abs(x_val - x_zero))
        if status == "adopted":
            bfill, bstroke = TEAL, TEAL
        elif status == "keep_w4":
            bfill, bstroke = "#94A3B8", SLATE
        elif status == "control":
            bfill, bstroke = AMBER, AMBER_DARK
        elif has_time_penalty:
            bfill, bstroke = "url(#hatch-rose)", ROSE
        else:
            bfill, bstroke = ROSE, ROSE

        out.append(
            f'<rect x="{bx:.1f}" y="{y_mid - 7.5:.1f}" width="{bw:.1f}" height="15" rx="3" '
            f'fill="{bfill}" stroke="{bstroke}" stroke-width="0.9"/>'
        )

        val_txt = f"{val:+.4f}"
        if val < 0:
            tx = bx - 8
            anch = "end"
        else:
            tx = bx + bw + 8
            anch = "start"
        out.append(f'<text x="{tx:.1f}" y="{y_mid + 3.8:.1f}" text-anchor="{anch}" class="mono" font-size="10.2" font-weight="600" fill="{INK_SEC}">{val_txt}</text>')

        rx_badge = 928
        if status == "adopted":
            extra = " (3s)" if r["seeds"] == "3" else " (1.3×)"
            out.append(pill(rx_badge, y_mid, f"ADOPTED{extra}", TEAL_SOFT, TEAL_DARK, anchor="end", font_size=9.2, height=18, pad_x=7))
        elif status == "control":
            out.append(pill(rx_badge, y_mid, "TOKEN STATS PROOF", AMBER_SOFT, AMBER_DARK, anchor="end", font_size=9.2, height=18, pad_x=7))
        elif status == "keep_w4":
            out.append(pill(rx_badge, y_mid, "KEEP w=4", SLATE_SOFT, SLATE, anchor="end", font_size=9.2, height=18, pad_x=7))
        elif status == "keep_002":
            out.append(pill(rx_badge, y_mid, "KEEP lr=0.02", SLATE_SOFT, SLATE, anchor="end", font_size=9.2, height=18, pad_x=7))
        elif has_time_penalty:
            pct = time_note.replace("시간 ", "")
            out.append(pill(rx_badge, y_mid, f"REJECT ({pct} time)", ROSE_SOFT, ROSE_DARK, anchor="end", font_size=9.2, height=18, pad_x=7))
        else:
            out.append(pill(rx_badge, y_mid, "REJECTED", ROSE_SOFT, ROSE_DARK, anchor="end", font_size=9.2, height=18, pad_x=7))

    out.extend(
        svg_footer(
            w,
            h,
            "Omitted non-numeric run: FP8 (torchao tensorwise) — rejected after failing evaluator causality check.",
        )
    )
    (OUT_DIR / "rounds6_8_ablation.svg").write_text("\n".join(out) + "\n", encoding="utf-8")


def generate_h2_scaling_ablation() -> None:
    scaling = read_csv("h2_scaling.csv")
    ablation = read_csv("h2_ablation.csv")
    w, h = 960, 455

    out = svg_header(
        w,
        h,
        "H2 Deep Dive: Attention-Free Exact Suffix Recall — Scaling & Ablations",
        "H2 matched GPT at 6M (−0.0014) but diverged sharply at 17M (+0.0108) and 34M (+0.0201) under FLOP-matched comparison.",
    )

    out.append(f'<rect x="32" y="90" width="434" height="320" rx="10" fill="#FAFCFF" stroke="{BORDER}"/>')
    out.append(f'<rect x="494" y="90" width="434" height="320" rx="10" fill="#FAFCFF" stroke="{BORDER}"/>')

    # ---------------- LEFT PANEL: FLOP-matched Scaling ----------------
    out.append(f'<text x="48" y="114" class="sans" font-size="13" font-weight="700" fill="{INK}">A. FLOP-Matched Scaling</text>')
    out.append(f'<line x1="274" y1="110" x2="294" y2="110" stroke="{INK}" stroke-width="2.5"/>')
    out.append(f'<circle cx="284" cy="110" r="3.5" fill="{INK}"/>')
    out.append(f'<text x="300" y="114" class="sans" font-size="10.5" fill="{INK_SEC}">GPT</text>')
    out.append(f'<line x1="338" y1="110" x2="358" y2="110" stroke="{ROSE}" stroke-width="2.5" stroke-dasharray="4 3"/>')
    out.append(f'<rect x="345" y="107" width="6" height="6" fill="{ROSE}" transform="rotate(45 348 110)"/>')
    out.append(f'<text x="364" y="114" class="sans" font-size="10.5" fill="{INK_SEC}">H2 Pointer</text>')

    lx0, lx1 = 96, 434
    ly0, ly1 = 144, 356
    y_hi, y_lo = 1.42, 1.30

    def lmap_y(v: float) -> float:
        return ly0 + (y_hi - v) / (y_hi - y_lo) * (ly1 - ly0)

    for t in [1.42, 1.39, 1.36, 1.33, 1.30]:
        yy = lmap_y(t)
        out.append(f'<line x1="{lx0}" y1="{yy:.1f}" x2="{lx1}" y2="{yy:.1f}" stroke="{GRID}" stroke-width="1"/>')
        out.append(f'<text x="{lx0 - 8}" y="{yy + 3.5:.1f}" text-anchor="end" class="mono" font-size="10" fill="{INK_SEC}">{t:.2f}</text>')

    lxs = [lx0 + 48, (lx0 + lx1) / 2, lx1 - 54]
    gpt_pts = []
    ptr_pts = []
    for x, r in zip(lxs, scaling):
        g = float(r["gpt_bpb"])
        p = float(r["pointer_bpb"])
        gpt_pts.append((x, lmap_y(g), g, r["scale_label"], float(r["diff_bpb"])))
        ptr_pts.append((x, lmap_y(p), p))

    poly = (
        f"{gpt_pts[1][0]:.1f},{gpt_pts[1][1]:.1f} "
        f"{gpt_pts[2][0]:.1f},{gpt_pts[2][1]:.1f} "
        f"{ptr_pts[2][0]:.1f},{ptr_pts[2][1]:.1f} "
        f"{ptr_pts[1][0]:.1f},{ptr_pts[1][1]:.1f}"
    )
    out.append(f'<polygon points="{poly}" fill="{ROSE}" fill-opacity="0.11"/>')

    g_path = " ".join(f"{'M' if i==0 else 'L'} {pt[0]:.1f} {pt[1]:.1f}" for i, pt in enumerate(gpt_pts))
    p_path = " ".join(f"{'M' if i==0 else 'L'} {pt[0]:.1f} {pt[1]:.1f}" for i, pt in enumerate(ptr_pts))
    out.append(f'<path d="{g_path}" fill="none" stroke="{INK}" stroke-width="2.6"/>')
    out.append(f'<path d="{p_path}" fill="none" stroke="{ROSE}" stroke-width="2.6" stroke-dasharray="6 4"/>')

    for i, ((x, gy, gv, slbl, diff), (_, py, pv)) in enumerate(zip(gpt_pts, ptr_pts)):
        out.append(f'<circle cx="{x:.1f}" cy="{gy:.1f}" r="5" fill="{BG}" stroke="{INK}" stroke-width="2.5"/>')
        out.append(
            f'<rect x="{x - 4.2:.1f}" y="{py - 4.2:.1f}" width="8.4" height="8.4" fill="{ROSE}" '
            f'stroke="{BG}" stroke-width="1.5" transform="rotate(45 {x:.1f} {py:.1f})"/>'
        )
        if i == 0:
            out.append(f'<text x="{x:.1f}" y="{gy - 13:.1f}" text-anchor="middle" class="mono" font-size="10" font-weight="600" fill="{INK}">{gv:.4f}</text>')
            out.append(f'<text x="{x - 6:.1f}" y="{py + 21:.1f}" text-anchor="middle" class="mono" font-size="10" font-weight="600" fill="{ROSE}">{pv:.4f}</text>')
            out.append(pill(x + 2, py + 41, f"{diff:+.4f} (tie)", TEAL_SOFT, TEAL_DARK, font_size=9.3, height=18, pad_x=6, mono=True))
        elif i == 1:
            out.append(f'<text x="{x + 8:.1f}" y="{py - 12:.1f}" text-anchor="middle" class="mono" font-size="10" font-weight="600" fill="{ROSE}">{pv:.4f}</text>')
            out.append(f'<text x="{x - 10:.1f}" y="{gy + 19:.1f}" text-anchor="middle" class="mono" font-size="10" font-weight="600" fill="{INK}">{gv:.4f}</text>')
            out.append(pill(x + 48, (py + gy) / 2 - 4, f"{diff:+.4f}", ROSE_SOFT, ROSE_DARK, font_size=9.3, height=18, pad_x=6, mono=True))
        else:
            out.append(f'<text x="{x:.1f}" y="{py - 12:.1f}" text-anchor="middle" class="mono" font-size="10" font-weight="600" fill="{ROSE}">{pv:.4f}</text>')
            out.append(f'<text x="{x:.1f}" y="{gy + 18:.1f}" text-anchor="middle" class="mono" font-size="10" font-weight="600" fill="{INK}">{gv:.4f}</text>')
            # Bracket + pill neatly to the right of 34M markers
            out.append(f'<line x1="{x + 11:.1f}" y1="{py:.1f}" x2="{x + 11:.1f}" y2="{gy:.1f}" stroke="{ROSE}" stroke-width="1.5"/>')
            out.append(pill(x + 17, (py + gy) / 2, f"{diff:+.4f}", ROSE_SOFT, ROSE_DARK, anchor="start", font_size=9.2, height=18, pad_x=5, mono=True))

        out.append(f'<text x="{x:.1f}" y="{ly1 + 20}" text-anchor="middle" class="sans" font-size="11.5" font-weight="700" fill="{INK}">{slbl}</text>')

    out.append(f'<text x="{(lx0 + lx1)/2:.1f}" y="{ly1 + 38}" text-anchor="middle" class="sans" font-size="10.5" fill="{INK_MUTED}">Model Scale (FLOP-matched)</text>')

    # ---------------- RIGHT PANEL: 17M Ablation Ladder ----------------
    out.append(f'<text x="510" y="114" class="sans" font-size="13" font-weight="700" fill="{INK}">B. 17M Attention-Free Ablation Ladder</text>')

    rx0, rx1 = 636, 906
    r_min, r_max = 1.33, 1.50

    def rmap_x(v: float) -> float:
        return rx0 + (v - r_min) / (r_max - r_min) * (rx1 - rx0)

    ref_val = float([r for r in ablation if r["track"] == "reference"][0]["val_bpb"])
    items = [r for r in ablation if r["track"] != "reference"]

    r_bot = 362
    for t in [1.35, 1.40, 1.45, 1.50]:
        xx = rmap_x(t)
        out.append(f'<line x1="{xx:.1f}" y1="138" x2="{xx:.1f}" y2="{r_bot}" stroke="{GRID}" stroke-width="1" stroke-dasharray="3 3"/>')
        out.append(f'<text x="{xx:.1f}" y="{r_bot + 16}" text-anchor="middle" class="mono" font-size="10" fill="{INK_SEC}">{t:.2f}</text>')

    ref_x = rmap_x(ref_val)
    out.append(f'<line x1="{ref_x:.1f}" y1="136" x2="{ref_x:.1f}" y2="{r_bot + 2}" stroke="{TEAL}" stroke-width="2" stroke-dasharray="5 3"/>')
    out.append(pill(ref_x + 44, 134, f"GPT {ref_val:.4f}", TEAL_SOFT, TEAL_DARK, font_size=9.3, height=18, pad_x=6, mono=True))

    ry_start = 160
    r_step = 28
    for idx, r in enumerate(items):
        extra_gap = 12 if idx >= 3 else 0
        y_mid = ry_start + idx * r_step + extra_gap
        v = float(r["val_bpb"])
        is_ema = r["track"] == "ema"
        bar_col = BLUE if is_ema else SLATE
        bar_fill = "#DBEAFE" if is_ema else "#E2E8F0"

        if idx == 0:
            out.append(f'<text x="510" y="{y_mid - 16}" class="sans" font-size="9.5" font-weight="700" fill="{SLATE}" letter-spacing="0.5">CONV TRACK</text>')
        elif idx == 3:
            out.append(f'<text x="510" y="{y_mid - 14}" class="sans" font-size="9.5" font-weight="700" fill="{BLUE}" letter-spacing="0.5">EMA-FFT TRACK</text>')

        out.append(f'<text x="{rx0 - 8}" y="{y_mid + 4:.1f}" text-anchor="end" class="sans" font-size="11" fill="{INK}">{escape(r["label_en"])}</text>')
        bx_end = rmap_x(v)
        out.append(f'<rect x="{rx0}" y="{y_mid - 7:.1f}" width="{bx_end - rx0:.1f}" height="14" rx="3" fill="{bar_fill}" stroke="{bar_col}" stroke-width="1.2"/>')
        out.append(f'<circle cx="{bx_end:.1f}" cy="{y_mid:.1f}" r="3.5" fill="{bar_col}"/>')
        if bx_end > rx1 - 54:
            out.append(f'<text x="{bx_end - 8:.1f}" y="{y_mid + 3.5:.1f}" text-anchor="end" class="mono" font-size="9.6" font-weight="700" fill="{INK}">{v:.5f}</text>')
        else:
            out.append(f'<text x="{bx_end + 7:.1f}" y="{y_mid + 3.5:.1f}" text-anchor="start" class="mono" font-size="9.6" font-weight="600" fill="{bar_col}">{v:.5f}</text>')

    out.append(f'<text x="{(rx0 + rx1)/2:.1f}" y="{r_bot + 34}" text-anchor="middle" class="sans" font-size="10.2" fill="{INK_MUTED}">17M val bpb (↓ better) · Best EMA still +0.0178 behind GPT</text>')

    out.extend(
        svg_footer(
            w,
            h,
            "Exact suffix recall mitigates attention-free weakness at small scale, but cannot substitute fuzzy content-based attention as scale grows.",
        )
    )
    (OUT_DIR / "h2_scaling_ablation.svg").write_text("\n".join(out) + "\n", encoding="utf-8")


def generate_pilot_hypotheses() -> None:
    rows = [
        r for r in read_csv("rounds_1_5_hypotheses.csv")
        if r["delta_vs_ctrl"] and r["time_ratio"]
    ]
    w, h = 960, 500
    out = svg_header(
        w,
        h,
        "Rounds 1–5 Autonomous Hypothesis Landscape (17M Pilot, RTX 3090)",
        "Δ val bpb vs. 17M pilot control (1.34316 ± 0.00225) against relative step time. Lower-left is better.",
    )

    # Legend
    ly = 93
    for lx, col, lbl in [
        (32, AMBER, "Proposed by Claude"),
        (195, BLUE, "Proposed by Gemini"),
        (362, VIOLET, "Independent convergence (Both)"),
        (595, TEAL, "Effective (prior-work candidate)"),
    ]:
        out.append(f'<circle cx="{lx + 5}" cy="{ly - 3}" r="5" fill="{col}"/>')
        out.append(f'<text x="{lx + 16}" y="{ly + 1}" class="sans" font-size="11" fill="{INK_SEC}">{lbl}</text>')

    px0, px1 = 92, 918
    py0, py1 = 116, 420
    x_min, x_max = 0.92, 1.90
    y_min, y_max = -0.012, 0.048

    def mx(x: float) -> float:
        return px0 + (x - x_min) / (x_max - x_min) * (px1 - px0)

    def my(y: float) -> float:
        return py0 + (y_max - y) / (y_max - y_min) * (py1 - py0)

    # Shaded noise band (±0.005)
    nb_top = my(0.005)
    nb_bot = my(-0.005)
    out.append(f'<rect x="{px0}" y="{nb_top:.1f}" width="{px1 - px0}" height="{nb_bot - nb_top:.1f}" fill="#F8FAFC"/>')
    out.append(f'<text x="{px1 - 8}" y="{nb_top - 4:.1f}" text-anchor="end" class="sans" font-size="9.8" fill="{INK_MUTED}">±0.005 seed noise band (σ = 0.0027)</text>')

    # Ideal quadrant highlight (bottom-left: Δ < 0 and time <= 1.05)
    iq_x1 = mx(1.05)
    iq_y0 = my(0.0)
    out.append(f'<rect x="{px0}" y="{iq_y0:.1f}" width="{iq_x1 - px0:.1f}" height="{py1 - iq_y0:.1f}" fill="{TEAL_SOFT}" fill-opacity="0.38"/>')

    # Gridlines
    for xt in [1.0, 1.2, 1.4, 1.6, 1.8]:
        xx = mx(xt)
        stroke = INK_MUTED if xt == 1.0 else GRID
        sw = 1.4 if xt == 1.0 else 1.0
        out.append(f'<line x1="{xx:.1f}" y1="{py0}" x2="{xx:.1f}" y2="{py1}" stroke="{stroke}" stroke-width="{sw}" stroke-dasharray="3 3"/>')
        out.append(f'<text x="{xx:.1f}" y="{py1 + 18}" text-anchor="middle" class="mono" font-size="10.5" fill="{INK_SEC}">{xt:.1f}×</text>')

    for yt in [-0.01, 0.00, 0.01, 0.02, 0.03, 0.04]:
        yy = my(yt)
        stroke = INK_MUTED if yt == 0.0 else GRID
        sw = 1.4 if yt == 0.0 else 1.0
        dash = "" if yt == 0.0 else ' stroke-dasharray="3 3"'
        out.append(f'<line x1="{px0}" y1="{yy:.1f}" x2="{px1}" y2="{yy:.1f}" stroke="{stroke}" stroke-width="{sw}"{dash}/>')
        lbl = "0.000" if yt == 0 else f"{yt:+.3f}"
        out.append(f'<text x="{px0 - 10}" y="{yy + 3.5:.1f}" text-anchor="end" class="mono" font-size="10.5" fill="{INK_SEC}">{lbl}</text>')

    out.append(f'<text x="{(px0 + px1)/2:.1f}" y="{py1 + 38}" text-anchor="middle" class="sans" font-size="11.5" font-weight="600" fill="{INK_SEC}">Relative Step Time vs. Control (1.0× = equal speed)</text>')
    out.append(
        f'<text x="26" y="{(py0 + py1)/2:.1f}" text-anchor="middle" class="sans" font-size="11.5" font-weight="600" '
        f'fill="{INK_SEC}" transform="rotate(-90 26 {(py0 + py1)/2:.1f})">Δ val bpb vs. Control (↓ better)</text>'
    )

    # Explicit absolute label box positions (lx, ly, anchor, main_lbl, sub_lbl) — guaranteed zero overlap!
    # Data x range: 1.0->159, 1.2->328, 1.4->496, 1.6->665, 1.8->834
    # Data y range: +0.04->156, +0.03->207, +0.02->258, +0.01->308, 0.00->359, -0.01->410
    placements = {
        "G4-1":      (178, 145, "start", "G4-1 Dual Trajectory (+0.0420)", "Rejected"),
        "G1":        (178, 232, "start", "G1 Pred Error Pyramid (+0.0244)", "Same as subtraction ablation"),
        "G2-5":      (558, 232, "start", "G2-5 Dual Bus (+0.0243, 1.45×)", "Rejected (pre-registered)"),
        "H2":        (816, 294, "end",   "H2 Attention-Free Suffix Recall (+0.0108, 1.8×)", "Rejected: worsens with scale"),
        "H1":        (816, 350, "end",   "H1 Surprise Feedback (+0.0017, 1.8×)", "On hold (ablation: signal ≈ 0)"),
        # Clean fanned-out column for the 5 tightly clustered points near 1.00x–1.09x:
        "H2-weak":   (290, 276, "start", "H2-weak GPT + Copy Feat (+0.0049)", "Within noise / Rejected"),
        "G3-4":      (290, 310, "start", "G3-4 Variance Attn (+0.0028, 1.07×)", "Val dim halving > σ gain"),
        "R3-g":      (290, 344, "start", "R3-g Per-Token Temp (+0.0005, 1.09×)", "Rejected"),
        "R4-1":      (290, 378, "start", "R4-1 BPE Merge-Tree (−0.0034 / 34M −0.0052)", "Effective · prior work likely"),
        "R3-b/G3-5": (290, 411, "start", "R3-b / G3-5 Pred Error Feedback (−0.0043)", "Rejected: re-inj alone beat it"),
    }

    # Draw leader lines first (behind dots & text)
    for r in rows:
        rid = r["id"]
        cx, cy = mx(float(r["time_ratio"])), my(float(r["delta_vs_ctrl"]))
        lx_t, ly_t, anchor, _, _ = placements[rid]
        if rid in ("H2-weak", "G3-4", "R3-g", "R4-1", "R3-b/G3-5"):
            mid_x = lx_t - 18
            if rid == "R4-1":
                # Gentle dog-leg below/around R3-b dot so connector never crosses it
                out.append(
                    f'<path d="M {cx + 9:.1f} {cy - 2:.1f} L {cx + 26:.1f} {ly_t - 3:.1f} L {lx_t - 6:.1f} {ly_t - 3:.1f}" '
                    f'fill="none" stroke="{TEAL}" stroke-width="1.1" stroke-dasharray="2.5 2"/>'
                )
            else:
                out.append(
                    f'<path d="M {cx:.1f} {cy:.1f} L {mid_x:.1f} {ly_t - 1:.1f} L {lx_t - 6:.1f} {ly_t - 1:.1f}" '
                    f'fill="none" stroke="{INK_MUTED}" stroke-width="1" stroke-dasharray="2.5 2"/>'
                )

    # Draw points and labels
    for r in rows:
        rid = r["id"]
        cx, cy = mx(float(r["time_ratio"])), my(float(r["delta_vs_ctrl"]))
        src = r["source"]
        if rid == "R4-1":
            col = TEAL
        elif src == "Claude":
            col = AMBER
        elif src == "Gemini":
            col = BLUE
        else:
            col = VIOLET

        lx_t, ly_t, anchor, main_lbl, sub_lbl = placements[rid]

        if rid == "R4-1":
            out.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="9.5" fill="{TEAL_SOFT}" stroke="{TEAL}" stroke-width="1.5"/>')
        out.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="5.6" fill="{col}" stroke="{BG}" stroke-width="1.8"/>')

        out.append(f'<text x="{lx_t:.1f}" y="{ly_t:.1f}" text-anchor="{anchor}" class="sans" font-size="10.8" font-weight="600" fill="{INK}">{escape(main_lbl)}</text>')
        out.append(f'<text x="{lx_t:.1f}" y="{ly_t + 12.5:.1f}" text-anchor="{anchor}" class="sans" font-size="9.5" fill="{INK_MUTED}">{escape(sub_lbl)}</text>')

    out.extend(
        svg_footer(
            w,
            h,
            "Not plotted: H3 (In-Doc Online Mixing, optimal η=0) and R3-a (Hash Count Memory, discarded pre-impl as duplicate arXiv paper).",
        )
    )
    (OUT_DIR / "pilot_hypotheses.svg").write_text("\n".join(out) + "\n", encoding="utf-8")


def generate_hwsim_efficiency() -> None:
    rows = {r["method_id"]: r for r in read_csv("hwsim_k.csv")}
    w, h = 960, 465

    out = svg_header(
        w,
        h,
        "HWSIM: Empirical QAT Iso-Quality Scaling (k) & 7nm Energy Efficiency",
        "RTX 4090 QAT measurements (34M, 683MB tokens) combined with 7nm TPUv4i-grounded per-token energy model.",
    )

    # Two balanced side-by-side panels
    out.append(f'<rect x="32" y="90" width="414" height="330" rx="10" fill="#FAFCFF" stroke="{BORDER}"/>')
    out.append(f'<rect x="464" y="90" width="464" height="330" rx="10" fill="#FAFCFF" stroke="{BORDER}"/>')

    # ---------------- LEFT PANEL: Empirical 34M QAT k-Measurement ----------------
    out.append(f'<text x="48" y="114" class="sans" font-size="13" font-weight="700" fill="{INK}">A. Measured 34M QAT Quality &amp; Size Multiplier (k)</text>')
    out.append(f'<text x="48" y="131" class="sans" font-size="10.5" fill="{INK_MUTED}">Same tokens (683MB), RTX 4090 · Lower bpb &amp; lower k is better</text>')

    q_items = [
        ("bf16", "BF16 Baseline", "1.17043", "k = 1.00", 1.00, SLATE, SLATE_SOFT),
        ("int8_fwd", "INT8 Forward Only", "1.17086", "k = 1.01", 1.01, BLUE, BLUE_SOFT),
        ("int8_sr", "INT8 + dX (Stoch. Round)", "1.17109", "k = 1.01", 1.01, TEAL, TEAL_SOFT),
        ("ternary", "Ternary (BitNet b1.58)", "1.23036", "k = 2.63", 2.63, ROSE, ROSE_SOFT),
    ]

    qx0, qx1 = 196, 368
    q_max = 3.0

    def qmap(k: float) -> float:
        return qx0 + (k / q_max) * (qx1 - qx0)

    # Gridlines for k
    q_bot = 310
    for kt in [0.0, 1.0, 2.0, 3.0]:
        xx = qmap(kt)
        stroke = INK_MUTED if kt == 1.0 else GRID
        sw = 1.3 if kt == 1.0 else 1.0
        out.append(f'<line x1="{xx:.1f}" y1="148" x2="{xx:.1f}" y2="{q_bot}" stroke="{stroke}" stroke-width="{sw}" stroke-dasharray="3 3"/>')
        out.append(f'<text x="{xx:.1f}" y="{q_bot + 16}" text-anchor="middle" class="mono" font-size="10" fill="{INK_SEC}">{kt:.0f}×</text>')

    for idx, (mid, lbl, bpb, ktxt, kval, col, fill) in enumerate(q_items):
        ym = 168 + idx * 38
        out.append(f'<text x="{qx0 - 10}" y="{ym - 1}" text-anchor="end" class="sans" font-size="11" font-weight="600" fill="{INK}">{escape(lbl)}</text>')
        out.append(f'<text x="{qx0 - 10}" y="{ym + 12}" text-anchor="end" class="mono" font-size="9.5" fill="{INK_MUTED}">bpb {bpb}</text>')
        bw = qmap(kval) - qx0
        out.append(f'<rect x="{qx0}" y="{ym - 8}" width="{bw:.1f}" height="16" rx="3.5" fill="{fill}" stroke="{col}" stroke-width="1.3"/>')
        out.append(f'<text x="{qx0 + bw + 7:.1f}" y="{ym + 3.5}" class="mono" font-size="10.2" font-weight="700" fill="{col}">{ktxt}</text>')

    # Callout box for failed/diverged int8 modes
    out.append(f'<rect x="48" y="340" width="382" height="64" rx="8" fill="{ROSE_SOFT}" fill-opacity="0.55" stroke="#FDA4AF" stroke-width="1"/>')
    out.append(f'<text x="60" y="358" class="sans" font-size="10.5" font-weight="700" fill="{ROSE_DARK}">Failed / Diverged INT8 Backward Modes (Excluded from k):</text>')
    out.append(f'<text x="60" y="375" class="mono" font-size="10" fill="{INK}">• INT8 dX nearest-round (SwitchBack): 1.90286 bpb (failed)</text>')
    out.append(f'<text x="60" y="391" class="mono" font-size="10" fill="{INK}">• INT8 full backward (dX + dW):       2.65365 bpb (diverged)</text>')

    # ---------------- RIGHT PANEL: 7nm Energy Efficiency vs BF16 ----------------
    out.append(f'<text x="480" y="114" class="sans" font-size="13" font-weight="700" fill="{INK}">B. 7nm Iso-Quality Energy Efficiency vs. BF16 (↑ better)</text>')

    # Legend inside right panel
    out.append(f'<rect x="480" y="124" width="11" height="11" rx="2" fill="{TEAL}"/>')
    out.append(f'<text x="496" y="133" class="sans" font-size="10.5" fill="{INK_SEC}">Training (16×1024, HBM)</text>')
    out.append(f'<rect x="652" y="124" width="11" height="11" rx="2" fill="{BLUE}"/>')
    out.append(f'<text x="668" y="133" class="sans" font-size="10.5" fill="{INK_SEC}">Decode Batch-1 (HBM)</text>')

    ex0, ex1 = 626, 892
    e_max = 2.2

    def emap(v: float) -> float:
        return ex0 + (v / e_max) * (ex1 - ex0)

    e_bot = 368
    for et in [0.0, 0.5, 1.0, 1.5, 2.0]:
        xx = emap(et)
        stroke = INK_MUTED if et == 1.0 else GRID
        sw = 1.5 if et == 1.0 else 1.0
        dash = "" if et == 1.0 else ' stroke-dasharray="3 3"'
        out.append(f'<line x1="{xx:.1f}" y1="148" x2="{xx:.1f}" y2="{e_bot}" stroke="{stroke}" stroke-width="{sw}"{dash}/>')
        out.append(f'<text x="{xx:.1f}" y="{e_bot + 16}" text-anchor="middle" class="mono" font-size="10" fill="{INK_SEC}">{et:.1f}×</text>')

    out.append(f'<text x="{emap(1.0):.1f}" y="144" text-anchor="middle" class="sans" font-size="9.5" font-weight="600" fill="{INK_MUTED}">BF16 = 1.0×</text>')

    e_items = [
        ("int8_sr", "INT8 + dX (SR)", "measured k=1.01", True),
        ("int8_fwd", "INT8 Forward Only", "measured k=1.01", True),
        ("monarch", "Monarch*", "literature est.", False),
        ("shift", "Shift 5-bit*", "assumed k=1.5", False),
        ("ternary", "Ternary (b1.58)", "measured k=2.63", True),
    ]

    for idx, (mid, lbl, sub, verified) in enumerate(e_items):
        r = rows[mid]
        tr_eff = float(r["eff_train_hbm"])
        dec_eff = float(r["eff_decode_b1_hbm"])
        yc = 172 + idx * 42

        fw = "700" if mid in ("int8_sr", "ternary") else "600"
        out.append(f'<text x="{ex0 - 10}" y="{yc}" text-anchor="end" class="sans" font-size="11" font-weight="{fw}" fill="{INK}">{escape(lbl)}</text>')
        out.append(f'<text x="{ex0 - 10}" y="{yc + 13}" text-anchor="end" class="sans" font-size="9.5" fill="{INK_MUTED}">{escape(sub)}</text>')

        # Training bar (top)
        tr_col = ROSE if tr_eff < 1.0 else (TEAL if verified else "#5EEAD4")
        tr_stroke = ROSE if tr_eff < 1.0 else TEAL_DARK
        tw = emap(tr_eff) - ex0
        out.append(f'<rect x="{ex0}" y="{yc - 11}" width="{tw:.1f}" height="11" rx="2.5" fill="{tr_col}" stroke="{tr_stroke}" stroke-width="0.7"/>')
        tr_fg = ROSE_DARK if tr_eff < 1.0 else TEAL_DARK
        out.append(f'<text x="{ex0 + tw + 6:.1f}" y="{yc - 2}" class="mono" font-size="9.8" font-weight="700" fill="{tr_fg}">{tr_eff:.2f}×</text>')

        # Decode bar (bottom)
        dec_col = BLUE if verified else "#93C5FD"
        dw = emap(dec_eff) - ex0
        out.append(f'<rect x="{ex0}" y="{yc + 3}" width="{dw:.1f}" height="11" rx="2.5" fill="{dec_col}" stroke="{BLUE}" stroke-width="0.7"/>')
        out.append(f'<text x="{ex0 + dw + 6:.1f}" y="{yc + 12}" class="mono" font-size="9.8" font-weight="600" fill="{BLUE}">{dec_eff:.2f}×</text>')

    out.append(f'<text x="696" y="{e_bot + 35}" text-anchor="middle" class="sans" font-size="10.2" fill="{INK_MUTED}">*Unmeasured at 34M · No candidate reaches 10× (best verified: ~1.8×)</text>')

    out.extend(
        svg_footer(
            w,
            h,
            "Note: On-chip SRAM placement alone yields 11.6× batch-1 decode gain even for BF16. Run: python3 hwsim/costmodel.py",
        )
    )
    (OUT_DIR / "hwsim_efficiency.svg").write_text("\n".join(out) + "\n", encoding="utf-8")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    generate_bpb_progression()
    generate_rounds6_8_ablation()
    generate_h2_scaling_ablation()
    generate_pilot_hypotheses()
    generate_hwsim_efficiency()
    print(f"Generated 5 SVG figures in {OUT_DIR}")


if __name__ == "__main__":
    main()
