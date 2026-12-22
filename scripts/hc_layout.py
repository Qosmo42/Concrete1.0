#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""hc_layout.py — store-backed layout/render engine for handwritten conspects.

Features:
  - loads one or more fonts (base + optional natural add-ons) from the local user store (hc_store.py);
  - any number of lowercase/uppercase/digit/symbol variants per character + Russian ligatures;
  - anti-repeat: a word repeated within 2 paragraphs is re-shaped (other variants, other ligature split);
  - two handwriting modes:
      clean   — neat: lines sit on the grid, tiny scatter, base font only;
      natural — lively: words float around the baseline, line slope/wave, word slant/scale, glyph
                size/slant/shear variation, 3-4% "ugly" glyph outliers; add-on variants if present;
  - per-sheet geometry (sheetN.json: baselines_front/back, dx_front/back, grid) — each physical sheet
    keeps its own calibration; side 2 is printed rotated 180 deg around the perforated-spine model;
  - previews (overview, on-grid overlay, duplex explainer) + 1-bit print-ready pages.

Usage (run with the project's .venv python, needs pillow numpy opencv-python-headless):
  python hc_layout.py --text work/pechat/extracted_text.md --sheets-dir work/sheets \
      --mode natural --out out/hc_test/natural --render
  python hc_layout.py ... --mode clean --out out/hc_test/clean --render
  python hc_layout.py ... --set word_dy=0.3 --set glyph_outlier_p=0.05   # override preset params
"""
import os
import sys
import json
import math
import random
import argparse
import re
from dataclasses import dataclass, field

import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont, ImageOps

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)
import hc_store  # noqa: E402

PXMM = 600.0 / 25.4
A4_W_MM, A4_H_MM = 210.0, 297.0
DESC_CYR = set("рудзцщф")
LAT_DESC = set("gjpqyf")
# body lowercase letters used for the x-height reference (no ascenders like б, no descenders, no ё)
XH_BODY_CHARS = set("авежзиклмнопстхчъыьэюя")
ARROW_CHARS = "→←↑↓"
ARROW_CCW = {"right": 0, "up": 1, "left": 2, "down": 3}
ARROW_BY_CHAR = {"→": "right", "←": "left", "↑": "up", "↓": "down"}
CH_BY_ARROW = {v: k for k, v in ARROW_BY_CHAR.items()}

# Generic symbol placement defaults (a font register can override per glyph via overrides.*)
DEFAULT_SYM_LIFT_MM = {
    "sym_comma": -1.20, "sym_hyphen": 1.25, "sym_endash": 1.20, "sym_emdash": 1.20,
    "sym_equals": 0.75, "sym_laquo": 1.25, "sym_raquo": 1.25, "sym_dquote": 1.75, "sym_apos": 1.80,
    "sym_degree": 2.10, "sym_asterisk": 1.55, "sym_plus": 0.15, "sym_lparen": -0.10, "sym_rparen": -0.10,
}
DEFAULT_SYM_CENTER_MM = {
    "→": 1.9, "←": 1.9, "↑": 1.9, "↓": 1.9, "^": 2.8, "☆": 2.65, "~": 2.0, "<": 1.9, ">": 1.9, "≈": 2.0,
}
DEFAULT_SYM_SCALE_MUL = {"sym_semicolon": 0.62}

# ---------------------------------------------------------------------------------------------
# Handwriting modes. Every number is a standard deviation of a Gaussian (mm / deg / fraction),
# except *_p (probability) and clamp_* (hard limits) and line_wave_amp (uniform range, mm).
# Override any key with --set key=value (JSON value) or a preset file (--preset-file file.json).
# ---------------------------------------------------------------------------------------------
MODE_PRESETS = {
    "clean": {
        "desc": "Аккуратный: строки ровные, минимальный разброс; только базовый шрифт",
        # line level
        "line_dy": 0.025, "line_slope_deg": 0.06, "line_wave_amp": [0.0, 0.035], "line_dx": 0.06,
        "page_slant_deg": 0.12, "page_slant_trend_deg": 0.15,
        # word level
        "word_dy": 0.08, "word_rot_deg": 0.35, "word_scale_x": 0.008, "word_scale_y": 0.008,
        "word_dx": 0.05, "word_outlier_p": 0.0,
        # glyph level
        "glyph_rot_deg": 0.45, "glyph_scale_x": 0.007, "glyph_scale_y": 0.007,
        "glyph_dx": 0.028, "glyph_dy": 0.035, "glyph_shear": 0.0,
        "glyph_outlier_p": 0.0, "p_liga": 1.0,
        # clamps
        "clamp_word_dy": 0.22, "clamp_word_rot": 0.9, "clamp_glyph_rot": 1.2, "clamp_scale": 0.022,
        "clamp_glyph_dx": 0.08, "clamp_glyph_dy": 0.09, "clamp_shear": 0.0, "clamp_rot_total": 3.0,
        "clamp_dy_total": 0.35, "wrap_safety_mm": 0.0, "use_addons": False, "copy_guard": True,
    },
    "natural": {
        "desc": "Естественный: буквы плавают около линии, наклон/размер/шаг варьируются, 3–4% букв-выскочек",
        # line level
        "line_dy": 0.07, "line_slope_deg": 0.26, "line_wave_amp": [0.08, 0.30], "line_dx": 0.22,
        "page_slant_deg": 0.45, "page_slant_trend_deg": 0.55,
        # word level
        "word_dy": 0.22, "word_rot_deg": 1.10, "word_scale_x": 0.020, "word_scale_y": 0.020,
        "word_dx": 0.22, "word_outlier_p": 0.02,
        # glyph level
        "glyph_rot_deg": 1.05, "glyph_scale_x": 0.020, "glyph_scale_y": 0.022,
        "glyph_dx": 0.060, "glyph_dy": 0.20, "glyph_shear": 0.020,
        "glyph_outlier_p": 0.035, "p_liga": 0.85,
        # clamps
        "clamp_word_dy": 0.70, "clamp_word_rot": 3.6, "clamp_glyph_rot": 3.2, "clamp_scale": 0.065,
        "clamp_glyph_dx": 0.16, "clamp_glyph_dy": 0.55, "clamp_shear": 0.05, "clamp_rot_total": 10.0,
        "clamp_dy_total": 1.35, "wrap_safety_mm": 0.8, "use_addons": True, "copy_guard": True,
    },
}


def clamp(v, a, b=None):
    if b is None:
        return max(-a, min(a, v))
    return max(a, min(b, v))


def gauss_clamped(rng, sigma, lim):
    return clamp(rng.gauss(0.0, sigma), lim)


@dataclass
class Glyph:
    gid: str
    prompt: str
    kind: str
    variant: int
    w_px: int
    h_px: int
    w_mm: float
    h_mm: float
    top_above_mm: float
    stamp: np.ndarray
    overrides: dict = field(default_factory=dict)


def _entry_top_above(entry):
    """Returns a function h_mm -> top_above_mm for a glyph metadata entry (depends on XH_FINAL)."""
    kind = entry.get("kind", "")
    prompt = entry.get("prompt", "")
    ov = entry.get("overrides") or {}
    gid = entry.get("id", "")
    lift = float(ov.get("lift_mm", DEFAULT_SYM_LIFT_MM.get(gid, 0.0)))

    def top(h_mm, xh_final):
        if kind in ("lower", "liga"):
            if any(c in DESC_CYR for c in prompt):
                return min(xh_final, h_mm)
            return h_mm
        if kind == "upper":
            return h_mm + lift
        if kind == "digit":
            return h_mm + lift
        if kind == "lat_lower":
            return min(xh_final, h_mm) if prompt in LAT_DESC else h_mm
        if kind == "lat_upper":
            return h_mm
        if kind == "symbol":
            c = float(ov.get("center_mm", DEFAULT_SYM_CENTER_MM.get(prompt, 0.0)))
            if c > 0.0:
                return c + h_mm / 2.0
            return h_mm + lift
        return h_mm

    return top


class Font:
    """Merges glyphs of one or several font registers from the user store."""

    def __init__(self, font_ids, S, home=None):
        self.S = float(S)
        self.home = home or hc_store.default_home()
        entries = []
        for fid in font_ids:
            meta = hc_store.load_font_meta(fid, self.home)
            fdir = hc_store.font_dir(fid, self.home)
            for e in meta["glyphs"]:
                if e.get("disabled") or e.get("missing"):
                    continue
                e = dict(e)
                e["_font_dir"] = fdir
                e["_font_id"] = fid
                entries.append(e)
        # x-height reference: body lowercase Cyrillic (non-descender, not ё), all available variants
        xh_vals = [e["ink_h_mm"] for e in entries
                   if e.get("kind") == "lower" and e["prompt"] in XH_BODY_CHARS and e.get("ink_h_mm", 0) > 0]
        if not xh_vals:
            raise SystemExit("font has no lowercase body glyphs — cannot compute x-height")
        self.XH_REF = float(np.median(xh_vals))
        self.XH_FINAL = self.XH_REF * self.S
        self.glyphs = {}
        self.lower, self.upper, self.digits = {}, {}, {}
        self.lat_upper, self.lat_lower, self.symbols, self.liga = {}, {}, {}, {}
        for e in entries:
            gid = e["id"]
            kind = e["kind"]
            prompt = e["prompt"]
            ov = e.get("overrides") or {}
            scale_mul = float(ov.get("scale_mul", DEFAULT_SYM_SCALE_MUL.get(gid, 1.0)))
            npy = os.path.join(e["_font_dir"], e["crop_file"])
            if not os.path.exists(npy):
                raise SystemExit("glyph file missing: %s" % npy)
            mask = np.load(npy).astype(bool)
            h0, w0 = mask.shape
            w_px = max(1, int(round(w0 * self.S * scale_mul)))
            h_px = max(1, int(round(h0 * self.S * scale_mul)))
            m = mask.astype(np.uint8) * 255
            if (w_px, h_px) != (w0, h0):
                interp = cv2.INTER_AREA if (w_px < w0 or h_px < h0) else cv2.INTER_LANCZOS4
                m = cv2.resize(m, (w_px, h_px), interpolation=interp)
            h_mm = h_px / PXMM
            w_mm = w_px / PXMM
            top_above = _entry_top_above(e)(h_mm, self.XH_FINAL)
            g = Glyph(gid, prompt, kind, int(e.get("variant", 1) or 1), w_px, h_px, w_mm, h_mm,
                      top_above, np.ascontiguousarray(m), ov)
            self.glyphs[gid] = g
            if kind == "lower":
                self.lower.setdefault(prompt, []).append(gid)
            elif kind == "upper":
                self.upper.setdefault(prompt, []).append(gid)
            elif kind == "digit":
                self.digits.setdefault(prompt, []).append(gid)
            elif kind == "lat_upper":
                self.lat_upper.setdefault(prompt, []).append(gid)
            elif kind == "lat_lower":
                self.lat_lower.setdefault(prompt, []).append(gid)
            elif kind == "symbol":
                self.symbols.setdefault(prompt, []).append(gid)
            elif kind == "liga":
                self.liga.setdefault(prompt, []).append(gid)
        # stable order by variant number
        for d in (self.lower, self.upper, self.digits, self.lat_upper, self.lat_lower, self.symbols, self.liga):
            for k in d:
                d[k].sort(key=lambda g: (self.glyphs[g].variant, g))
        # bullet marker: from bullet glyph if present, else from period
        per = None
        for cand in ("•", "·", "."):
            if cand in self.symbols:
                per = self.glyphs[self.symbols[cand][0]]
                break
        if per is None:
            raise SystemExit("font has no bullet/period symbol for list markers")
        self.glyphs["BULLET"] = Glyph("BULLET", "•", "bullet", 1, per.w_px, per.h_px, per.w_mm, per.h_mm,
                                      2.30, per.stamp, {})
        # arrow variants: native glyphs + rotations of every arrow direction present in the font
        self.arrow_variants = {}
        src = []  # (direction, gid)
        for ch, d in ARROW_BY_CHAR.items():
            for gid in self.symbols.get(ch, []):
                src.append((d, gid))
        for target_ch, target_dir in ARROW_BY_CHAR.items():
            variants = []
            base_glyphs = [gid for d, gid in src if d == target_dir]
            others = [gid for d, gid in src if d != target_dir]
            for gid in base_glyphs + others:
                sg = self.glyphs[gid]
                src_dir = ARROW_BY_CHAR.get(sg.prompt, target_dir)
                k = (ARROW_CCW[target_dir] - ARROW_CCW[src_dir]) % 4
                st = np.rot90(sg.stamp, k=k)
                h_px, w_px = st.shape
                h_mm = h_px / PXMM
                w_mm = w_px / PXMM
                c = float(DEFAULT_SYM_CENTER_MM.get(target_ch, 1.9))
                top_above = c + h_mm / 2.0
                vid = "arrvar_%s_%s_%d" % (target_dir, gid, k)
                if vid in self.glyphs:
                    vid += "_x"
                self.glyphs[vid] = Glyph(vid, target_ch, "arrowvar", 1, w_px, h_px, w_mm, h_mm,
                                         top_above, np.ascontiguousarray(st), {})
                variants.append(vid)
            if variants:
                self.arrow_variants[target_ch] = variants
        self.font_ids = list(font_ids)
        self.stats = dict(xh_ref_mm=self.XH_REF, xh_final_mm=self.XH_FINAL, glyphs=len(self.glyphs),
                          fonts=list(font_ids))


class Shaper:
    """Turns words into glyph ids: N variants per character, ligatures (also multi-variant),
    random ligature skipping in natural mode.

    Anti-copy guard ("same-looking words nearby"): every shaped word is kept in a sliding window
    measured in characters (~1 page of notes). Before shaping the next word, the shaper finds
    * exact repeats     (same alphabetic core, case-insensitive, window EXACT_WINDOW), and
    * same-root words   (core common prefix >= LCP_MIN: Формат/Форматирование, Электронные/Электронных,
                         данных/данные, Изменение/изменить, ... window ROOT_WINDOW).
    For every such conflict the word is shaped to differ in BOTH letter variants and ligature split
    inside the shared prefix: the guard tries the normal shaping plus constrained candidates (avoid
    the previous variants by position, avoid the previous ligatures in the prefix / whole word, split
    all ligatures) and keeps the least constrained candidate that is different enough from every
    conflict (or the most different one if none reaches the threshold). Only alphabetic core
    positions are compared, so "(Главная" / "Главная" / "главная" count as the same word."""

    EXACT_WINDOW = 1000      # characters (~1 page of notes)
    ROOT_WINDOW = 1000
    SHORT_WINDOW = 700       # for 3-letter cores
    LCP_MIN = 4              # common prefix length to treat words as same-root / visually similar
    STRONG_MIN_LEN = 4
    LONG_WINDOW_PRUNE = 2800
    EXACT_THRESHOLD = 0.72
    ROOT_THRESHOLD = 0.62

    def __init__(self, font, seed, mode_cfg):
        self.font = font
        self.rng = random.Random(seed)
        self.p_liga = float(mode_cfg.get("p_liga", 1.0))
        self.enabled = bool(mode_cfg.get("copy_guard", True))
        self.last_variant = {}
        self.last_arrow = {}
        self.last_liga = {}
        self.liga_lens = sorted({len(k) for k in font.liga}, reverse=True)
        self.history = {}    # lowercase alphabetic core -> last record (introspection/tests)
        self.recent = []     # records of words in reading order (pruned by character window)
        self.cursor = 0      # running character position
        self.stats = dict(guarded_words=0, forced=0, exact_conflicts=0, root_conflicts=0)

    # ---------------- low-level picking ----------------
    def _pick(self, key, ids, avoid=None):
        ids = [g for g in ids if g in self.font.glyphs]
        if not ids:
            raise ValueError("no glyph candidates for %r" % key)
        if len(ids) == 1:
            chosen = ids[0]
        else:
            last = self.last_variant.get(key)
            av = avoid or ()
            cand = [g for g in ids if g != last and g not in av]
            if not cand:
                cand = [g for g in ids if g != last] or [g for g in ids if g not in av] or ids
            chosen = self.rng.choice(cand)
        self.last_variant[key] = chosen
        return chosen

    def _pick_arrow(self, ch):
        variants = self.font.arrow_variants.get(ch)
        if not variants:
            raise ValueError("No glyph for character %r (arrow)" % ch)
        prev = self.last_arrow.get(ch)
        cand = [v for v in variants if v != prev] or variants
        weights = [2.0 if v == variants[0] else 1.0 for v in cand]
        tot = sum(weights)
        r = self.rng.random() * tot
        acc = 0.0
        chosen = cand[-1]
        for v, w in zip(cand, weights):
            acc += w
            if r <= acc:
                chosen = v
                break
        self.last_arrow[ch] = chosen
        return chosen

    def _pick_liga(self, sub, ids):
        if len(ids) == 1:
            return ids[0]
        prev = self.last_liga.get(sub)
        cand = [g for g in ids if g != prev] or ids
        chosen = self.rng.choice(cand)
        self.last_liga[sub] = chosen
        return chosen

    def _shape_once(self, word, reset_context=True, avoid_prev=None, avoid_ligas=None, p_liga=None):
        if reset_context:
            self.last_variant = {}
        avoid_prev = avoid_prev or {}
        avoid_ligas = avoid_ligas or set()
        if p_liga is None:
            p_liga = self.p_liga
        out, ligas, spos = [], [], []
        i, n = 0, len(word)
        F = self.font

        def is_cyr_lower(ch):
            return ("а" <= ch <= "я") or ch == "ё"

        while i < n:
            ch = word[i]
            if is_cyr_lower(ch):
                matched = None
                if p_liga > 0.0 and self.rng.random() <= p_liga:
                    for L in self.liga_lens:
                        if i + L > n:
                            continue
                        sub = word[i:i + L]
                        if all(is_cyr_lower(c) for c in sub) and sub in F.liga and sub not in avoid_ligas:
                            matched = (self._pick_liga(sub, F.liga[sub]), L, sub)
                            break
                if matched:
                    out.append(matched[0])
                    ligas.append((i, matched[2]))
                    spos.append(i)
                    i += matched[1]
                    self.last_variant = {}
                    continue
                if ch not in F.lower:
                    raise ValueError("No glyph for character %r (U+%04X) in word %r — add it to the form/font "
                                     "or run char_inventory.py" % (ch, ord(ch), word))
                gid = self._pick(ch, F.lower[ch], avoid=avoid_prev.get(i))
                out.append(gid); spos.append(i); i += 1
            elif "А" <= ch <= "Я" or ch == "Ё":
                out.append(self._pick(ch, F.upper.get(ch, []), avoid=avoid_prev.get(i)))
                spos.append(i); i += 1; self.last_variant = {}
            elif "A" <= ch <= "Z":
                out.append(self._pick(ch, F.lat_upper.get(ch, []), avoid=avoid_prev.get(i)))
                spos.append(i); i += 1; self.last_variant = {}
            elif "a" <= ch <= "z":
                out.append(self._pick(ch, F.lat_lower.get(ch, []), avoid=avoid_prev.get(i)))
                spos.append(i); i += 1; self.last_variant = {}
            elif ch in F.digits:
                out.append(self._pick(ch, F.digits[ch], avoid=avoid_prev.get(i)))
                spos.append(i); i += 1; self.last_variant = {}
            elif ch in ARROW_CHARS:
                out.append(self._pick_arrow(ch))
                spos.append(i); i += 1; self.last_variant = {}
            elif ch in F.symbols:
                out.append(self._pick("sym:" + ch, F.symbols[ch], avoid=avoid_prev.get(i)))
                spos.append(i); i += 1; self.last_variant = {}
            else:
                raise ValueError("No glyph for character %r (U+%04X) in word %r — add it to the form/font "
                                 "or run char_inventory.py" % (ch, ord(ch), word))
        return out, ligas, spos

    # ---------------- anti-copy guard helpers ----------------
    def _has_variants(self, ch):
        F = self.font
        for d in (F.lower, F.upper, F.digits, F.lat_lower, F.lat_upper):
            if ch in d:
                return len(d[ch]) > 1
        return False

    def _info(self, word, lead, cand):
        gids, ligas, spos = cand
        cover, single, pos_gid = {}, {}, {}
        for p, g in zip(spos, gids):
            gg = self.font.glyphs[g]
            rel = p - lead
            if 0 <= rel:
                pos_gid[rel] = g
            if gg.kind == "liga":
                for k in range(len(gg.prompt)):
                    r = p + k - lead
                    if r >= 0:
                        cover[r] = gg.prompt
            else:
                if rel >= 0:
                    single[rel] = g
        return dict(gids=list(gids), ligas=list(ligas), spos=list(spos), cover=cover, single=single,
                    pos_gid=pos_gid, liga_prompts=set(sub for _, sub in ligas))

    def _distance(self, word, lead, info, rec, L):
        """0 = identical / as similar as possible, 1 = as different as possible in shared prefix [0, L)."""
        if info["gids"] == rec["gids"]:
            return 0.0
        compared = 0; diff = 0
        for i in range(L):
            g1 = info["single"].get(i); g2 = rec["single"].get(i)
            if g1 is not None and g2 is not None and self._has_variants(word[lead + i]):
                compared += 1
                if g1 != g2:
                    diff += 1
        if compared:
            d_var = diff / float(compared)
        else:
            c1 = set(info["cover"].get(i) for i in range(L) if i in info["cover"])
            c2 = set(rec["cover"].get(i) for i in range(L) if i in rec["cover"])
            d_var = 1.0 if c1 != c2 else 0.0
        conf_ligas = set(rec["cover"][i] for i in range(L) if i in rec["cover"])
        cand_ligas = set(info["cover"][i] for i in range(L) if i in info["cover"])
        if conf_ligas:
            d_liga = 1.0 - len(conf_ligas & cand_ligas) / float(len(conf_ligas))
        else:
            # conflict had no ligature in the prefix: introducing one is a structural difference,
            # having none on both sides is neutral (not a free bonus for the variant score)
            d_liga = 1.0 if cand_ligas else 0.5
        return 0.6 * d_var + 0.4 * d_liga

    @staticmethod
    def _core(word):
        """Alphabetic core of the token (leading/trailing punctuation stripped) + its offset in the word."""
        a, b = 0, len(word)
        while a < b and not word[a].isalnum():
            a += 1
        while b > a and not word[b - 1].isalnum():
            b -= 1
        return word[a:b], a

    def shape_word(self, word, reset_context=True, para_idx=None):
        core, lead = self._core(word)
        key = core.lower()
        self.cursor += len(word) + 1
        pos = self.cursor
        self.recent = [r for r in self.recent if pos - r["pos"] <= self.LONG_WINDOW_PRUNE]
        conflicts = []
        if self.enabled and len(key) >= 3:
            strong = len(key) >= self.STRONG_MIN_LEN
            can_vary = any(self._has_variants(ch) for ch in core)
            if can_vary:
                w_exact = self.EXACT_WINDOW if strong else self.SHORT_WINDOW
                exact = [r for r in reversed(self.recent)
                         if r["key"] == key and pos - r["pos"] <= w_exact][:5]
                roots = []
                if strong:
                    for r in reversed(self.recent):
                        if pos - r["pos"] > self.ROOT_WINDOW:
                            break
                        if r["key"] != key:
                            L = _lcp(key, r["key"])
                            if L >= self.LCP_MIN:
                                roots.append((r, L))
                                if len(roots) >= 4:
                                    break
                for r in exact:
                    conflicts.append((r, len(key), self.EXACT_THRESHOLD if strong else 0.01, "exact"))
                for r, L in roots:
                    conflicts.append((r, L, self.ROOT_THRESHOLD, "root"))
        cands = [(self._shape_once(word, reset_context=reset_context), self.p_liga)]
        if conflicts:
            avoid_prev = {}
            prefix_ligas = set()
            all_ligas = set()
            for r, L, _thr, _kind in conflicts:
                for rel, g in r["pos_gid"].items():
                    if rel < L:
                        avoid_prev.setdefault(rel + lead, set()).add(g)
                for st, sub in r["ligas"]:
                    rel_st = st - r["lead"]
                    all_ligas.add(sub)
                    if 0 <= rel_st < L:
                        prefix_ligas.add(sub)
            p_base = min(self.p_liga, 0.85)
            all_liga_prompts = set(self.font.liga)
            schemes = [
                (prefix_ligas, 0.65),
                (prefix_ligas, 0.45),
                (all_ligas, 0.50),
                (all_ligas, 0.30),
                (all_liga_prompts, 0.0),
                (prefix_ligas, 0.75),
                (prefix_ligas, 0.55),
                (all_ligas, 0.65),
                (all_liga_prompts, 0.15),
            ]
            for al, pl in schemes:
                pl_eff = min(p_base, pl)
                self.last_variant = {}
                cand = self._shape_once(word, reset_context=True, avoid_prev=avoid_prev,
                                        avoid_ligas=al, p_liga=pl_eff)
                cands.append((cand, pl_eff))
        evaluated = []
        for idx, (cand, pl) in enumerate(cands):
            info = self._info(word, lead, cand)
            if conflicts:
                dists = [self._distance(word, lead, info, r, L) for r, L, _t, _k in conflicts]
                ok = all(d >= thr for d, (_r, _L, thr, _k) in zip(dists, conflicts))
                margin = min(d - thr for d, (_r, _L, thr, _k) in zip(dists, conflicts))
            else:
                ok, margin = True, 1.0
            evaluated.append(dict(idx=idx, cand=cand, info=info, pl=pl, ok=ok, margin=margin))
        if conflicts:
            self.stats["guarded_words"] += 1
            self.stats["exact_conflicts"] += sum(1 for c in conflicts if c[3] == "exact")
            self.stats["root_conflicts"] += sum(1 for c in conflicts if c[3] == "root")
            passed = [e for e in evaluated if e["ok"]]
            if passed:
                best_pl = max(e["pl"] for e in passed)
                pick = max([e for e in passed if e["pl"] == best_pl], key=lambda e: (e["margin"], -e["idx"]))
            else:
                self.stats["forced"] += 1
                pick = max(evaluated, key=lambda e: (e["margin"], e["pl"], -e["idx"]))
        else:
            pick = evaluated[0]
        info = pick["info"]
        rec = dict(pos=pos, para=para_idx, key=key, word=word, lead=lead, gids=info["gids"],
                   ligas=[(st - lead, sub) for st, sub in info["ligas"]], spos=info["spos"],
                   pos_gid=info["pos_gid"], cover=info["cover"], single=info["single"],
                   liga_prompts=info["liga_prompts"])
        self.recent.append(rec)
        self.history[key] = rec
        return info["gids"]


def _lcp(a, b):
    n = min(len(a), len(b))
    i = 0
    while i < n and a[i] == b[i]:
        i += 1
    return i


def gap_between(font, prev_gid, cur_gid, gap_mm):
    pp = font.glyphs[prev_gid].prompt if prev_gid in font.glyphs else ""
    cp = font.glyphs[cur_gid].prompt if cur_gid in font.glyphs else ""
    prev_last = pp[-1] if pp else ""
    cur_first = cp[0] if cp else ""
    if cur_first in ".,;:!?…":
        return 0.16
    if cur_first in ")]»":
        return 0.18
    if cur_first in "”\"'":
        return 0.18
    if prev_last in "([«":
        return 0.16
    if prev_last in ".,;:!?…":
        return 0.18
    if cur_gid.startswith("arrvar_") or prev_gid.startswith("arrvar_"):
        return 0.30
    return gap_mm


def glyphs_width(font, gids, gap_mm):
    w = 0.0
    for k, gid in enumerate(gids):
        w += font.glyphs[gid].w_mm
        if k > 0:
            w += gap_between(font, gids[k - 1], gid, gap_mm)
    return w


def place_glyphs(font, gids, x_start, gap_mm):
    out, x = [], x_start
    for k, gid in enumerate(gids):
        if k > 0:
            x += gap_between(font, gids[k - 1], gid, gap_mm)
        out.append((gid, x))
        x += font.glyphs[gid].w_mm
    return out, x


@dataclass
class Line:
    kind: str
    x_start: float
    rest_x: float
    text: str = ""
    glyphs: list = field(default_factory=list)
    x_end: float = 0.0
    prefix: list = field(default_factory=list)
    page: int = -1
    line_in_page: int = -1
    baseline: float = 0.0


def page_side(page_idx):
    """odd pages (1,3,5,..) are printed on the FRONT side of physical sheets, even pages on the BACK side."""
    return 1 if page_idx % 2 == 0 else 2


def rotate_180_about(img, cx_mm, cy_mm, fill=255):
    """Rotate an A4-size image 180 deg about the page point (cx_mm, cy_mm) (not necessarily page center)."""
    Wp, Hp = img.size
    rot = img.rotate(180)
    dx = int(round((2.0 * cx_mm - A4_W_MM) * PXMM))
    dy = int(round((2.0 * cy_mm - A4_H_MM) * PXMM))
    out = Image.new(img.mode, (Wp, Hp), fill)
    out.paste(rot, (dx, dy))
    return out


class SheetGeom:
    """Per-sheet geometry: logical (reading-view) baselines for both sides, x shifts, print rotation."""

    def __init__(self, sh, x_left, x_right, back_ax_ay=(200.83, 292.72)):
        self.sh = sh
        self.sheet = sh.get("sheet")
        gf = sh["grid_front"]
        self.mh, self.mv = float(gf["slope_h"]), float(gf["slope_v"])
        self.y97 = list(gf["y97"])
        self.x145 = list(gf["x145"])
        self.baselines_front = list(sh["baselines_front"])
        b2 = list(sh["baselines_back"])
        s2sum = b2[0] + b2[-1]
        n = len(b2)
        self.nlines = n
        baselines_back_logical = [s2sum - b2[n - 1 - i] for i in range(n)]
        self.baselines = {1: self.baselines_front, 2: baselines_back_logical}
        self.dx = {1: float(sh.get("dx_front", 0.0)), 2: float(sh.get("dx_back", 0.0))}
        self.x_left, self.x_right = x_left, x_right
        self.rot_cx = 0.5 * (x_left + x_right) + self.dx[2]
        self.rot_cy = 0.5 * (self.baselines[2][0] + self.baselines[2][-1])
        axis_x, axis_y = back_ax_ay
        ybt = float(sh.get("y_back_trim", 0.0))
        # back grid in feed view (as scanned) and rotated-180 relation (kept for previews)
        self.grid = {
            1: dict(y97=list(self.y97), slope_h=self.mh, x145=list(self.x145), slope_v=self.mv),
            2: dict(y97=[axis_y - y - self.mh * (axis_x - 194.0) - ybt for y in reversed(self.y97)],
                    slope_h=self.mh,
                    x145=[axis_x - x - self.mv * (axis_y - 290.0) for x in reversed(self.x145)],
                    slope_v=self.mv),
        }


def render_page_upright(font, pg, side, page_idx, geom, cfg, seed, x_left, x_right, stats):
    """Reader-orientation page on an A4 canvas. Every line/word/glyph gets deterministic layered scatter."""
    bl = geom.baselines[side]
    dxs = geom.dx[side]
    Wp = int(round(A4_W_MM * PXMM))
    Hp = int(round(A4_H_MM * PXMM))
    img = np.full((Hp, Wp), 255, np.uint8)
    PAD = 24
    band_mid = 0.5 * (x_left + x_right) + dxs

    def stamp_region(stamp, x_px, y_px):
        h, w = stamp.shape
        x0 = int(round(x_px)); y0 = int(round(y_px)); x1 = x0 + w; y1 = y0 + h
        if x1 <= 0 or y1 <= 0 or x0 >= Wp or y0 >= Hp:
            return
        sx0 = max(0, -x0); sy0 = max(0, -y0); dx0 = max(0, x0); dy0 = max(0, y0)
        dx1 = min(Wp, x1); dy1 = min(Hp, y1)
        sub = stamp[sy0:sy0 + (dy1 - dy0), sx0:sx0 + (dx1 - dx0)]
        reg = img[dy0:dy1, dx0:dx1]
        np.minimum(reg, 255 - sub, out=reg)

    n_lines = len(bl)
    page_rng = random.Random((seed * 100003 + page_idx * 7919 + 13) & 0x7FFFFFFF)
    page_slant = gauss_clamped(page_rng, cfg["page_slant_deg"], 3.0 * max(cfg["page_slant_deg"], 1e-6))
    page_trend = gauss_clamped(page_rng, cfg["page_slant_trend_deg"],
                               3.0 * max(cfg["page_slant_trend_deg"], 1e-6))
    amp_lo, amp_hi = cfg["line_wave_amp"]
    rot_lim = cfg["clamp_rot_total"]
    for ln in pg:
        by = bl[ln.line_in_page]
        li = ln.line_in_page
        rng = random.Random((seed * 1000003 + page_idx * 7919 + li * 131 + side * 17) & 0x7FFFFFFF)
        # ---- line-level modifiers ----
        line_dy = gauss_clamped(rng, cfg["line_dy"], 3.0 * max(cfg["line_dy"], 1e-6) + 1e-9)
        slope = math.tan(math.radians(gauss_clamped(rng, cfg["line_slope_deg"],
                                                    3.0 * max(cfg["line_slope_deg"], 1e-6) + 1e-9)))
        amp = rng.uniform(amp_lo, amp_hi) if amp_hi > 0 else 0.0
        wave_len = rng.uniform(65.0, 125.0)
        phase = rng.uniform(0.0, 2.0 * math.pi)
        line_dx = gauss_clamped(rng, cfg["line_dx"], 3.0 * max(cfg["line_dx"], 1e-6) + 1e-9)
        slant_line = page_slant + page_trend * ((li / max(1, n_lines - 1)) - 0.5)
        k_wave = 2.0 * math.pi / wave_len

        placements = [(gid, gx + dxs) for gid, gx in ln.prefix] + [(gid, gx + dxs) for gid, gx in ln.glyphs]
        prev_end = None
        wpar = None
        for gid, gx in placements:
            g = font.glyphs[gid]
            new_word = (prev_end is None) or (gx - prev_end > 0.95)
            if new_word:
                dx_w = gauss_clamped(rng, cfg["word_dx"], 3.0 * max(cfg["word_dx"], 1e-6) + 1e-9)
                dy_w = gauss_clamped(rng, cfg["word_dy"], cfg["clamp_word_dy"])
                rot_w = gauss_clamped(rng, cfg["word_rot_deg"], cfg["clamp_word_rot"])
                sx_w = 1.0 + gauss_clamped(rng, cfg["word_scale_x"], cfg["clamp_scale"])
                sy_w = 1.0 + gauss_clamped(rng, cfg["word_scale_y"], cfg["clamp_scale"])
                if cfg["word_outlier_p"] > 0.0 and rng.random() < cfg["word_outlier_p"] \
                        and g.kind not in ("bullet", "symbol", "arrowvar"):
                    sgn = 1.0 if rng.random() < 0.5 else -1.0
                    rot_w += sgn * rng.uniform(2.0, 4.0)
                    dy_w += (1.0 if rng.random() < 0.5 else -1.0) * rng.uniform(0.25, 0.6)
                wpar = (dx_w, dy_w, rot_w, sx_w, sy_w)
            dx_w, dy_w, rot_w, sx_w, sy_w = wpar

            # ---- glyph-level modifiers ----
            x_nom = gx + line_dx + dx_w
            u = x_nom - band_mid
            arg = k_wave * u + phase
            dy_line = line_dy + slope * u + amp * math.sin(arg)
            line_rot = math.degrees(math.atan(slope + amp * k_wave * math.cos(arg))) if amp > 0 or slope != 0 else 0.0
            dx_g = gauss_clamped(rng, cfg["glyph_dx"], cfg["clamp_glyph_dx"])
            dy_g = gauss_clamped(rng, cfg["glyph_dy"], cfg["clamp_glyph_dy"])
            rot = rot_w + slant_line + line_rot + gauss_clamped(rng, cfg["glyph_rot_deg"], cfg["clamp_glyph_rot"])
            sx = sx_w * (1.0 + gauss_clamped(rng, cfg["glyph_scale_x"], cfg["clamp_scale"]))
            sy = sy_w * (1.0 + gauss_clamped(rng, cfg["glyph_scale_y"], cfg["clamp_scale"]))
            shear = gauss_clamped(rng, cfg["glyph_shear"], cfg["clamp_shear"]) if cfg["clamp_shear"] > 0 else 0.0
            dy_total = dy_line + dy_w + dy_g
            outlier = 0
            if cfg["glyph_outlier_p"] > 0.0 and g.kind not in ("symbol", "arrowvar", "bullet"):
                p_out = cfg["glyph_outlier_p"] * (0.5 if g.kind == "liga" else 1.0)
                if rng.random() < p_out:
                    outlier = 1
                    r = rng.random()
                    sgn = 1.0 if rng.random() < 0.5 else -1.0
                    if r < 0.45:      # выскочка: крупнее/выше, садится ниже линии
                        sy *= rng.uniform(1.06, 1.18)
                        sx *= rng.uniform(0.95, 1.10)
                        dy_total += rng.uniform(0.10, 0.55)
                        rot += sgn * rng.uniform(1.5, 5.0)
                    elif r < 0.70:    # мелкая/сжатая буква
                        sx *= rng.uniform(0.84, 0.93)
                        sy *= rng.uniform(0.88, 0.95)
                        dy_total -= rng.uniform(0.05, 0.35)
                        rot += sgn * rng.uniform(1.5, 4.0)
                    else:             # перекошенная/сдвинутая
                        rot += sgn * rng.uniform(2.5, 6.0)
                        dy_total += sgn * rng.uniform(0.25, 0.70)
                        sx *= rng.uniform(0.94, 1.08)
            rot = clamp(rot, rot_lim)
            sx = clamp(sx, 0.72, 1.30)
            sy = clamp(sy, 0.72, 1.30)
            shear = clamp(shear, 0.075)
            dy_total = clamp(dy_total, cfg["clamp_dy_total"])

            stats["n"] += 1
            stats["dy"].append(dy_total)
            stats["rot"].append(rot)
            stats["sx"].append(sx)
            stats["sy"].append(sy)
            stats["outliers"] += outlier

            # ---- affine transform around baseline anchor (cx, cy) ----
            st = g.stamp
            h, w = st.shape
            cx = w / 2.0
            cy = g.top_above_mm * PXMM
            R = cv2.getRotationMatrix2D((0.0, 0.0), rot, 1.0)[:, :2]
            B = np.array([[sx, -shear * sx], [0.0, sy]], dtype=np.float64)
            A = R @ B
            t = np.array([cx + PAD, cy + PAD], dtype=np.float64) - A @ np.array([cx, cy], dtype=np.float64)
            M = np.hstack([A, t.reshape(2, 1)])
            out = cv2.warpAffine(st, M, (w + 2 * PAD, h + 2 * PAD), flags=cv2.INTER_LINEAR, borderValue=0)
            px = (x_nom + dx_g) * PXMM - PAD
            py = (by + dy_total) * PXMM - cy - PAD
            stamp_region(out, px, py)
            prev_end = gx + g.w_mm
    return Image.fromarray(img, mode="L")


def grid_background(geom, side, px_per_mm=4.0, reading_view=True):
    Wp = int(round(A4_W_MM * px_per_mm)); Hp = int(round(A4_H_MM * px_per_mm))
    bg = Image.new("RGB", (Wp, Hp), (255, 255, 250))
    d = ImageDraw.Draw(bg)
    gg = geom.grid[side]
    m = gg["slope_h"]
    for y97 in gg["y97"]:
        if not (-5 <= y97 <= 305):
            continue
        ya = y97 + m * (0.0 - 97.0); yb = y97 + m * (A4_W_MM - 97.0)
        d.line([(0, ya * px_per_mm), (Wp - 1, yb * px_per_mm)], fill=(186, 220, 238), width=1)
    vm = gg["slope_v"]
    for x145 in gg["x145"]:
        if not (-5 <= x145 <= 215):
            continue
        xa = x145 + vm * (0.0 - 145.0); xb = x145 + vm * (A4_H_MM - 145.0)
        d.line([(xa * px_per_mm, 0), (xb * px_per_mm, Hp - 1)], fill=(186, 220, 238), width=1)
    if side == 2 and reading_view:
        bg = rotate_180_about(bg, geom.rot_cx, geom.rot_cy, fill=(255, 255, 250))
    return bg


def overlay_text_on_grid(geom, upright_img, side, px_per_mm=4.0):
    bg = grid_background(geom, side, px_per_mm, reading_view=True)
    txt = upright_img.resize(bg.size, Image.LANCZOS).convert("L")
    mask = ImageOps.invert(txt)
    bg.paste(Image.new("RGB", bg.size, (18, 18, 22)), (0, 0), mask)
    return bg


def main():
    ap = argparse.ArgumentParser(description="Store-backed handwritten conspect layout/render")
    ap.add_argument("--store", default=None, help="store dir (default HC_HOME / ~/.config/opencode/handwritten-conspect)")
    ap.add_argument("--font", default=None, help="base font id (default: prefs.base_font from store)")
    ap.add_argument("--addons", default=None, help="comma list of addon font ids (default: prefs.addons; '' to disable)")
    ap.add_argument("--text", required=True, help="text file (paragraphs; '#...' lines ignored; '- ' bullets)")
    ap.add_argument("--sheets-dir", default=None, help="directory with sheetN.json calibration files")
    ap.add_argument("--sheet-json", default=None, help="single sheet geometry json (alternative to --sheets-dir)")
    ap.add_argument("--back-ax-ay", default="auto",
                    help="180-deg back-grid axis constants AX,AY (mm); 'auto' = from store device profile, else 200.83,292.72")
    ap.add_argument("--mode", choices=sorted(MODE_PRESETS), default=None, help="handwriting mode (default: prefs.mode)")
    ap.add_argument("--preset-file", default=None, help="JSON file with parameter overrides for the mode")
    ap.add_argument("--set", action="append", default=[], metavar="KEY=VALUE",
                    help="override one scatter parameter (JSON value), repeatable")
    ap.add_argument("--seed", type=int, default=None)
    ap.add_argument("--scale", type=float, default=0.88)
    ap.add_argument("--space", type=float, default=2.35)
    ap.add_argument("--gap", type=float, default=0.36)
    ap.add_argument("--first-indent", type=float, default=8.0)
    ap.add_argument("--bullet-indent", type=float, default=4.8)
    ap.add_argument("--left", type=float, default=14.0)
    ap.add_argument("--right", type=float, default=185.0)
    ap.add_argument("--keep-together", action="store_true", default=False)
    ap.add_argument("--pages", default=None, help="comma list/ranges of pages to render, e.g. 1,3 or 1-2 (default: all)")
    ap.add_argument("--out", default=None, help="output dir (required with --render)")
    ap.add_argument("--tag", default="", help="suffix for meta file name (meta<tag>.json)")
    ap.add_argument("--render", action="store_true", help="render pages & previews (otherwise only paginate/report)")
    ap.add_argument("--list-paras", action="store_true")
    ap.add_argument("--dump-placements", action="store_true", help="save per-glyph placement diagnostics")
    args = ap.parse_args()

    home = args.store or hc_store.default_home()
    prof = hc_store.ensure_store(home)
    prefs = prof.get("prefs", {})
    mode = args.mode or prefs.get("mode", "natural")
    cfg = dict(MODE_PRESETS[mode])
    if args.preset_file:
        cfg.update(json.load(open(args.preset_file, encoding="utf-8")))
    for kv in args.set:
        if "=" not in kv:
            raise SystemExit("--set expects KEY=VALUE, got %r" % kv)
        k, v = kv.split("=", 1)
        if k not in MODE_PRESETS[mode]:
            raise SystemExit("unknown parameter %r (known: %s)" % (k, ", ".join(sorted(MODE_PRESETS[mode]))))
        try:
            cfg[k] = json.loads(v)
        except Exception:
            cfg[k] = v
    base_font = args.font or prefs.get("base_font")
    if not base_font:
        raise SystemExit("no --font and no prefs.base_font in store — import a font first (hc_store.py font import-main)")
    if args.addons is not None:
        addons = [a.strip() for a in args.addons.split(",") if a.strip()]
    else:
        addons = list(prefs.get("addons") or [])
    font_ids = [base_font] + ([a for a in addons if a != base_font] if cfg.get("use_addons") else [])
    seed = args.seed if args.seed is not None else int(prefs.get("seed", 20261221))

    FONT = Font(font_ids, args.scale, home)
    SHAPER = Shaper(FONT, seed, cfg)
    GL = FONT.glyphs
    S = args.scale
    GAP, SPACE = args.gap, args.space
    FIRST_INDENT, BULLET_INDENT = args.first_indent, args.bullet_indent
    X_LEFT, X_RIGHT = args.left, args.right
    X_RIGHT_EFF = X_RIGHT - float(cfg["wrap_safety_mm"])

    # ---------------- sheets geometry ----------------
    sheets = []
    if args.sheets_dir:
        files = [os.path.join(args.sheets_dir, f) for f in os.listdir(args.sheets_dir)
                 if re.match(r"^sheet\d+\.json$", f, re.I)]
        files.sort(key=lambda p: int(re.search(r"sheet(\d+)", os.path.basename(p)).group(1)))
        for f in files:
            sheets.append(json.load(open(f, encoding="utf-8")))
    elif args.sheet_json:
        sheets.append(json.load(open(args.sheet_json, encoding="utf-8")))
    if not sheets:
        raise SystemExit("no sheet geometry: pass --sheets-dir DIR (sheetN.json) or --sheet-json FILE")
    ax, ay = 200.83, 292.72
    if args.back_ax_ay != "auto":
        ax, ay = [float(x) for x in args.back_ax_ay.split(",")]
    else:
        for dev in (prof.get("devices") or {}).values():
            for pf in ((dev.get("printer") or {}).get("profiles") or {}).values():
                v = pf.get("back_rotation_ax_ay_mm")
                if isinstance(v, (list, tuple)) and len(v) == 2:
                    ax, ay = float(v[0]), float(v[1])
                    break
    geoms = [SheetGeom(sh, X_LEFT, X_RIGHT, (ax, ay)) for sh in sheets]
    n_lines = geoms[0].nlines
    for g in geoms:
        if g.nlines != n_lines:
            raise SystemExit("sheets have different line counts: %d vs %d" % (n_lines, g.nlines))
    BASELINES = list(geoms[0].baselines[1])
    LINES_PER_PAGE = n_lines

    print("mode=%s font=%s addons=%s; S=%.3f X=[%.1f..%.1f] (wrap<=%.1f) lines/page=%d; sheets=%d" % (
        mode, base_font, font_ids[1:] or "—", S, X_LEFT, X_RIGHT, X_RIGHT_EFF, LINES_PER_PAGE, len(geoms)))
    print("XH_REF=%.3f XH_FINAL=%.3f" % (FONT.XH_REF, FONT.XH_FINAL))

    # ---------------- parse text (same rules as build_pechat.py) ----------------
    paras = []
    for raw in open(args.text, encoding="utf-8").read().splitlines():
        s = raw.strip()
        if not s or s.startswith("#"):
            continue
        if s.startswith("- "):
            paras.append(("bullet", s[2:].strip()))
        else:
            paras.append(("p", s))
    print("paragraphs:", len(paras), "chars:", sum(len(t) for _, t in paras))

    def wrap_paragraph(kind, text, para_idx=None):
        words = text.split()
        shaped = [SHAPER.shape_word(w, reset_context=True, para_idx=para_idx) for w in words]
        widths = [glyphs_width(FONT, ws, GAP) for ws in shaped]
        if kind == "p":
            first_x = X_LEFT + FIRST_INDENT; rest_x = X_LEFT
        else:
            first_x = X_LEFT + BULLET_INDENT; rest_x = X_LEFT + BULLET_INDENT
        lines = []
        cur = Line(kind=kind, x_start=first_x, rest_x=rest_x)
        x = first_x
        if kind == "bullet":
            cur.prefix.append(("BULLET", X_LEFT + 0.9))
            cur.text = "• "
        first_word = True
        for wi, (ws, ww) in enumerate(zip(shaped, widths)):
            need = (0.0 if first_word else SPACE) + ww
            if not first_word and x + need > X_RIGHT_EFF + 1e-6:
                cur.x_end = x
                lines.append(cur)
                cur = Line(kind="wrap", x_start=rest_x, rest_x=rest_x)
                x = rest_x; first_word = True
                need = ww
            if not first_word:
                x += SPACE
            pl, x_after = place_glyphs(FONT, ws, x, GAP)
            cur.glyphs.extend(pl)
            x = x_after
            cur.text += ((" " if not first_word else "") + words[wi])
            first_word = False
        cur.x_end = x
        lines.append(cur)
        return lines

    all_para_lines = []
    for para_i, (kind, text) in enumerate(paras):
        all_para_lines.append((kind, text, wrap_paragraph(kind, text, para_i)))
    total_lines = sum(len(pl) for _, _, pl in all_para_lines)
    print("estimated total lines:", total_lines)
    print("anti-copy guard:", SHAPER.stats, "(words with nearby exact/same-root conflicts: %d)" % SHAPER.stats.get("guarded_words", 0))
    if args.list_paras:
        idx = 0
        for pi, (kind, text, pl) in enumerate(all_para_lines):
            print("%3d +%d %-6s %s" % (idx, len(pl), kind, text[:70]))
            idx += len(pl)
        return

    # ---------------- pagination (ported from build_pechat.py) ----------------
    # Strict mode keeps headings with their paragraph and avoids 1-line widows/orphans. If strict rules
    # fragment the flow so much that an almost-empty extra page appears (more pages than
    # ceil(total_lines / LINES_PER_PAGE)), fall back to compact sequential pagination (fills pages to
    # LINES_PER_PAGE) — the minimal number of pages the text needs.
    def _set_page_pos(line, page_idx, idx):
        line.page = page_idx
        line.line_in_page = idx
        line.baseline = BASELINES[idx]

    def paginate_strict(blocks_):
        pages_ = [[]]

        def add_line(page_idx, line):
            idx = len(pages_[page_idx])
            _set_page_pos(line, page_idx, idx)
            pages_[page_idx].append(line)

        def paginate_block(plines):
            q = list(plines)
            while q:
                cur_page = len(pages_) - 1
                rem = LINES_PER_PAGE - len(pages_[cur_page])
                n = len(q)
                if n <= rem:
                    for ln in q:
                        add_line(cur_page, ln)
                    return
                if rem == 0:
                    pages_.append([])
                    continue
                if n <= LINES_PER_PAGE:
                    if args.keep_together or rem < 2 or (n - rem) < 2:
                        pages_.append([])
                        continue
                    for ln in q[:rem]:
                        add_line(cur_page, ln)
                    q = q[rem:]
                    pages_.append([])
                    continue
                take = rem
                if n - take == 1 and take > 1:
                    take -= 1
                if take < 2:
                    pages_.append([])
                    continue
                for ln in q[:take]:
                    add_line(cur_page, ln)
                q = q[take:]
                pages_.append([])

        for _kind, _text, plines in blocks_:
            paginate_block(plines)
        return pages_

    def paginate_compact(flat_lines):
        pages_ = [[]]
        for line in flat_lines:
            if len(pages_[-1]) >= LINES_PER_PAGE:
                pages_.append([])
            _set_page_pos(line, len(pages_) - 1, len(pages_[-1]))
            pages_[-1].append(line)
        return pages_

    blocks = []
    i = 0
    while i < len(all_para_lines):
        kind, text, plines = all_para_lines[i]
        is_heading = (kind == "p" and len(plines) == 1 and not re.match(r"^\d+[\.\)]", text)
                      and (text.rstrip().endswith(":") or not text.rstrip().endswith((".", "!", "?", "…"))))
        if is_heading and i + 1 < len(all_para_lines):
            k2, t2, pl2 = all_para_lines[i + 1]
            blocks.append((kind, text + " | " + t2, plines + pl2))
            i += 2
        else:
            blocks.append((kind, text, plines))
            i += 1
    # lines cannot be reused between two pagination passes without resetting their positions; keep
    # the strict pass result first, and run the compact pass on a fresh copy of the line lists
    pages = paginate_strict(blocks)
    min_pages = max(1, int(math.ceil(total_lines / float(LINES_PER_PAGE))))
    pagination_mode = "strict"
    if not args.keep_together and len(pages) > min_pages:
        flat = [ln for _k, _t, pl in all_para_lines for ln in pl]
        compact = paginate_compact(flat)
        if len(compact) < len(pages):
            pagination_mode = "compact-fallback (%d -> %d pages, min=%d)" % (len(pages), len(compact), min_pages)
            pages = compact
    print("pagination:", pagination_mode)

    npages = len(pages)
    print("pages: %d, sheets duplex needed: %d (pages=%d)" % (npages, math.ceil(npages / 2.0), npages))
    warnings = []
    for pi, pg in enumerate(pages):
        print("  page %d (sheet %d, side %d): %d lines, baseline %.1f..%.1f, first: %s | last: %s" % (
            pi + 1, pi // 2 + 1, page_side(pi), len(pg), pg[0].baseline, pg[-1].baseline,
            pg[0].text[:44], pg[-1].text[:44]))
        for ln in pg:
            if ln.x_end > X_RIGHT + 0.05:
                warnings.append("page %d line %d: x_end=%.1f > %.1f" % (pi + 1, ln.line_in_page + 1, ln.x_end, X_RIGHT))
                print("    OVERFLOW? " + warnings[-1])

    meta_out = dict(
        mode=mode, mode_desc=cfg.get("desc", ""), config=cfg, seed=seed, scale=S, space=SPACE, gap=GAP,
        first_indent=FIRST_INDENT, bullet_indent=BULLET_INDENT, margins=[X_LEFT, X_RIGHT],
        wrap_right_eff=X_RIGHT_EFF, lines_per_page=LINES_PER_PAGE, total_lines=total_lines,
        pages_count=npages, sheets=len(geoms), font=base_font, fonts=font_ids,
        pagination=pagination_mode, fonts_stats=FONT.stats, warnings=warnings,
        sheet_files=[g.sh.get("scan", "") for g in geoms],
        page_map=[dict(page=pi + 1, sheet=pi // 2 + 1, side=page_side(pi), lines=len(pg)) for pi, pg in enumerate(pages)],
        anti_copy_guard=dict(SHAPER.stats, enabled=SHAPER.enabled, exact_window_chars=SHAPER.EXACT_WINDOW,
                             root_window_chars=SHAPER.ROOT_WINDOW, lcp_min=SHAPER.LCP_MIN,
                             exact_threshold=SHAPER.EXACT_THRESHOLD, root_threshold=SHAPER.ROOT_THRESHOLD),
    )

    if not args.render:
        return

    if not args.out:
        raise SystemExit("--out DIR is required with --render")
    OUT = os.path.abspath(args.out)
    for sub in ("pages", "print", "print_reading"):
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)

    # which pages to render
    want = None
    if args.pages:
        want = set()
        for part in args.pages.split(","):
            part = part.strip()
            if "-" in part:
                a, b = part.split("-", 1)
                want.update(range(int(a), int(b) + 1))
            elif part:
                want.add(int(part))

    stats = dict(n=0, dy=[], rot=[], sx=[], sy=[], outliers=0)
    placements_dump = []
    previews = []
    page_meta = []
    for pi, pg in enumerate(pages):
        if want is not None and (pi + 1) not in want:
            continue
        sheet_idx = pi // 2
        geom = geoms[sheet_idx]
        side = page_side(pi)
        before = stats["n"]
        upright = render_page_upright(FONT, pg, side, pi, geom, cfg, seed, X_LEFT, X_RIGHT, stats)
        if side == 1:
            printed = upright
        else:
            printed = rotate_180_about(upright, geom.rot_cx, geom.rot_cy, fill=255)
        upright.save(os.path.join(OUT, "pages", "page_%02d.png" % (pi + 1)))
        upright.point(lambda p: 255 if p >= 128 else 0, mode="1").save(
            os.path.join(OUT, "print_reading", "page_%02d.png" % (pi + 1)))
        bw = printed.point(lambda p: 255 if p >= 128 else 0, mode="1")
        bw.save(os.path.join(OUT, "print", "page_%02d.png" % (pi + 1)))
        arr = np.array(bw.convert("L"))
        bf = float((arr < 128).mean() * 100)
        print("  page %d (sheet %d, side %d): glyphs %d, black %.3f%%%s" % (
            pi + 1, sheet_idx + 1, side, stats["n"] - before, bf,
            " [print bitmap rotated 180 deg about (%.2f, %.2f)]" % (geom.rot_cx, geom.rot_cy) if side == 2 else ""))
        page_meta.append(dict(page=pi + 1, sheet=sheet_idx + 1, side=side, lines=len(pg),
                              glyphs=stats["n"] - before, black_pct=round(bf, 3),
                              first_line=pg[0].text[:60], last_line=pg[-1].text[:60]))
        previews.append((pi, upright, side, geom))
        if bf > 10.0:
            warnings.append("page %d black fraction %.1f%% — check polarity!" % (pi + 1, bf))
        og = overlay_text_on_grid(geom, upright, side, 4.0)
        og.save(os.path.join(OUT, "on_grid_page_%02d.png" % (pi + 1)))

    if stats["n"]:
        dy = np.array(stats["dy"]); rot = np.array(stats["rot"]); sx = np.array(stats["sx"]); sy = np.array(stats["sy"])
        meta_out["render_stats"] = dict(
            glyphs=int(stats["n"]), outliers=int(stats["outliers"]),
            outlier_pct=round(100.0 * stats["outliers"] / stats["n"], 2),
            dy_mean_mm=round(float(dy.mean()), 3), dy_std_mm=round(float(dy.std()), 3),
            dy_abs_gt_0_5_pct=round(float((np.abs(dy) > 0.5).mean() * 100), 1),
            dy_abs_gt_1_0_pct=round(float((np.abs(dy) > 1.0).mean() * 100), 1),
            dy_min_mm=round(float(dy.min()), 2), dy_max_mm=round(float(dy.max()), 2),
            rot_mean_deg=round(float(rot.mean()), 2), rot_std_deg=round(float(rot.std()), 2),
            sx_mean=round(float(sx.mean()), 3), sx_std_pct=round(float(sx.std() * 100), 2),
            sy_mean=round(float(sy.mean()), 3), sy_std_pct=round(float(sy.std() * 100), 2),
        )
        print("render stats:", json.dumps(meta_out["render_stats"], ensure_ascii=False))

    # duplex explainer (first rendered sheet: front + back print + back reading)
    if previews:
        p1 = next((p for p in previews if p[2] == 1), None)
        p2 = next((p for p in previews if p[2] == 2), None)
        if p1 is not None and p2 is not None:
            pi1, up1, _, geom1 = p1
            pi2, up2, _, geom2 = p2
            pr1 = up1
            pr2 = rotate_180_about(up2, geom2.rot_cx, geom2.rot_cy, fill=255)
            tw, th = 620, int(round(620 * A4_H_MM / A4_W_MM))
            exp = Image.new("RGB", (tw * 3 + 80, th + 90), (238, 238, 238))
            de = ImageDraw.Draw(exp)
            try:
                fe = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 20)
                fs = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 15)
            except Exception:
                fe = fs = ImageFont.load_default()
            panels = [(pr1, "1. Лицо: печатается так", "лист лицом вверх, перфорация справа"),
                      (pr2, "2. Оборот: файл печати (вверх ногами)", "лист пустой стороной вверх, перфорация справа"),
                      (up2, "3. Оборот после переворота через корешок", "читается обычно, ровно по сетке")]
            for i, (im, t1, t2) in enumerate(panels):
                x0 = 20 + i * (tw + 20); y0 = 60
                exp.paste(im.resize((tw, th), Image.LANCZOS).convert("RGB"), (x0, y0))
                de.rectangle([x0 - 1, y0 - 1, x0 + tw, y0 + th], outline=(140, 140, 140))
                de.text((x0, 14), t1, fill=(20, 20, 20), font=fe)
                de.text((x0, y0 + th + 6), t2, fill=(90, 90, 90), font=fs)
            exp.save(os.path.join(OUT, "duplex_explainer.png"))

        pw = 420; ph = int(round(pw * A4_H_MM / A4_W_MM)); cols = 5
        npr = len(previews); rows = (npr + cols - 1) // cols; pad = 20
        sheet_im = Image.new("RGB", (cols * pw + (cols + 1) * pad, rows * ph + (rows + 1) * pad), (235, 235, 235))
        d = ImageDraw.Draw(sheet_im)
        try:
            f = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 16)
        except Exception:
            f = ImageFont.load_default()
        for i, (pi, im, side, geom) in enumerate(previews):
            r, c = divmod(i, cols)
            x0 = pad + c * (pw + pad); y0 = pad + r * (ph + pad)
            sheet_im.paste(im.resize((pw, ph), Image.LANCZOS).convert("RGB"), (x0, y0))
            d.rectangle([x0 - 1, y0 - 1, x0 + pw, y0 + ph], outline=(150, 150, 150))
            d.text((x0 + 4, y0 + 4), "стр. %d (лист %d, сторона %d)" % (pi + 1, pi // 2 + 1, side),
                   fill=(200, 60, 60), font=f)
        sheet_im.save(os.path.join(OUT, "overview.png"))
        sheet_g = Image.new("RGB", (cols * pw + (cols + 1) * pad, rows * ph + (rows + 1) * pad), (235, 235, 235))
        dg = ImageDraw.Draw(sheet_g)
        for i, (pi, im, side, geom) in enumerate(previews):
            r, c = divmod(i, cols)
            x0 = pad + c * (pw + pad); y0 = pad + r * (ph + pad)
            og = overlay_text_on_grid(geom, im, side, 2.0).resize((pw, ph), Image.LANCZOS)
            sheet_g.paste(og, (x0, y0))
            dg.rectangle([x0 - 1, y0 - 1, x0 + pw, y0 + ph], outline=(120, 120, 120))
            dg.text((x0 + 4, y0 + 4), "стр. %d (лист %d, сторона %d)" % (pi + 1, pi // 2 + 1, side),
                    fill=(200, 60, 60), font=f)
        sheet_g.save(os.path.join(OUT, "overview_on_grid.png"))

    meta_out["pages"] = page_meta
    meta_out["warnings"] = warnings
    with open(os.path.join(OUT, "meta%s.json" % args.tag), "w", encoding="utf-8") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)
    print("saved:", OUT)


if __name__ == "__main__":
    main()
