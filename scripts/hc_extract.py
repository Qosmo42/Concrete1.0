#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""hc_extract.py — spec-driven glyph extractor for filled handwriting forms (600 dpi scans).

Reads a form spec (from hc_forms.py or a .spec.json), deskews the scan, finds the printed cell borders
locally around nominal positions, crops the writing area below the prompt strip, cleans guide dots and
noise, and writes binary glyph masks + unified metadata. Optionally saves the result as a font register
in the local user store (base or natural addon).

CLI:
  python hc_extract.py --scan scans/form_01_600dpi.png --form base-ru --out work/hc_extract/base-ru
  python hc_extract.py --scan scans/natural-a_600dpi.png --form natural-a --out work/hc_extract/natural-a \
      --save-font natural-addon-v1 --name "Natural add-on (A+B)" --role addon --append-to natural-a natural-b
"""
import os
import sys
import re
import json
import argparse
import shutil

import numpy as np
import cv2

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)
import hc_store  # noqa: E402
import hc_forms  # noqa: E402

PXMM = 600.0 / 25.4
INK_THRESH = 155
PRINT_THRESH = 170
PRINT_CHROMA = 45

# Data-specific fixes for the ORIGINAL scans of this user's base forms 1-2 (kept so a re-extraction
# reproduces the cleaned glyphs that were verified by eye earlier). New forms use generic cleanup.
KNOWN_FIXES = {
    "base-ru": {
        "lower_0435_v2": {"mode": "largest"},            # written as 'ё' by mistake -> keep letter body only
        "lower_0447_v1": {"min_area": 80},                 # stray blot below-left of 'ч'
        "lower_044a_v2": {"min_area": 80},                 # stray tiny dots in 'ъ' v2
        "upper_0423": {"mode": "largest"},                 # stray blot at top-left of 'У'
        "upper_0416": {"mode": "rightmost_big", "big_area": 1000},  # crossed-out first + clean second 'Ж'
    },
    "base-lat": {
        "sym2_backslash": {"mode": "rightmost_big", "big_area": 150},  # crossed-out first attempt
    },
}

BLOCK_TO_KIND = {
    "lower": "lower", "upper": "upper", "dp": "dp", "links": "liga",
    "lat_upper": "lat_upper", "lat_lower": "lat_lower", "symbols": "symbol",
    "english": "en_liga", "rus2": "liga",
}


def estimate_skew(print_mask, max_deg=1.6):
    """Coarse-to-fine search of the rotation angle that makes form lines axis-aligned.
    Returns angle in degrees to pass to cv2.getRotationMatrix2D (positive = CCW)."""
    small = cv2.resize(print_mask.astype(np.uint8) * 255, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    hs, ws = small.shape

    def score(ang):
        M = cv2.getRotationMatrix2D((ws / 2.0, hs / 2.0), ang, 1.0)
        rot = cv2.warpAffine(small, M, (ws, hs), flags=cv2.INTER_NEAREST, borderValue=0)
        rp = rot.sum(axis=1).astype(np.float64)
        cp = rot.sum(axis=0).astype(np.float64)
        return float(np.var(rp) + np.var(cp))

    best = (0.0, score(0.0))
    for ang in np.arange(-max_deg, max_deg + 1e-9, 0.2):
        sc = score(float(ang))
        if sc > best[1]:
            best = (float(ang), sc)
    c = best[0]
    for ang in np.arange(c - 0.2, c + 0.2 + 1e-9, 0.05):
        sc = score(float(ang))
        if sc > best[1]:
            best = (float(ang), sc)
    c = best[0]
    for ang in np.arange(c - 0.05, c + 0.05 + 1e-9, 0.01):
        sc = score(float(ang))
        if sc > best[1]:
            best = (float(ang), sc)
    return best[0]


def line_center(profile, thresh_frac=0.55):
    mx = float(profile.max())
    if mx <= 0:
        return None, 0.0
    idx = np.where(profile >= thresh_frac * mx)[0]
    if len(idx) == 0:
        return None, 0.0
    pkm = int(np.argmax(profile))
    clusters = []
    s = idx[0]; p = idx[0]
    for i in idx[1:]:
        if i - p <= 2:
            p = i
        else:
            clusters.append((s, p)); s = i; p = i
    clusters.append((s, p))
    best = None
    for s, p in clusters:
        if s - 1 <= pkm <= p + 1:
            best = (s, p)
            break
    if best is None:
        best = max(clusters, key=lambda sp: profile[sp[0]:sp[1] + 1].sum())
    s, p = best
    w = np.clip(profile[s:p + 1] - 0.5 * mx, 1e-3, None)
    xs = np.arange(s, p + 1)
    return float((xs * w).sum() / w.sum()), mx


def estimate_global_offset(print_mask, spec, ox_mm, oy_mm, max_shift_mm=8.0):
    """Finds translation (dx,dy) px of the printed grid relative to the nominal spec positions."""
    H, W = print_mask.shape
    prof_y = print_mask.sum(axis=1).astype(np.float64)
    prof_x = print_mask.sum(axis=0).astype(np.float64)
    ys, xs = [], []
    L, Wd = spec["left"], spec["width"]
    for row in spec["rows"]:
        y = row["y_mm"]
        for yy in (y, y + row["lb"], y + row["cellH"]):
            ys.append((oy_mm + yy) * PXMM)
        n = row["ncols"]; cw = Wd / n
        for j in range(n + 1):
            xs.append((ox_mm + L + j * cw) * PXMM)
    ys = sorted(set(int(round(v)) for v in ys if 0 <= int(round(v)) < H))
    xs = sorted(set(int(round(v)) for v in xs if 0 <= int(round(v)) < W))
    rng = int(round(max_shift_mm * PXMM))

    def best_shift(prof, pos):
        n = len(prof)
        best = (0, -1.0)
        for sh in range(-rng, rng + 1):
            acc = 0.0; cnt = 0
            for p in pos:
                q = p + sh
                if 1 <= q < n - 1:
                    acc += max(prof[q - 1], prof[q], prof[q + 1]); cnt += 1
            sc = acc / max(1, cnt)
            if sc > best[1]:
                best = (sh, sc)
        return best[0]

    dy = best_shift(prof_y, ys)
    dx = best_shift(prof_x, xs)
    return dx, dy


def clean_components(clean, stats, cents, sub_shape, base_rel, block, prompt, gid, fix):
    """Second-pass component selection. Returns boolean keep array for labels 1..n-1."""
    n = len(stats)
    keep = [True] * n
    keep[0] = False
    comps = [(i, stats[i], cents[i]) for i in range(1, n)]

    def drop_below(lim):
        for i, st, ce in comps:
            if st[4] < lim:
                keep[i] = False

    def keep_largest():
        if comps:
            biggest = max(comps, key=lambda t: t[1][4])[0]
            for i, st, ce in comps:
                if i != biggest:
                    keep[i] = False

    def keep_rightmost_big(big_area):
        large = [c for c in comps if c[1][4] > big_area]
        if large:
            chosen = max(large, key=lambda t: t[2][0])[0]
            for i, st, ce in comps:
                if i != chosen:
                    keep[i] = False

    # explicit fix wins
    if fix:
        if fix.get("mode") == "largest":
            keep_largest(); return keep
        if fix.get("mode") == "rightmost_big":
            keep_rightmost_big(fix.get("big_area", 150)); return keep
        if "min_area" in fix:
            drop_below(fix["min_area"])
        if fix.get("mode") == "drop_small_near_baseline":
            for i, st, ce in comps:
                x, y, ww, hh, area = st
                if area <= fix.get("max_area", 90) and hh <= 7 and ww <= 40 and abs(ce[1] - base_rel) <= 9:
                    keep[i] = False
        return keep

    if block in ("lat_upper",):
        keep_largest()
    elif block in ("lat_lower",):
        if prompt in ("i", "j"):
            drop_below(20)
        else:
            keep_largest()
    elif block == "symbols":
        drop_below(20)
    elif block in ("english", "rus2", "links", "natural_links"):
        for i, st, ce in comps:
            x, y, ww, hh, area = st
            if area < 18:
                keep[i] = False
            elif area <= 90 and hh <= 7 and ww <= 40 and abs(ce[1] - base_rel) <= 9:
                keep[i] = False
    else:
        drop_below(12)
    return keep


def extract(scan_path, spec, out_dir, form_id_for_fixes=None, deskew="auto", auto_offset=True,
            ink_thresh=INK_THRESH, ink_mode="auto", verbose=True):
    os.makedirs(out_dir, exist_ok=True)
    gdir = os.path.join(out_dir, "glyphs")
    os.makedirs(gdir, exist_ok=True)
    img = cv2.imread(scan_path, cv2.IMREAD_COLOR)
    if img is None:
        raise SystemExit("scan not found: %s" % scan_path)
    if verbose:
        print("scan:", scan_path, img.shape)
    lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    B = img[..., 0].astype(np.int16); G = img[..., 1].astype(np.int16); R = img[..., 2].astype(np.int16)
    chroma = np.maximum(np.maximum(B, G), R) - np.minimum(np.minimum(B, G), R)
    print_mask = ((lum < PRINT_THRESH) & (chroma < PRINT_CHROMA))
    # Some scans (e.g. blue pen + blue-ish printing noise) still keep print lines dark & neutral enough.
    ang = 0.0
    if deskew == "auto":
        ang = estimate_skew(print_mask)
    elif deskew not in (None, "0", "none"):
        ang = float(deskew)
    if abs(ang) > 1e-4:
        h, w = img.shape[:2]
        M = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), ang, 1.0)
        img = cv2.warpAffine(img, M, (w, h), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))
        lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
        B = img[..., 0].astype(np.int16); G = img[..., 1].astype(np.int16); R = img[..., 2].astype(np.int16)
        chroma = np.maximum(np.maximum(B, G), R) - np.minimum(np.minimum(B, G), R)
        print_mask = ((lum < PRINT_THRESH) & (chroma < PRINT_CHROMA))
    if verbose:
        print("deskew angle: %.2f deg" % ang)
    H, W = lum.shape
    # Ink mask: luminance works for dark/black/blue pens (dark enough). For lighter colored ink (e.g. the
    # blue pen of the original form #2) lum<155 misses strokes -> auto-detect colored ink strokes and add them.
    if ink_mode == "auto":
        # Decide by the colour of the darkest strokes: neutral/black ink has blue-dominance near 0,
        # blue pen has a large fraction of dark pixels with blue > 22 (print-line fringes give ~0.15-0.2).
        dark = lum < 125
        blue_dom = (B - np.maximum(R, G)) > 22
        frac = float(blue_dom[dark].mean()) if dark.any() else 0.0
        ink_mode_eff = "blue" if (ink_thresh > 0 and frac > 0.27) else "lum"
        if verbose:
            print("ink auto: blue-dominant dark fraction %.2f -> %s" % (frac, ink_mode_eff))
    else:
        ink_mode_eff = ink_mode
    if ink_mode_eff == "blue":
        # blue/dark pen (original form #2): luminance + blue-dominant strokes (ignores neutral print fringes)
        ink_mask = (lum < ink_thresh) | (((B - np.maximum(R, G)) > 16) & (lum < 235))
    elif ink_mode_eff == "color":
        # any coloured pen: luminance + saturated darker strokes
        ink_mask = (lum < ink_thresh) | ((chroma > 32) & (lum < 212))
    else:
        ink_mask = (lum < ink_thresh)
    if verbose:
        print("ink mode: %s (ink pixels %.3f%% of page)" % (ink_mode, ink_mask.mean() * 100))
    ox_mm, oy_mm = spec.get("origin_mm", list(hc_forms.ORIGIN_MM))
    if auto_offset:
        dx, dy = estimate_global_offset(print_mask, spec, ox_mm, oy_mm)
        ox_mm += dx / PXMM; oy_mm += dy / PXMM
        if verbose:
            print("global offset correction: dx=%+d px (%.2f mm), dy=%+d px (%.2f mm) -> origin (%.2f, %.2f) mm" % (
                dx, dx / PXMM, dy, dy / PXMM, ox_mm, oy_mm))
    LEFT, WIDTH = spec["left"], spec["width"]

    def ex_px(xmm):
        return (ox_mm + xmm) * PXMM

    def ey_px(ymm):
        return (oy_mm + ymm) * PXMM

    def dark_frac_y(x0, x1, y_lo, y_hi):
        y_lo = max(0, int(round(y_lo))); y_hi = min(H, int(round(y_hi)))
        x0 = max(0, int(round(x0))); x1 = min(W, int(round(x1)))
        reg = print_mask[y_lo:y_hi, x0:x1]
        return reg.mean(axis=1), y_lo

    def dark_frac_x(x0, x1, y0, y1):
        x0 = max(0, int(round(x0))); x1 = min(W, int(round(x1)))
        y0 = max(0, int(round(y0))); y1 = min(H, int(round(y1)))
        reg = print_mask[y0:y1, x0:x1]
        return reg.mean(axis=0), x0

    fixes_all = KNOWN_FIXES.get(form_id_for_fixes or "", {})
    glyphs = []
    problems = []
    for row in spec["rows"]:
        ncols = row["ncols"]; cw_mm = WIDTH / ncols
        for ci, cell in enumerate(row["cells"]):
            gid = cell["id"]; prompt = cell["prompt"]; variant = int(cell.get("variant", 1) or 1)
            xl_e = ex_px(LEFT + ci * cw_mm); xr_e = ex_px(LEFT + (ci + 1) * cw_mm)
            cw_e = xr_e - xl_e
            yt_e = ey_px(row["y_mm"]); yb_e = ey_px(row["y_mm"] + row["cellH"])
            sep_e = ey_px(row["y_mm"] + row["lb"])
            xa = xl_e + 0.20 * cw_e; xb = xr_e - 0.20 * cw_e
            prof, base = dark_frac_y(xa, xb, yt_e - 55, yt_e + 55)
            yt, v_t = line_center(prof, 0.55)
            yt = base + yt if yt is not None else None
            prof, base = dark_frac_y(xa, xb, yb_e - 55, yb_e + 55)
            yb, v_b = line_center(prof, 0.55)
            yb = base + yb if yb is not None else None
            ysep = None; v_s = 0.0
            if yt is not None:
                s_lo = int(round(yt + 42)); s_hi = int(round(yt + 140))
                prof, base = dark_frac_y(xl_e + 4, xr_e - 4, s_lo, s_hi)
                ysep, v_s = line_center(prof, 0.55)
                ysep = base + ysep if ysep is not None else None
            ok = all(v is not None for v in (yt, yb, ysep)) and v_t > 0.30 and v_b > 0.30 and v_s > 0.28
            if not ok:
                problems.append((gid, "horiz", round(float(v_t or 0), 2), round(float(v_s or 0), 2), round(float(v_b or 0), 2)))
                yt = yt_e + 10; ysep = sep_e + 10; yb = yb_e + 10
            h_cell_px = yb - yt
            if not (0.82 * row["cellH"] * PXMM < h_cell_px < 1.15 * row["cellH"] * PXMM):
                problems.append((gid, "cellH_px", round(float(h_cell_px), 1)))
            ya = int(round(ysep + 8)); ybnd = int(round(yb - 6))
            prof, base = dark_frac_x(xl_e - 60, xl_e + 60, ya, ybnd)
            xl, v_l = line_center(prof, 0.55)
            xl = base + xl if xl is not None else None
            prof, base = dark_frac_x(xr_e - 60, xr_e + 60, ya, ybnd)
            xr, v_r = line_center(prof, 0.55)
            xr = base + xr if xr is not None else None
            if xl is None or xr is None or not (0.85 * cw_e < (xr - xl) < 1.12 * cw_e):
                problems.append((gid, "vert", xl, xr, round(cw_e, 1), v_l, v_r))
                xl = xl_e; xr = xr_e
            scale_x = (xr - xl) / cw_mm
            scale_y = (yb - yt) / row["cellH"]
            ix0 = int(round(xl)) + 6; ix1 = int(round(xr)) - 6
            iy0 = int(round(ysep)) + 6; iy1 = int(round(yb)) - 5
            if iy1 <= iy0 or ix1 <= ix0:
                problems.append((gid, "empty_box")); continue
            sub = ink_mask[iy0:iy1, ix0:ix1].astype(np.uint8)
            baseline_abs = yb - row["desc"] * scale_y
            base_rel = baseline_abs - iy0
            # pass 1: guide dots + border slivers + tiny specks
            n, labels, stats, cents = cv2.connectedComponentsWithStats(sub, 8)
            clean = sub.copy()
            for i in range(1, n):
                x, y, ww, hh, area = stats[i]
                cy_rel = cents[i][1]
                if area < 12:
                    clean[labels == i] = 0
                elif (x == 0 or x + ww == sub.shape[1]) and ww <= 3 and area <= 60:
                    clean[labels == i] = 0
                elif area <= 30 and ww <= 10 and hh <= 10 and abs(cy_rel - base_rel) <= 5.5:
                    clean[labels == i] = 0
            # pass 2: block rules / explicit fixes
            n2, labels2, stats2, cents2 = cv2.connectedComponentsWithStats(clean, 8)
            keep = clean_components(clean, stats2, cents2, sub.shape, base_rel, row["block"], prompt, gid,
                                    fixes_all.get(gid))
            for i in range(1, n2):
                if not keep[i]:
                    clean[labels2 == i] = 0
            ys, xs = np.where(clean > 0)
            g = dict(id=gid, prompt=prompt, variant=variant, block=row["block"], row=row["row"],
                     cell_px=dict(xl=float(xl), yt=float(yt), ysep=float(ysep), xr=float(xr), yb=float(yb)),
                     scale_x=float(scale_x), scale_y=float(scale_y), baseline_abs=float(baseline_abs),
                     n_components=int(n - 1))
            if len(xs) == 0:
                g["missing"] = True
                glyphs.append(g)
                problems.append((gid, "empty"))
                continue
            bx0, bx1 = int(xs.min()), int(xs.max()); by0, by1 = int(ys.min()), int(ys.max())
            px0, px1 = max(0, bx0 - 2), min(clean.shape[1], bx1 + 3)
            py0, py1 = max(0, by0 - 2), min(clean.shape[0], by1 + 3)
            crop = clean[py0:py1, px0:px1] * 255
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
            fname = re.sub(r"[^A-Za-z0-9_.-]", "_", gid) + ".npy"
            cv2.imwrite(os.path.join(gdir, fname.replace(".npy", ".png")), 255 - crop)
            np.save(os.path.join(gdir, fname), (crop > 0))
            g["crop_file"] = "glyphs/" + fname
            glyphs.append(g)

    # save meta + contacts
    meta = dict(form_id=spec["form_id"], scan=os.path.basename(scan_path), deskew_deg=float(ang),
                origin_mm=[float(ox_mm), float(oy_mm)], glyphs=glyphs)
    with open(os.path.join(out_dir, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    make_contacts(glyphs, gdir, os.path.join(out_dir, "contacts"))
    if verbose:
        miss = [g["id"] for g in glyphs if g.get("missing")]
        print("glyphs: %d, missing: %s, problems: %d" % (len(glyphs), miss, len(problems)))
        for p in problems[:25]:
            print("  ", p)
    return meta, problems


def make_contacts(glyphs, gdir, contacts_dir, cols=12, cell_w=120, cell_h=150):
    """Contact sheets per block for visual QA."""
    from PIL import Image, ImageDraw, ImageFont
    os.makedirs(contacts_dir, exist_ok=True)
    try:
        f = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 11)
    except Exception:
        f = ImageFont.load_default()
    blocks = []
    for g in glyphs:
        if g["block"] not in blocks:
            blocks.append(g["block"])
    saved = []
    for block in blocks:
        gg = [g for g in glyphs if g["block"] == block]
        rows = (len(gg) + cols - 1) // cols
        im = Image.new("RGB", (cols * cell_w + 10, rows * cell_h + 10), (245, 245, 245))
        d = ImageDraw.Draw(im)
        for i, g in enumerate(gg):
            r, c = divmod(i, cols)
            x0 = 5 + c * cell_w; y0 = 5 + r * cell_h
            d.rectangle([x0, y0, x0 + cell_w - 4, y0 + cell_h - 4], fill=(255, 255, 255), outline=(190, 190, 190))
            if g.get("missing"):
                d.text((x0 + 8, y0 + 40), "MISSING", fill=(200, 0, 0), font=f)
            else:
                npy = os.path.join(gdir, os.path.basename(g["crop_file"]))
                if os.path.exists(npy):
                    m = np.load(npy).astype(np.uint8) * 255
                    h, w = m.shape
                    sc = min((cell_w - 24) / max(1, w), (cell_h - 40) / max(1, h), 1.0)
                    nw, nh = max(1, int(w * sc)), max(1, int(h * sc))
                    mm = cv2.resize(255 - m, (nw, nh), interpolation=cv2.INTER_AREA)
                    pim = Image.fromarray(mm, mode="L").convert("RGB")
                    im.paste(pim, (x0 + (cell_w - 4 - nw) // 2, y0 + 22 + (cell_h - 32 - nh) // 2))
            d.text((x0 + 5, y0 + 3), g["prompt"], fill=(0, 0, 0), font=f)
            d.text((x0 + 5, y0 + cell_h - 20), g["id"][:20], fill=(130, 130, 130), font=f)
        p = os.path.join(contacts_dir, "contact_%s.png" % block)
        im.save(p)
        saved.append(p)
    return saved


def save_as_font(meta, problems, scan_path, font_id, name, role, home, append_forms=None):
    home = home or hc_store.default_home()
    prof = hc_store.ensure_store(home)
    fdir = hc_store.font_dir(font_id, home)
    gdir = os.path.join(fdir, "glyphs")
    fodir = os.path.join(fdir, "forms")
    os.makedirs(gdir, exist_ok=True)
    os.makedirs(fodir, exist_ok=True)
    out = []
    # glyphs were written to <out>/glyphs and meta is stored in <out>/meta.json
    for g in meta["glyphs"]:
        if g.get("missing"):
            continue
        fname = os.path.basename(g["crop_file"])
        base_no_ext = fname[:-4]
        for ext in (".npy", ".png"):
            s = os.path.join(meta["_glyph_dir"], base_no_ext + ext)
            d = os.path.join(gdir, base_no_ext + ext)
            if os.path.exists(s):
                shutil.copy2(s, d)
        block = g["block"]
        kind = BLOCK_TO_KIND.get(block, block)
        if block == "dp":
            kind = "digit" if g["prompt"].isdigit() else "symbol"
        e = dict(id=g["id"], prompt=g["prompt"], kind=kind, variant=int(g.get("variant", 1) or 1),
                 block=block, row=g.get("row", 0), w=int(g["w"]), h=int(g["h"]),
                 ink_h_mm=float(g["ink_h_mm"]), ink_w_mm=float(g["ink_w_mm"]),
                 ink_top_mm=float(g["ink_top_mm"]), ink_bottom_mm=float(g["ink_bottom_mm"]),
                 ink_bottom_above_cell_bottom_mm=float(g["ink_bottom_above_cell_bottom_mm"]),
                 ink_top_above_cell_bottom_mm=float(g["ink_top_above_cell_bottom_mm"]),
                 scale_x=float(g["scale_x"]), scale_y=float(g["scale_y"]),
                 crop_file="glyphs/" + fname, source=meta["form_id"])
        out.append(e)
    # scan copy
    scan_dst = os.path.join(fodir, meta["form_id"] + "_600dpi" + os.path.splitext(scan_path)[1].lower())
    if os.path.abspath(scan_path) != os.path.abspath(scan_dst):
        shutil.copy2(scan_path, scan_dst)

    # merge with existing font meta if the font register already exists (e.g. natural-A + natural-B)
    meta_path = os.path.join(fdir, "meta.json")
    if os.path.exists(meta_path) and append_forms:
        old = json.load(open(meta_path, encoding="utf-8"))
        keep = [e for e in old["glyphs"] if e.get("source") not in append_forms]
        out = keep + out
        sources = [s for s in old.get("sources", []) if s.get("form") not in append_forms]
        created = old.get("created", hc_store.today_str())
    else:
        sources = []
        created = hc_store.today_str()
    sources.append({"form": meta["form_id"], "scan": "forms/" + os.path.basename(scan_dst),
                    "glyphs": sum(1 for e in out if e.get("source") == meta["form_id"])})
    fmeta = dict(schema=1, font_id=font_id, name=name or font_id, role=role or "base", created=created,
                 sources=sources, glyphs=out, notes=meta.get("notes", ""))
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(fmeta, f, ensure_ascii=False, indent=1)
    variants, active, disabled, cov = hc_store.summarize_font_meta(fmeta)
    prof = hc_store.load_profile(home)
    prev = prof["fonts"].get(font_id, {})
    prof["fonts"][font_id] = {
        "name": fmeta["name"], "role": fmeta["role"], "path": "fonts/" + font_id,
        "created": created, "glyph_count": len(out), "active_count": active,
        "variants": variants, "disabled": disabled, "coverage": cov,
        "notes": fmeta.get("notes", ""),
    }
    if role == "base" and not prof["prefs"].get("base_font"):
        prof["prefs"]["base_font"] = font_id
    if role == "addon" and font_id not in prof["prefs"].setdefault("addons", []):
        prof["prefs"]["addons"].append(font_id)
    hc_store.save_profile(prof, home)
    hc_store.add_log(home, "Шрифт %s: добавлен %s (%d глифов, проблем %d), роль %s" % (
        font_id, meta["form_id"], len(out), len(problems), role))
    return fmeta


def main():
    ap = argparse.ArgumentParser(description="Spec-driven glyph extractor for filled forms (600 dpi)")
    ap.add_argument("--scan", required=True)
    ap.add_argument("--form", default=None, help="built-in form id (base-ru, base-lat, natural-a, natural-b)")
    ap.add_argument("--spec", default=None, help="spec json (alternative to --form)")
    ap.add_argument("--out", required=True, help="working dir for QA contacts + meta")
    ap.add_argument("--deskew", default="auto", help="'auto', 'none' or angle in degrees")
    ap.add_argument("--no-auto-offset", action="store_true")
    ap.add_argument("--ink-thresh", type=float, default=INK_THRESH)
    ap.add_argument("--ink-mode", choices=["auto", "lum", "blue", "color"], default="auto")
    ap.add_argument("--store", default=None)
    ap.add_argument("--save-font", default=None, help="save extracted glyphs as font id in the user store")
    ap.add_argument("--name", default=None)
    ap.add_argument("--role", choices=["base", "addon"], default="addon")
    ap.add_argument("--append-to", nargs="*", default=None,
                    help="form ids already in this font register to replace (e.g. natural-a natural-b)")
    args = ap.parse_args()
    if args.spec:
        spec = json.load(open(args.spec, encoding="utf-8"))
        form_id = spec.get("form_id")
    elif args.form:
        form_id = args.form
        spec = hc_forms.build_spec(form_id)
    else:
        raise SystemExit("pass --form or --spec")
    out_dir = os.path.abspath(args.out)
    meta, problems = extract(args.scan, spec, out_dir, form_id_for_fixes=form_id, deskew=args.deskew,
                             auto_offset=not args.no_auto_offset, ink_thresh=args.ink_thresh,
                             ink_mode=args.ink_mode)
    if args.save_font:
        meta["_out_dir"] = out_dir
        meta["_glyph_dir"] = os.path.join(out_dir, "glyphs")
        save_as_font(meta, problems, args.scan, args.save_font, args.name, args.role,
                     args.store, append_forms=args.append_to)
        print("saved font register:", args.save_font)


if __name__ == "__main__":
    main()
