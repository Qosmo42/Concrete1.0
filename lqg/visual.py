"""Shareable static images: a result card per run directory and a comparison card.

Pure-Python SVG (no plotting dependency). A PNG is rendered from the SVG with headless
Chromium if one is installed, else cairosvg; if neither is present only the SVG is written.
Every string placed in an image comes from the already-scrubbed summary, and the caller
scrubs the final SVG text again, so no endpoint or local path can reach an image.
"""
import os
import shutil
import subprocess
import tempfile
from xml.sax.saxutils import escape

from lqg.report import COUNT_KEYS, avg, fmt_dur, fmt_int, fmt_pct, leaderboard_categories, leaderboard_warnings, provider_label, sampling_line, tier_of, total, TIERS

# Default categorical palette (validated order, light surface). Assigned in fixed order.
SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
INK, INK2, GRID, SURFACE, TILE = "#191919", "#666666", "#e6e6e6", "#ffffff", "#f5f5f5"
FONT = "Inter, 'Helvetica Neue', 'Liberation Sans', Arial, 'DejaVu Sans', sans-serif"
W, PAD = 1200, 48


def _t(x, y, s, size=14, color=INK, weight=400, anchor="start"):
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{color}" font-weight="{weight}" '
            f'text-anchor="{anchor}">{escape(str(s))}</text>')


def _tw(s, size):
    """Rough text width for layout decisions."""
    return len(str(s)) * size * 0.5


def _fit(s, size, width):
    s = str(s)
    while s and _tw(s, size) > width:
        s = s[:-2] + "…" if len(s) > 2 else ""
    return s


def _bar(x0, y, w, h, color):
    """Horizontal bar anchored at x0 with a 4px rounded data end."""
    if w <= 0:
        return ""
    r = min(4, w, h / 2)
    return (f'<path d="M{x0:.1f},{y:.1f} h{w - r:.1f} a{r},{r} 0 0 1 {r},{r} v{h - 2 * r:.1f} '
            f'a{r},{r} 0 0 1 -{r},{r} h-{w - r:.1f} z" fill="{color}"/>')


def _dot(cx, cy, r=5):
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{INK}" stroke="{SURFACE}" stroke-width="{min(2, r * 0.4):.1f}"/>'


def _dots(xs, cy, room, r):
    """One dot per run. Dots that would cover each other are stacked vertically within `room`, so ties stay countable."""
    out, group = [], []
    xs = sorted(xs)
    for k, x in enumerate(xs):
        group.append(x)
        if k + 1 < len(xs) and xs[k + 1] - x < 2 * r:
            continue
        m = len(group)
        rr = max(2, min(r, room / (2 * m)))
        step = min(2 * rr, (room - 2 * rr) / (m - 1)) if m > 1 else 0
        out += [_dot(gx, cy + (j - (m - 1) / 2) * step, rr) for j, gx in enumerate(group)]
        group = []
    return out


def _run_list(vals, most=5):
    """'71.3 · 79.6 · 71.3', or the range when there are too many runs to list."""
    vals = [v for v in vals if v is not None]
    if len(vals) < 2:
        return ""
    return " · ".join(map(fmt_pct, vals)) if len(vals) <= most else f"{fmt_pct(min(vals))}–{fmt_pct(max(vals))}"


def _axis(x0, x1, y_top, y_bot):
    out = []
    for v in (0, 25, 50, 75, 100):
        x = x0 + (x1 - x0) * v / 100
        out.append(f'<line x1="{x:.1f}" y1="{y_top:.1f}" x2="{x:.1f}" y2="{y_bot:.1f}" stroke="{GRID}" stroke-width="1"/>')
        out.append(_t(x, y_bot + 18, v, 12, INK2, anchor="middle"))
    return out


def _svg(h, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{h:.0f}" viewBox="0 0 {W} {h:.0f}" '
            f'font-family="{FONT}">\n<rect width="100%" height="100%" fill="{SURFACE}"/>\n' + "\n".join(b for b in body if b)
            + "\n</svg>\n")


def _tile(x, y, w, label, value, sub, h=104):
    out = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="{TILE}"/>',
           _t(x + 16, y + 26, label, 13, INK2),
           _t(x + 16, y + 66, value, 32, INK, 700)]
    if sub:
        out.append(_t(x + 16, y + 90, _fit(sub, 11, w - 28), 12, INK2))  # mostly digits and dots: narrower than _tw assumes
    return out


def _runs(a, f=fmt_pct, most=25):
    """Every run's value for a tile, or the range when the list would not fit."""
    vals = [v for v in a["runs"] if v is not None]
    if len(vals) < 2:
        return ""
    s = " · ".join(map(f, vals))
    return s if len(s) <= most else f"{f(min(vals))} – {f(max(vals))}"


def _cat_label(c):
    return c


def _header(title, subtitle):
    return [_t(PAD, 58, title, 28, INK, 700), _t(PAD, 86, subtitle, 15, INK2)]


def _footer(y, text):
    return [f'<line x1="{PAD}" y1="{y - 22}" x2="{W - PAD}" y2="{y - 22}" stroke="{GRID}"/>', _t(PAD, y, text, 12, INK2)]


# ------------------------------------------------------------------ single result
def result_card_svg(S):
    m = S["meta"]
    n = len(S["runs"])
    date = (m.get("started") or "")[:10]
    calls = total(S["usage"]["tool_calls"])
    body = _header(_fit(m.get("model") or "model", 28, W - 2 * PAD),
                   f"Reasoning effort: {m.get('effort') or 'server default'} · {n} run{'s' if n != 1 else ''} · "
                   f"{S['n_items']} items · {date}" + (f" · {calls} tool-call attempt{'s' if calls != 1 else ''}" if calls else ""))
    top_y = 112
    if m.get("notes"):
        body.append(_t(PAD, 112, _fit("Notes: " + m["notes"], 14, W - 2 * PAD), 14, INK))
        top_y = 130
    # tiles
    U = S["usage"]
    of = (lambda how: f" ({how})") if n > 1 else (lambda how: "")
    tiles = [("Overall" + of("average"), fmt_pct(avg(S["overall"])), _runs(S["overall"]))]
    for t in (S.get("tiers", []) if len(S.get("tiers", [])) > 1 else []):
        tiles.append((f"{t.capitalize()} tier" + of("average"), fmt_pct(avg(S["per_tier"][t])), _runs(S["per_tier"][t])))
    tiles.append(("Wall clock" + of("average"), fmt_dur(avg(U["wall_clock_s"])), _runs(U["wall_clock_s"], fmt_dur)))
    tiles.append(("Output tokens" + of("average"), fmt_int(avg(U["completion_tokens"])),
                  (f"{total(U['errors'])} errors · " if total(U['errors']) else "") + f"{total(U['truncated'])} hit limit · {fmt_pct(avg(U['tok_per_s']))} tok/s"))
    gap = 16
    tw = (W - 2 * PAD - gap * (len(tiles) - 1)) / len(tiles)
    for k, (a, b, c) in enumerate(tiles):
        body += _tile(PAD + k * (tw + gap), top_y, round(tw), a, b, c)
    # chart
    y = top_y + 158
    body.append(_t(PAD, y, "Score by category (0–100)", 17, INK, 600))
    body.append(_t(PAD, y + 22, "Bar = average of runs · dot = each run (tied runs are stacked)" if n > 1 else "One run", 13, INK2))
    rows = [(c, S["per_category"][c]) for c in S["categories"]]
    lists = max((_tw(_run_list(a["runs"]), 13) for _, a in rows), default=0)
    label_w, x0, x1 = 360, PAD + 360, W - PAD - 66 - lists
    row_h, bar_h = 40, 22
    top = y + 44
    body += _axis(x0, x1, top - 6, top + row_h * len(rows))
    for k, (c, a) in enumerate(rows):
        cy = top + k * row_h + row_h / 2
        nitems = sum(1 for v in S["items_meta"].values() if v["category"] == c)
        body.append(_t(PAD, cy + 5, _fit(_cat_label(c), 15, label_w - 24), 15, INK))
        body.append(_t(x0 - 14, cy + 5, f"{nitems} items", 12, INK2, anchor="end"))
        body.append(_bar(x0, cy - bar_h / 2, (x1 - x0) * (avg(a) or 0) / 100, bar_h, SERIES[0]))
        if n > 1:
            body += _dots([x0 + (x1 - x0) * v / 100 for v in a["runs"] if v is not None], cy, row_h - 6, 5)
        body.append(_t(x1 + 12, cy + 5, fmt_pct(avg(a)), 15, INK, 600))
        body.append(_t(x1 + 66, cy + 5, _run_list(a["runs"]), 12, INK2))
    yb = top + row_h * len(rows) + 40
    # hardest items (lowest average, at most 6)
    worst = sorted(((avg(a), i) for i, a in S["items"].items() if avg(a) is not None and avg(a) < 1),
                   key=lambda x: (x[0], x[1]))[:6]
    if worst:
        body.append(_t(PAD, yb + 10, "Lowest-scoring items (average, 0–1)", 15, INK, 600))
        colw = (W - 2 * PAD) / 2
        for k, (v, i) in enumerate(worst):
            cx, cy = PAD + (k % 2) * colw, yb + 36 + (k // 2) * 24
            tier = tier_of(S["items_meta"][i])
            tier = "" if tier == "core" else f" · {tier}"
            body.append(_t(cx, cy, f"{v:.2f}", 13, INK, 600))
            body.append(_t(cx + 44, cy, _fit(f"{i} {S['items_meta'][i]['title']}{tier}", 13, colw - 60), 13, INK2))
        yb += 36 + ((len(worst) + 1) // 2) * 24 + 10
    h = yb + 44
    body += _footer(h - 20, f"LLM Quality Grader · deterministic grading, no LLM judge · grader {m.get('grader')} · suite {m.get('suite_hash')} · "
                            + sampling_line(m, short=True))
    return _svg(h, body)


# ------------------------------------------------------------------ comparison
def comparison_card_svg(sums):
    sums = sums[:8]  # categorical palette has 8 validated slots
    k = len(sums)
    body = _header("Model comparison", f"{k} results · bar = average of runs · dot = each run (tied runs are stacked) · scores 0–100")
    # legend
    y, x = 118, PAD
    for n, (_, s) in enumerate(sums):
        m = s["meta"]
        lab = f"#{n + 1} {m.get('model')} · {m.get('effort') or 'default'} · {len(s['runs'])} run{'s' if len(s['runs']) != 1 else ''}"
        lab = _fit(lab, 14, 520)
        wlab = _tw(lab, 14) + 44
        if x + wlab > W - PAD:
            x, y = PAD, y + 26
        body.append(f'<rect x="{x}" y="{y - 12}" width="14" height="14" rx="3" fill="{SERIES[n]}"/>')
        body.append(_t(x + 22, y, lab, 14, INK))
        x += wlab
    groups = [("Overall", [s["overall"] for _, s in sums])]
    multi_tier = any(len(s.get("tiers", [])) > 1 for _, s in sums)
    for t in (TIERS if multi_tier else ()):
        if any(t in s.get("per_tier", {}) for _, s in sums):
            groups.append((f"{t.capitalize()} tier", [s.get("per_tier", {}).get(t) for _, s in sums]))
    cats = sorted({c for _, s in sums for c in s["categories"]})
    groups += [(c, [s["per_category"].get(c) for _, s in sums]) for c in cats]
    bar_h, num_size = (18, 13) if k <= 4 else (14, 12)  # thinner bars for 5–8 results, still tall enough for the numbers
    group_h = k * (bar_h + 2) - 2 + 18
    label_w = 360
    lists = max((_tw(_run_list(a["runs"]), 13) for _, aggs in groups for a in aggs if a), default=0)
    x0, x1 = PAD + label_w, W - PAD - 66 - lists
    top = y + 34
    body += _axis(x0, x1, top - 6, top + group_h * len(groups))
    for g, (name, aggs) in enumerate(groups):
        gy = top + g * group_h
        mid = gy + (group_h - 18) / 2
        body.append(_t(PAD, mid + 5, _fit(name, 15, label_w - 20), 15, INK, 600 if g == 0 else 400))
        for n, a in enumerate(aggs):
            by = gy + n * (bar_h + 2)
            if a is None or avg(a) is None:
                body.append(_t(x0 + 6, by + bar_h - 4, "not run", 11, INK2))
                continue
            body.append(_bar(x0, by, (x1 - x0) * avg(a) / 100, bar_h, SERIES[n]))
            if len(a["runs"]) > 1:
                body += _dots([x0 + (x1 - x0) * v / 100 for v in a["runs"] if v is not None], by + bar_h / 2, bar_h, 4)
            ty = by + bar_h / 2 + 5 - (k > 4)
            body.append(_t(x1 + 12, ty, fmt_pct(avg(a)), num_size, INK, 600))
            body.append(_t(x1 + 66, ty, _run_list(a["runs"]), num_size - 1, INK2))
    yb = top + group_h * len(groups) + 44
    # usage table
    body.append(_t(PAD, yb, "Usage (average per run; errors, limit hits and tool calls are totals)", 15, INK, 600))
    cols = [("Result", None), ("Wall clock", ("wall_clock_s", fmt_dur)), ("Output tokens", ("completion_tokens", fmt_int)),
            ("Tokens/s", ("tok_per_s", fmt_pct)), ("Errors", ("errors", fmt_int)), ("Hit limit", ("truncated", fmt_int)),
            ("Tool calls", ("tool_calls", fmt_int))]
    cx = [PAD, PAD + 420, PAD + 560, PAD + 720, PAD + 820, PAD + 910, PAD + 1010]
    yy = yb + 28
    for (c, _), xx in zip(cols, cx):
        body.append(_t(xx, yy, c, 12, INK2))
    for n, (_, s) in enumerate(sums):
        yy += 24
        m = s["meta"]
        body.append(f'<rect x="{PAD}" y="{yy - 11}" width="10" height="10" rx="2" fill="{SERIES[n]}"/>')
        body.append(_t(PAD + 18, yy, _fit(f"#{n + 1} {m.get('model')} · {m.get('effort') or 'default'}", 13, 390), 13, INK))
        for (_, spec), xx in zip(cols[1:], cx[1:]):
            key, f = spec
            if key not in s["usage"]:  # graded before this was counted
                body.append(_t(xx, yy, "—", 13, INK))
                continue
            body.append(_t(xx, yy, f(total(s["usage"][key]) if key in COUNT_KEYS else avg(s["usage"][key])), 13, INK))
        if m.get("notes"):
            yy += 18
            body.append(_t(PAD + 18, yy, _fit("Notes: " + m["notes"], 12, W - 2 * PAD - 18), 12, INK2))
    h = yy + 70
    hashes = sorted({str(s["meta"].get("suite_hash")) for _, s in sums})
    note = "suite " + ", ".join(hashes) + (" (different suites: not strictly comparable)" if len(hashes) > 1 else "")
    body += _footer(h - 20, f"LLM Quality Grader · deterministic grading, no LLM judge · {note}")
    return _svg(h, body)


# ------------------------------------------------------------------ leaderboard
# Heat map bands: (lowest score, fill, text colour, legend). Fixed, so a colour means the same on every card.
HEAT = [(90, "#0f4a96", SURFACE, "90–100"), (80, "#2370cd", SURFACE, "80–90"), (70, "#519ced", INK, "70–80"),
        (60, "#84b9f3", INK, "60–70"), (50, "#b6d5f8", INK, "50–60"), (0, "#e6f1fe", INK, "under 50")]


def _wrap(s, size, width):
    """Split into lines that fit; a single word longer than a line is broken, never dropped."""
    lines, most = [""], max(1, int(width / (size * 0.5)))
    for w in (w[i:i + most] for w in s.split() for i in range(0, len(w), most)):
        if lines[-1] and _tw(lines[-1] + " " + w, size) > width:
            lines.append("")
        lines[-1] = (lines[-1] + " " + w).strip()
    return lines


def _heatmap(rows, cats, y):
    """Model × category grid, rows in leaderboard order. Returns (elements, bottom)."""
    out = [_t(PAD, y, "Score by category (0–100)", 17, INK, 600),
           _t(PAD, y + 22, "Average of runs · darker = higher", 13, INK2)]
    x = W - PAD
    for _, fill, _, lab in HEAT:  # legend, right-aligned: low to high
        x -= _tw(lab, 12) + 6
        out.append(_t(x, y + 22, lab, 12, INK2))
        x -= 20
        out.append(f'<rect x="{x:.1f}" y="{y + 11:.1f}" width="14" height="14" rx="3" fill="{fill}" stroke="{GRID}"/>')
        x -= 14
    x0, gap, cell_h = PAD + 290, 2, 40
    cw = (W - PAD - x0) / len(cats)
    heads = [_wrap(c, 12, cw - 10) for c in cats]
    deep = max(map(len, heads))
    top = y + 48 + 15 * deep
    for j, lines in enumerate(heads):
        for n, line in enumerate(lines):
            out.append(_t(x0 + (j + 0.5) * cw, top - 10 - 15 * (len(lines) - 1 - n), line, 12, INK2, anchor="middle"))
    for k, r in enumerate(rows):
        ry = top + k * cell_h
        cy = ry + cell_h / 2
        out.append(_t(PAD, cy + 5, r["rank"], 14, INK, 700))
        out.append(_t(PAD + 40, cy - 1, _fit(r["model"], 14, 240), 14, INK, 600))
        out.append(_t(PAD + 40, cy + 14, _fit(r["effort"], 11, 240), 11, INK2))
        for j, c in enumerate(cats):
            v = r["categories"].get(c)
            fill, ink = (TILE, INK2) if v is None else next((f, i) for lo, f, i, _ in HEAT if round(v, 1) >= lo)
            out.append(f'<rect x="{x0 + j * cw + gap / 2:.1f}" y="{ry + gap / 2:.1f}" width="{cw - gap:.1f}" height="{cell_h - gap}" rx="4" fill="{fill}"/>')
            out.append(_t(x0 + (j + 0.5) * cw, cy + 5, fmt_pct(v), 14, ink, 600, "middle"))
    return out, top + cell_h * len(rows)


def leaderboard_card_svg(rows):
    """One row per model configuration: name, score bar with a dot per run, tokens, time; then a category heat map."""
    body = _header("LLM Quality Grader leaderboard",
                   "Bar = average score (0–100) · dot = each run (tied runs are stacked) · tokens (reasoning included) and time: average per run")
    x0, x1, xs, xtok, xtime = PAD + 410, PAD + 700, PAD + 850, PAD + 980, W - PAD
    y = 128
    for x, lab, anchor in ((PAD, "#", "start"), (PAD + 40, "Model", "start"), (xs, "Score", "end"),
                           (xtok, "Output tokens", "end"), (xtime, "Time", "end")):
        body.append(_t(x, y, lab, 13, INK2, anchor=anchor))
    notes = [_wrap(r["notes"], 12, 350) if r["notes"].strip() else [] for r in rows]
    # every row is as tall as the longest note needs, so notes show in full and rows stay uniform
    top, row_h, bar_h = y + 14, 56 + 16 * max(map(len, notes), default=0), 20
    bottom = top + row_h * len(rows)
    body += _axis(x0, x1, top, bottom)
    for k, r in enumerate(rows):
        ry = top + k * row_h
        cy = ry + row_h / 2
        if k:
            body.append(f'<line x1="{PAD}" y1="{ry}" x2="{W - PAD}" y2="{ry}" stroke="{GRID}"/>')
        body.append(_t(PAD, cy + 5, r["rank"], 16, INK, 700))
        ty = cy - 3 - 8 * len(notes[k])
        body.append(_t(PAD + 40, ty, _fit(r["model"], 16, 350), 16, INK, 600))
        info = [r["effort"], f"{r['n_runs']} run{'s' if r['n_runs'] != 1 else ''}"]
        if r["errors"]:
            info.append(f"{r['errors']} errors")
        if r["truncated"]:
            info.append(f"{r['truncated']} hit limit")
        if r["tool_calls"]:
            info.append(f"{r['tool_calls']} tool call{'s' if r['tool_calls'] != 1 else ''}")
        if len({o["n_items"] for o in rows}) > 1:
            info.append(f"{r['n_items']} items")
        body.append(_t(PAD + 40, ty + 19, _fit(" · ".join(info), 12, 350), 12, INK2))
        body += [_t(PAD + 40, ty + 35 + 16 * n, line, 12, INK2) for n, line in enumerate(notes[k])]
        body.append(_bar(x0, cy - bar_h / 2, (x1 - x0) * r["score"] / 100, bar_h, SERIES[0]))
        if r["n_runs"] > 1:
            body += _dots([x0 + (x1 - x0) * v / 100 for v in r["scores"]], cy, 40, 4)
            body.append(_t(xs, cy - 1, fmt_pct(r["score"]), 17, INK, 700, "end"))
            body.append(_t(xs, cy + 16, _run_list(r["scores"], 3), 12, INK2, anchor="end"))
        else:
            body.append(_t(xs, cy + 6, fmt_pct(r["score"]), 17, INK, 700, "end"))
        body.append(_t(xtok, cy + 5, fmt_int(r["tokens"]), 15, INK, anchor="end"))
        body.append(_t(xtime, cy + 5, fmt_dur(r["time_s"]), 15, INK, anchor="end"))
    yy = bottom + 42
    cats = leaderboard_categories(rows)
    if cats:
        heat, yy = _heatmap(rows, cats, bottom + 66)
        body += heat
        yy += 34
    for w in leaderboard_warnings(rows):
        body.append(_t(PAD, yy, "Note: " + w, 13, INK))
        yy += 20
    h = yy + 44
    suites = sorted({str(r["suite"]) for r in rows})
    body += _footer(h - 20, "LLM Quality Grader · deterministic grading, no LLM judge · suite " + _fit(", ".join(suites), 12, 600))
    return _svg(h, body)


# ------------------------------------------------------------------ rendering
def _height(svg):
    import re
    m = re.search(r'height="(\d+)"', svg)
    return int(m.group(1)) if m else 1200


def render_png(svg_path, png_path, scale=2):
    """Returns the renderer used, or None if no PNG could be produced."""
    h = _height(open(svg_path).read())
    chrome = next((p for p in (shutil.which("chromium"), shutil.which("chromium-browser"), shutil.which("google-chrome"),
                               "/opt/pw-browsers/chromium") if p and os.path.exists(p)), None)
    if chrome:
        with tempfile.TemporaryDirectory() as d:
            html = os.path.join(d, "card.html")
            with open(html, "w") as f:
                f.write('<!doctype html><html><body style="margin:0;background:#fff">' + open(svg_path).read() + "</body></html>")
            try:
                subprocess.run([chrome, "--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
                                f"--user-data-dir={d}/profile", f"--window-size={W},{h}",
                                f"--force-device-scale-factor={scale}", f"--screenshot={png_path}", f"file://{html}"],
                               capture_output=True, timeout=90)
                if os.path.exists(png_path) and os.path.getsize(png_path) > 0:
                    return "chromium"
            except (subprocess.TimeoutExpired, OSError):
                pass
    try:
        import cairosvg  # noqa
        cairosvg.svg2png(url=svg_path, write_to=png_path, scale=scale)
        return "cairosvg"
    except Exception:
        pass
    exe = shutil.which("cairosvg")
    if exe:
        r = subprocess.run([exe, svg_path, "-o", png_path, "-s", str(scale)], capture_output=True, timeout=90)
        if r.returncode == 0:
            return "cairosvg"
    return None


def write_card(svg_text, base_path, png=True):
    """Write <base>.svg (and <base>.png when a renderer exists). Returns list of written paths."""
    out = [base_path + ".svg"]
    with open(out[0], "w") as f:
        f.write(svg_text)
    if png and render_png(out[0], base_path + ".png"):
        out.append(base_path + ".png")
    return out
