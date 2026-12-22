#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Extract handwriting glyphs from the filled A4 form scan (600 dpi).
- deskew scan slightly, detect every cell's printed borders locally (scan has slight warp, so no global grid),
- crop the writing area below the prompt separator, threshold ink, strip dotted baseline guide artifacts,
- save binary glyph masks + metadata.
"""
import cv2, numpy as np, os, json, re, math

ROOT = r"C:\Users\user\Documents\myproject\font_conspect"
SCAN = os.path.join(ROOT, "scans", "form_01_600dpi.png")
OUTDIR = os.path.join(ROOT, "work", "glyphs")
DBGDIR = os.path.join(ROOT, "work", "form")
os.makedirs(OUTDIR, exist_ok=True); os.makedirs(DBGDIR, exist_ok=True)

LEFT, WIDTH = 0.8, 198.4
OX, OY = 4.74, 4.86
PXMM = 600.0 / 25.4
def ex_px(xmm): return (OX + xmm) * PXMM
def ey_px(ymm): return (OY + ymm) * PXMM

LOWER_GROUPS = [list("абвгдеёжзий"), list("клмнопрстуф"), list("хцчшщъыьэюя")]
UPPER_GROUPS = [list("АБВГДЕЁЖЗИЙ"), list("КЛМНОПРСТУФ"), list("ХЦЧШЩЪЫЬЭЮЯ")]
DP_ROWS = [
    list("0123456789") + ["%", "№"],
    list(".,;:!?…-–—()"),
    ["«", "»", '"', "'", "/", "+", "=", "[", "]", "±", "°", "*"],
]
LINK_ROWS = [
    ["на", "но", "не", "по", "то", "от", "ос", "со"],
    ["пр", "ра", "ро", "ко", "ка", "ли", "ил", "ми"],
    ["ши", "ен", "ни", "ий", "ть", "ся", "ого", "его"],
]
SPECIAL_NAMES = {
    ".": "period", ",": "comma", ";": "semicolon", ":": "colon", "!": "excl", "?": "quest",
    "…": "ellipsis", "-": "hyphen", "–": "endash", "—": "emdash", "(": "lparen", ")": "rparen",
    "«": "laquo", "»": "raquo", '"': "dquote", "'": "apos", "/": "slash", "+": "plus", "=": "equals",
    "[": "lbracket", "]": "rbracket", "±": "plusminus", "°": "degree", "*": "asterisk",
    "%": "percent", "№": "numero",
}

rows_spec = []
rowsY = 14.0; cellH = 14.2; lb = 3.5; desc = 2.8
r = 0
for grp in LOWER_GROUPS:
    for v in (1, 2):
        cells = [(f"lower_{ord(ch):04x}_v{v}", ch, str(v)) for ch in grp]
        rows_spec.append(dict(block="lower", row=r, cells=cells, y_mm=rowsY + r * cellH, cellH=cellH, lb=lb, desc=desc, ncols=11))
        r += 1
rowsY = 104.0; cellH = 14.6; lb = 3.5; desc = 3.0
for r, grp in enumerate(UPPER_GROUPS):
    cells = [(f"upper_{ord(ch):04x}", ch, "") for ch in grp]
    rows_spec.append(dict(block="upper", row=r, cells=cells, y_mm=rowsY + r * cellH, cellH=cellH, lb=lb, desc=desc, ncols=11))
rowsY = 152.6; cellH = 13.8; lb = 3.3; desc = 2.6
for r, arr in enumerate(DP_ROWS):
    cells = []
    for ch in arr:
        if ch.isdigit(): gid = f"digit_{ch}"
        elif ch in SPECIAL_NAMES: gid = f"sym_{SPECIAL_NAMES[ch]}"
        else: gid = f"letter_{ch}"
        cells.append((gid, ch, ""))
    rows_spec.append(dict(block="dp", row=r, cells=cells, y_mm=rowsY + r * cellH, cellH=cellH, lb=lb, desc=desc, ncols=12))
rowsY = 198.8; cellH = 14.4; lb = 3.3; desc = 3.0
for r, arr in enumerate(LINK_ROWS):
    cells = [(f"liga_{'_'.join(f'{ord(c):04x}' for c in s)}", s, "") for s in arr]
    rows_spec.append(dict(block="links", row=r, cells=cells, y_mm=rowsY + r * cellH, cellH=cellH, lb=lb, desc=desc, ncols=8))

# ---- load + gentle deskew ----
img0 = cv2.imread(SCAN, cv2.IMREAD_COLOR)
if img0 is None: raise SystemExit("scan not found")
_h, _w = img0.shape[:2]
_M = cv2.getRotationMatrix2D((_w / 2.0, _h / 2.0), -0.51, 1.0)
img = cv2.warpAffine(img0, _M, (_w, _h), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))
lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
H, W = lum.shape

def line_center(profile, lo, hi, thresh_frac=0.55):
    """Find strongest contiguous cluster of rows/cols with profile >= thresh_frac*max inside [lo,hi)."""
    seg = profile[lo:hi]
    mx = float(seg.max())
    if mx <= 0: return None, 0.0
    idx = np.where(seg >= thresh_frac * mx)[0]
    # choose cluster containing argmax
    pkm = int(np.argmax(seg))
    clusters = []
    s = idx[0]; p = idx[0]
    for i in idx[1:]:
        if i - p <= 2: p = i
        else: clusters.append((s, p)); s = i; p = i
    clusters.append((s, p))
    best = None
    for s, p in clusters:
        if s - 1 <= pkm <= p + 1:
            best = (s, p); break
    if best is None: best = max(clusters, key=lambda sp: seg[sp[0]:sp[1]+1].sum())
    s, p = best
    w = seg[s:p+1] - 0.5 * mx
    w = np.clip(w, 1e-3, None)
    xs = np.arange(s, p + 1)
    c = lo + float((xs * w).sum() / w.sum())
    return c, mx

def dark_frac_y(x0, x1, y_lo, y_hi):
    y_lo = max(0, int(round(y_lo))); y_hi = min(H, int(round(y_hi)))
    x0 = max(0, int(round(x0))); x1 = min(W, int(round(x1)))
    reg = lum[y_lo:y_hi, x0:x1]
    return (reg < 175).mean(axis=1), y_lo
def dark_frac_x(x0, x1, y0, y1):
    x0 = max(0, int(round(x0))); x1 = min(W, int(round(x1)))
    y0 = max(0, int(round(y0))); y1 = min(H, int(round(y1)))
    reg = lum[y0:y1, x0:x1]
    return (reg < 175).mean(axis=0), x0

INK_THRESH = 155
glyphs = []; problems = []
for spec in rows_spec:
    ncols = spec["ncols"]; cw_mm = WIDTH / ncols
    for ci, (gid, prompt, variant) in enumerate(spec["cells"]):
        xl_e = ex_px(LEFT + ci * cw_mm); xr_e = ex_px(LEFT + (ci + 1) * cw_mm)
        cw_e = xr_e - xl_e
        yt_e = ey_px(spec["y_mm"]); yb_e = ey_px(spec["y_mm"] + spec["cellH"])
        sep_e = ey_px(spec["y_mm"] + spec["lb"])
        # horizontal borders: use central 60% of cell width
        xa = xl_e + 0.20 * cw_e; xb = xr_e - 0.20 * cw_e
        prof, base = dark_frac_y(xa, xb, yt_e - 55, yt_e + 55)
        yt, v_t = line_center(prof, 0, len(prof), 0.55)
        yt = base + yt if yt is not None else None
        prof, base = dark_frac_y(xa, xb, yb_e - 55, yb_e + 55)
        yb, v_b = line_center(prof, 0, len(prof), 0.55)
        yb = base + yb if yb is not None else None
        # separator: search between top+45 and top+135
        if yt is not None:
            s_lo = int(round(yt + 42)); s_hi = int(round(yt + 140))
            prof, base = dark_frac_y(xl_e + 4, xr_e - 4, s_lo, s_hi)
            ysep, v_s = line_center(prof, 0, len(prof), 0.55)
            ysep = base + ysep if ysep is not None else None
        else:
            ysep = None; v_s = 0
        ok = all(v is not None for v in (yt, yb, ysep)) and v_t > 0.5 and v_b > 0.5 and v_s > 0.45
        if not ok:
            problems.append((gid, "horiz", round(float(v_t or 0),2), round(float(v_s or 0),2), round(float(v_b or 0),2)))
            # fallback to nominal
            yt = ey_px(spec["y_mm"]) + 10; ysep = sep_e + 10; yb = yb_e + 10
        # sanity heights
        h_cell_px = yb - yt
        if not (0.82 * spec["cellH"] * PXMM < h_cell_px < 1.15 * spec["cellH"] * PXMM):
            problems.append((gid, "cellH_px", round(float(h_cell_px),1)))
        # vertical borders: search in writing-box band
        ya = int(round(ysep + 8)); ybnd = int(round(yb - 6))
        prof, base = dark_frac_x(xl_e - 60, xl_e + 60, ya, ybnd)
        xl, v_l = line_center(prof, 0, len(prof), 0.55)
        xl = base + xl if xl is not None else None
        prof, base = dark_frac_x(xr_e - 60, xr_e + 60, ya, ybnd)
        xr, v_r = line_center(prof, 0, len(prof), 0.55)
        xr = base + xr if xr is not None else None
        if xl is None or xr is None or not (0.85 * cw_e < (xr - xl) < 1.12 * cw_e):
            problems.append((gid, "vert", xl, xr, round(cw_e,1), v_l, v_r))
            xl = xl_e; xr = xr_e
        scale_x = (xr - xl) / cw_mm; scale_y = (yb - yt) / spec["cellH"]
        # writing-box interior crop (inset from borders)
        ix0 = int(round(xl)) + 6; ix1 = int(round(xr)) - 6
        iy0 = int(round(ysep)) + 6; iy1 = int(round(yb)) - 5
        sub = lum[iy0:iy1, ix0:ix1]
        mask = (sub < INK_THRESH).astype(np.uint8)
        # remove baseline-guide dots (small components near printed baseline row)
        baseline_abs = yb - spec["desc"] * scale_y
        base_rel = baseline_abs - iy0
        n, labels, stats, cents = cv2.connectedComponentsWithStats(mask, 8)
        clean = mask.copy()
        for i in range(1, n):
            x, y, ww, hh, area = stats[i]
            cy_rel = cents[i][1]
            # guide dots: small, thin, centered within ~5 px of baseline
            if area <= 30 and ww <= 10 and hh <= 10 and abs(cy_rel - base_rel) <= 5.5:
                clean[labels == i] = 0
            # edge slivers from border lines (touch crop edge, tiny)
            elif (x == 0 or x + ww == sub.shape[1]) and ww <= 2 and area <= 40:
                clean[labels == i] = 0
        # second pass: drop tiny noise specks and known artifacts / fix crossed-out cells
        n2, labels2, stats2, cents2 = cv2.connectedComponentsWithStats(clean, 8)
        comps2 = [(i, stats2[i], cents2[i]) for i in range(1, n2)]
        keep = [True] * n2
        for i, st, ce in comps2:
            if st[4] < 12: keep[i] = False
        if gid == "lower_0435_v2":      # user accidentally wrote 'ё' in the 'е' v2 cell: keep only the letter body (drop the two dots)
            if comps2:
                biggest = max(comps2, key=lambda t: t[1][4])[0]
                for i, st, ce in comps2:
                    if i != biggest: keep[i] = False
        if gid == "lower_0447_v1":      # stray blot below-left of 'ч'
            for i, st, ce in comps2:
                if st[4] < 80: keep[i] = False
        if gid == "lower_044a_v2":      # stray tiny dots in 'ъ' v2
            for i, st, ce in comps2:
                if st[4] < 80: keep[i] = False
        if gid == "upper_0423":         # stray blot at top-left of 'У'
            if comps2:
                biggest = max(comps2, key=lambda t: t[1][4])[0]
                for i, st, ce in comps2:
                    if i != biggest: keep[i] = False
        if gid == "upper_0416":         # crossed-out first attempt + clean second 'Ж': keep the rightmost large comp
            big = [c for c in comps2 if c[1][4] > 1000]
            if big:
                chosen = max(big, key=lambda t: t[2][0])[0]
                for i, st, ce in comps2:
                    if i != chosen: keep[i] = False
        for i in range(1, n2):
            if not keep[i]: clean[labels2 == i] = 0
        ys, xs = np.where(clean > 0)
        g = dict(id=gid, prompt=prompt, variant=variant, block=spec["block"], row=spec["row"],
                 cell_px=dict(xl=float(xl), yt=float(yt), ysep=float(ysep), xr=float(xr), yb=float(yb)),
                 scale_x=float(scale_x), scale_y=float(scale_y), baseline_abs=float(baseline_abs),
                 n_components=int(n - 1))
        if len(xs) == 0:
            g["missing"] = True; glyphs.append(g)
            problems.append((gid, "empty")); continue
        bx0, bx1 = int(xs.min()), int(xs.max()); by0, by1 = int(ys.min()), int(ys.max())
        # remove non-ink stray comps far from the main ink? keep as is; bbox is all remaining ink.
        px0, px1 = max(0, bx0 - 2), min(clean.shape[1], bx1 + 3)
        py0, py1 = max(0, by0 - 2), min(clean.shape[0], by1 + 3)
        crop = clean[py0:py1, px0:px1] * 255
        # abs coords
        ink_top_abs = iy0 + by0; ink_bot_abs = iy0 + by1 + 1
        ink_l_abs = ix0 + bx0; ink_r_abs = ix0 + bx1 + 1
        g.update(dict(
            w=int(crop.shape[1]), h=int(crop.shape[0]),
            ink_top_mm=float((ink_top_abs - yt) / scale_y),
            ink_bottom_mm=float((ink_bot_abs - yt) / scale_y),
            ink_h_mm=float((ink_bot_abs - ink_top_abs) / scale_y),
            ink_w_mm=float((ink_r_abs - ink_l_abs) / scale_x),
            ink_center_x_mm=float(((ink_l_abs + ink_r_abs) / 2 - xl) / scale_x),
            ink_left_mm=float((ink_l_abs - xl) / scale_x),
            ink_bottom_above_cell_bottom_mm=float((yb - ink_bot_abs) / scale_y),
            ink_top_above_cell_bottom_mm=float((yb - ink_top_abs) / scale_y),
            ink_px=(int(ink_l_abs), int(ink_top_abs), int(ink_r_abs), int(ink_bot_abs)),
        ))
        fname = re.sub(r"[^A-Za-z0-9_.-]", "_", gid) + ".png"
        cv2.imwrite(os.path.join(OUTDIR, fname), 255 - crop)
        np.save(os.path.join(OUTDIR, fname.replace(".png", ".npy")), (crop > 0))
        g["crop_file"] = fname
        glyphs.append(g)

print("glyphs:", len(glyphs), "missing:", [g["id"] for g in glyphs if g.get("missing")])
print("problems:", len(problems))
for p in problems[:40]: print("  ", p)
meta = dict(glyphs=glyphs, rows_spec=[dict(block=s["block"], row=s["row"], y_mm=s["y_mm"], cellH=s["cellH"], lb=s["lb"], desc=s["desc"], ncols=s["ncols"]) for s in rows_spec],
            params=dict(PXMM=PXMM, LEFT=LEFT, WIDTH=WIDTH, OX=OX, OY=OY, INK_THRESH=INK_THRESH))
with open(os.path.join(ROOT, "work", "glyphs_meta.json"), "w", encoding="utf-8") as f:
    json.dump(meta, f, ensure_ascii=False, indent=1)

# summary
for block in ("lower", "upper", "dp", "links"):
    gg = [g for g in glyphs if g["block"] == block and not g.get("missing")]
    hs = [g["ink_h_mm"] for g in gg]; ws = [g["ink_w_mm"] for g in gg]
    bottoms_above = [g["ink_bottom_above_cell_bottom_mm"] for g in gg]
    print(block, "n", len(gg), "ink_h p10/50/90", [round(float(np.percentile(hs, q)),2) for q in (10,50,90)],
          "ink_w p10/50/90", [round(float(np.percentile(ws, q)),2) for q in (10,50,90)],
          "bottomAboveCellBottom p10/50/90", [round(float(np.percentile(bottoms_above, q)),2) for q in (10,50,90)])
