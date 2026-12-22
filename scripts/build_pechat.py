# -*- coding: utf-8 -*-
"""Build the Excel-notes conspect (8 photos) on single portrait squared sheets (~191 x 291.5 mm).
Combines glyphs from form 1 (Cyrillic, digits, symbols, Russian links) and form 2 (Latin, extra symbols, new links).
Renders reading-oriented page previews and reports pagination/sheet count.
"""
import os, sys, json, math, random, argparse, re
from dataclasses import dataclass, field
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = r"C:\Users\user\Documents\myproject\font_conspect"
PXMM = 600.0 / 25.4
OUT = os.path.join(ROOT, "out", "pechat")
os.makedirs(os.path.join(OUT, "pages"), exist_ok=True)

ap = argparse.ArgumentParser()
ap.add_argument("--scale", type=float, default=0.88)
ap.add_argument("--space", type=float, default=2.35)
ap.add_argument("--gap", type=float, default=0.36)
ap.add_argument("--first-indent", type=float, default=8.0)
ap.add_argument("--bullet-indent", type=float, default=4.8)
ap.add_argument("--left", type=float, default=14.0)
ap.add_argument("--right", type=float, default=185.0)
ap.add_argument("--keep-together", action="store_true", default=False)
ap.add_argument("--no-rus2", action="store_true")
ap.add_argument("--disable-liga", type=str, default="")
ap.add_argument("--disable-rus2", type=str, default="")
ap.add_argument("--no-eng-liga", action="store_true", default=True)
ap.add_argument("--seed", type=int, default=20261221)
ap.add_argument("--tag", type=str, default="")
ap.add_argument("--render", action="store_true", default=False)
ap.add_argument("--list-paras", action="store_true", default=False)
ap.add_argument("--sheet", type=int, default=0, help="per-sheet geometry from work/sheets/sheetN.json (0 = default probe geometry)")
args = ap.parse_args()

if args.sheet:
    OUT = os.path.join(ROOT, "out", "pechat", "sheets", f"sheet{args.sheet}")
    os.makedirs(os.path.join(OUT, "pages"), exist_ok=True)
    print("SHEET MODE:", args.sheet, "out:", OUT)

S = args.scale
GAP = args.gap
SPACE = args.space
FIRST_INDENT = args.first_indent
BULLET_INDENT = args.bullet_indent
X_LEFT = args.left
X_RIGHT = args.right
USABLE = X_RIGHT - X_LEFT

# ---------------- page & grid geometry in A4 PRINTER PAGE coordinates ----------------
# Calibrated on the real A4+manual calibration print (scans/calib_single_scan_300.bmp):
# notebook horizontal grid lines mapped to A4 page coords via printed crosses -> 28 baselines (every 2nd grid line).
A4_W_MM, A4_H_MM = 210.0, 297.0
# Calibration from the AUTOMATIC (main) tray on the real probe sheet (probe sheet is 198 x 295 mm, not 191 x 291.5):
#   side 1 (front): calib_tray3_front_grid_fit.json  (15 free-spot marks, guide tightened -> skew ~0.1-0.2 deg)
#   side 2 (back):  calib_tray_side2_grid_fit.json    (marks x=40/105/170, y=45..280, guide tightened -> skew ~0.3 deg)
CAL_SIDE = {
    1: json.load(open(os.path.join(ROOT, "work", "calibration", "calib_tray3_front_grid_fit.json"), encoding="utf-8")),
    2: json.load(open(os.path.join(ROOT, "work", "calibration", "calib_tray_side2_grid_fit.json"), encoding="utf-8")),
}
# Front side = odd pages (1,3,5,7), back side = even pages (2,4,6,8)
BASELINES_SIDE = {1: list(CAL_SIDE[1]["baselines"]), 2: list(CAL_SIDE[2]["baselines"])}
SIDE_DX = {1: 0.0, 2: 0.0}
# per-side grid line model for previews: lists of y97 (+slope_h) and x145 (+slope_v)
def _cal_grid(cal):
    y1 = cal["baselines"][0]; mh = cal["h_slope_mean"]; step = cal["h_step"]
    y0 = y1 - step  # line k=0 (baselines are odd k)
    y97 = [y0 + step * k for k in range(0, 59)]
    x145 = [cal["v_intercept_y145"] + cal["v_step"] * j for j in range(0, 37)]
    return dict(y97=y97, slope_h=mh, x145=x145, slope_v=cal["v_slope_mean"])
SIDE_GRID = {1: _cal_grid(CAL_SIDE[1]), 2: _cal_grid(CAL_SIDE[2])}
if args.sheet:
    sh = json.load(open(os.path.join(ROOT, "work", "sheets", f"sheet{args.sheet}.json"), encoding="utf-8"))
    gf = sh["grid_front"]
    AX, AY = 200.83, 292.72
    mh, mv = gf["slope_h"], gf["slope_v"]
    # back feed-frame grid = front grid rotated 180 deg (x_b = AX - x_f, y_b = AY - y_f)
    ybt = float(sh.get("y_back_trim", 0.0))
    yb = [AY - y - mh * (AX - 194.0) - ybt for y in reversed(gf["y97"])]
    xb = [AX - x - mv * (AY - 290.0) for x in reversed(gf["x145"])]
    b2_feed = list(sh["baselines_back"])
    s2sum = b2_feed[0] + b2_feed[-1]
    # logical (reading-view) baselines for the back: after the 180-deg rotation they land exactly on b2_feed[i]
    BASELINES_SIDE = {1: list(sh["baselines_front"]), 2: [s2sum - b2_feed[27 - i] for i in range(28)]}
    SIDE_DX = {1: float(sh["dx_front"]), 2: float(sh["dx_back"])}
    SIDE_GRID = {1: dict(y97=list(gf["y97"]), slope_h=mh, x145=list(gf["x145"]), slope_v=mv),
                 2: dict(y97=yb, slope_h=mh, x145=xb, slope_v=mv)}
    print("  sheet grid front: baselines %.3f..%.3f, dx %.3f; back: %.3f..%.3f, dx %.3f" % (
        BASELINES_SIDE[1][0], BASELINES_SIDE[1][-1], SIDE_DX[1], BASELINES_SIDE[2][0], BASELINES_SIDE[2][-1], SIDE_DX[2]))
BASELINES = list(BASELINES_SIDE[1])                # layout/indexing reference
GRID_H_STEP = float(CAL_SIDE[1]["h_step"])
GRID_H_SLOPE = float(CAL_SIDE[1]["h_slope_mean"])
GRID_V_STEP = float(CAL_SIDE[1]["v_step"])
GRID_V_SLOPE = float(CAL_SIDE[1]["v_slope_mean"])
LINES_PER_PAGE = len(BASELINES)
assert LINES_PER_PAGE == 28 and len(BASELINES_SIDE[2]) == 28, (LINES_PER_PAGE, len(BASELINES_SIDE[2]))

print("S=%.3f X=[%.1f..%.1f] width=%.1f mm; lines/page=%d; baselines %.2f..%.2f (A4 page coords)" % (
    S, X_LEFT, X_RIGHT, USABLE, LINES_PER_PAGE, BASELINES[0], BASELINES[-1]))

# ---------------- load glyph metadata (form 1 + form 2) ----------------
meta1 = json.load(open(os.path.join(ROOT, "work", "glyphs_meta.json"), encoding="utf-8"))
meta2 = json.load(open(os.path.join(ROOT, "work", "glyphs2_meta.json"), encoding="utf-8"))
G1 = {g["id"]: g for g in meta1["glyphs"]}
G2 = {g["id"]: g for g in meta2["glyphs"]}
DIR1 = os.path.join(ROOT, "work", "glyphs")
DIR2 = os.path.join(ROOT, "work", "glyphs2")

DESC_CYR = set("рудзцщф")
# New ligatures from form #2 that look confusing in context (disable even when new links are enabled)
RUS2_HARD_DISABLE = {"че", "ол", "ан", "ом", "ал", "ат", "ое", "мо", "му", "ло"}
SIMPLE_XH = [ch for ch in "авежзиклмнопстхчъыьэюя" if ch not in DESC_CYR]
xh_vals = [G1[f"lower_{ord(ch):04x}_v{v}"]["ink_h_mm"] for ch in SIMPLE_XH for v in (1, 2)]
XH_REF = float(np.median(xh_vals))
XH_FINAL = XH_REF * S
print("XH_REF=%.3f XH_FINAL=%.3f" % (XH_REF, XH_FINAL))

# old symbol lifts (final mm)
SYM_LIFT_MM = {
    "sym_comma": -1.20, "sym_semicolon": 0.0, "sym_hyphen": 1.25, "sym_endash": 1.20, "sym_emdash": 1.20,
    "sym_equals": 0.75, "sym_laquo": 1.25, "sym_raquo": 1.25, "sym_dquote": 1.75, "sym_apos": 1.80,
    "sym_degree": 2.10, "sym_asterisk": 1.55, "sym_colon": 0.0, "sym_period": 0.0, "sym_ellipsis": 0.0,
    "sym_plus": 0.15, "sym_plusminus": 0.0, "sym_lparen": -0.10, "sym_rparen": -0.10,
    "sym_lbracket": 0.0, "sym_rbracket": 0.0, "sym_slash": 0.0, "sym_percent": 0.0, "sym_numero": 0.0,
}
SYM_SCALE_MUL = {"sym_semicolon": 0.62}
# new symbol vertical placement: either bottom-anchored or centered at c mm above baseline
NEWSYM_CENTER = {"→": 1.9, "←": 1.9, "↑": 1.9, "↓": 1.9, "^": 2.8, "☆": 2.65, "~": 2.0, "<": 1.9, ">": 1.9, "≈": 2.0}

@dataclass
class Glyph:
    gid: str
    prompt: str
    block: str
    w_px: int
    h_px: int
    w_mm: float
    h_mm: float
    top_above_mm: float
    stamp: np.ndarray

def make_stamp(mask_bool, gid, scale_mul=1.0):
    h0, w0 = mask_bool.shape
    w_px = max(1, int(round(w0 * S * scale_mul)))
    h_px = max(1, int(round(h0 * S * scale_mul)))
    m = mask_bool.astype(np.uint8) * 255
    if (w_px, h_px) != (w0, h0):
        interp = cv2.INTER_AREA if (w_px < w0 or h_px < h0) else cv2.INTER_LANCZOS4
        m = cv2.resize(m, (w_px, h_px), interpolation=interp)
    return m, w_px, h_px

def is_desc_cyr_prompt(prompt):
    return any(c in DESC_CYR for c in prompt)

class Font:
    def __init__(self):
        self.glyphs = {}
        # ---- form 1 glyphs ----
        for gid, m in G1.items():
            if m.get("missing"): continue
            sm = SYM_SCALE_MUL.get(gid, 1.0)
            mask = np.load(os.path.join(DIR1, m["crop_file"].replace(".png", ".npy"))).astype(bool)
            stamp, w_px, h_px = make_stamp(mask, gid, sm)
            h_mm = h_px / PXMM; w_mm = w_px / PXMM
            block = m["block"]; prompt = m["prompt"]
            if block == "lower" and prompt[0] in DESC_CYR:
                top_above = min(XH_FINAL, h_mm)
            elif block == "links" and is_desc_cyr_prompt(prompt):
                top_above = min(XH_FINAL, h_mm)
            else:
                top_above = h_mm + SYM_LIFT_MM.get(gid, 0.0)
            self.glyphs[gid] = Glyph(gid, prompt, block, w_px, h_px, w_mm, h_mm, top_above, stamp)
        # ---- form 2 glyphs: Latin, symbols, rus2 ----
        for gid, m in G2.items():
            if m.get("missing"): continue
            block = m["block"]
            if block not in ("lat_upper", "lat_lower", "symbols", "rus2"):
                continue
            mask = np.load(os.path.join(DIR2, m["crop_file"].replace(".png", ".npy"))).astype(bool)
            stamp, w_px, h_px = make_stamp(mask, gid)
            h_mm = h_px / PXMM; w_mm = w_px / PXMM
            prompt = m["prompt"]
            if block == "lat_lower":
                if prompt in set("gjpqyf"):
                    top_above = min(XH_FINAL, h_mm)
                else:
                    top_above = h_mm
            elif block == "lat_upper":
                top_above = h_mm
            elif block == "symbols":
                if prompt in NEWSYM_CENTER:
                    c = NEWSYM_CENTER[prompt]
                    top_above = c + h_mm / 2.0
                else:
                    top_above = h_mm
            else:  # rus2
                top_above = min(XH_FINAL, h_mm) if is_desc_cyr_prompt(prompt) else h_mm
            # use prompt-specific id override mapping? gid already unique sym2_*; keep
            self.glyphs[gid] = Glyph(gid, prompt, block, w_px, h_px, w_mm, h_mm, top_above, stamp)
        # ---- maps ----
        self.lower = {}
        for c in range(0x430, 0x450):
            ch = chr(c)
            self.lower[ch] = (f"lower_{c:04x}_v1", f"lower_{c:04x}_v2")
        self.lower["ё"] = ("lower_0451_v1", "lower_0451_v2")
        self.upper = {chr(c): f"upper_{c:04x}" for c in range(0x410, 0x430)}
        self.upper["Ё"] = "upper_0401"
        self.digits = {str(d): f"digit_{d}" for d in range(10)}
        self.lat_upper = {ch: f"lat_upper_{ch}" for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ"}
        self.lat_lower = {ch: f"lat_lower_{ch}" for ch in "abcdefghijklmnopqrstuvwxyz"}
        self.symbols = {}
        for g in meta1["glyphs"]:
            if g["block"] == "dp" and not g["prompt"].isdigit():
                self.symbols[g["prompt"]] = g["id"]
        for g in meta2["glyphs"]:
            if g["block"] == "symbols":
                self.symbols[g["prompt"]] = g["id"]
        # ligatures: old links except 'ра' + new rus2
        self.liga = {}
        disabled = set(x.strip() for x in args.disable_liga.split(",") if x.strip())
        for g in meta1["glyphs"]:
            if g["block"] == "links" and g["prompt"] not in disabled and g["prompt"] != "ра":
                self.liga[g["prompt"]] = g["id"]
        if not args.no_rus2:
            dis2 = set(x.strip() for x in args.disable_rus2.split(",") if x.strip())
            for g in meta2["glyphs"]:
                if g["block"] == "rus2" and g["prompt"] not in dis2 and g["prompt"] not in RUS2_HARD_DISABLE:
                    self.liga[g["prompt"]] = g["id"]
        # bullet
        per = self.glyphs["sym_period"]
        self.glyphs["BULLET"] = Glyph("BULLET", "•", "bullet", per.w_px, per.h_px, per.w_mm, per.h_mm, 2.30, per.stamp)
        # ---- arrow variants: rotate base arrows to point in the requested direction ----
        self.arrow_variants = {}
        base = {"right": ("→", "sym2_arrow_right"), "up": ("↑", "sym2_arrow_up"),
                "left": ("←", "sym2_arrow_left"), "down": ("↓", "sym2_arrow_down")}
        ccw_idx = {"right": 0, "up": 1, "left": 2, "down": 3}
        for target_dir, (target_ch, _) in base.items():
            variants = []
            d = ccw_idx[target_dir]
            order = [target_dir] + [x for x in ("down", "up", "left", "right") if x != target_dir]
            for src_dir in order:
                src_ch, src_gid = base[src_dir]
                srcg = self.glyphs[src_gid]
                # recover base (unscaled) stamp from source: we can rotate the scaled stamp directly
                k = (d - ccw_idx[src_dir]) % 4
                st = np.rot90(srcg.stamp, k=k)
                h_px, w_px = st.shape
                h_mm = h_px / PXMM; w_mm = w_px / PXMM
                top_above = NEWSYM_CENTER[target_ch] + h_mm / 2.0
                vid = f"arrvar_{target_dir}_{src_dir}"
                self.glyphs[vid] = Glyph(vid, target_ch, "arrowvar", w_px, h_px, w_mm, h_mm, top_above, np.ascontiguousarray(st))
                variants.append(vid)
            self.arrow_variants[target_ch] = variants

FONT = Font()
GL = FONT.glyphs

def is_cyr_lower(ch):
    return ("а" <= ch <= "я") or ch == "ё"
def is_cyr_upper(ch):
    return ("А" <= ch <= "Я") or ch == "Ё"
ARROW_CHARS = set("→←↑↓")

def gap_between(prev_gid, cur_gid):
    pp = GL[prev_gid].prompt if prev_gid in GL else ""
    cp = GL[cur_gid].prompt if cur_gid in GL else ""
    prev_last = pp[-1] if pp else ""
    cur_first = cp[0] if cp else ""
    if cur_first in ".,;:!?…": return 0.16
    if cur_first in ")]»": return 0.18
    if cur_first in "”\"'": return 0.18
    if prev_last in "([«": return 0.16
    if prev_last in ".,;:!?…": return 0.18
    if cur_gid.startswith("arrvar_") or prev_gid.startswith("arrvar_"): return 0.30
    return GAP

class Shaper:
    """Turns a word into glyph ids. Lowercase letters have 2 shape variants (v1/v2); Russian links are ligatures.
    Adjacent repeats of the same word (within 2 paragraphs) are shaped with flipped letter variants and an
    alternative ligature decomposition, so identical words never come out pixel-identical (user request)."""
    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.last_variant = {}
        self.last_arrow = {}
        self.liga_lens = sorted({len(k) for k in FONT.liga}, reverse=True)
        self.history = {}   # word -> dict(para, gids, variants, ligas)
    def pick_variant(self, ch, ids, force=None):
        v1, v2 = ids
        if v1 not in GL or v2 not in GL: return v1, 1
        if force in (1, 2): choice = force
        elif self.last_variant.get(ch) == 1: choice = 2
        elif self.last_variant.get(ch) == 2: choice = 1
        else: choice = 1 if self.rng.random() < 0.55 else 2
        self.last_variant[ch] = choice
        return (v1 if choice == 1 else v2), choice
    def pick_arrow(self, ch):
        variants = FONT.arrow_variants[ch]
        prev = self.last_arrow.get(ch)
        cand = [v for v in variants if v != prev] or variants
        # bias toward the first variant (native direction) a bit
        weights = []
        for v in cand:
            weights.append(2.0 if v == variants[0] else 1.0)
        tot = sum(weights); r = self.rng.random() * tot; acc = 0.0; chosen = cand[-1]
        for v, w in zip(cand, weights):
            acc += w
            if r <= acc: chosen = v; break
        self.last_arrow[ch] = chosen
        return chosen
    def _shape_once(self, word, reset_context=True, force_variants=None, avoid_ligas=None, p_liga=1.0):
        if reset_context: self.last_variant = {}
        force_variants = force_variants or {}
        avoid_ligas = avoid_ligas or set()
        out = []; variants = {}; ligas = []; i = 0; n = len(word)
        while i < n:
            ch = word[i]
            if is_cyr_lower(ch):
                matched = None
                if self.rng.random() <= p_liga:
                    for L in self.liga_lens:
                        if i + L > n: continue
                        sub = word[i:i+L]
                        if all(is_cyr_lower(c) for c in sub) and sub in FONT.liga and sub not in avoid_ligas:
                            matched = (FONT.liga[sub], L, sub); break
                if matched:
                    out.append(matched[0]); ligas.append(matched[2]); i += matched[1]; self.last_variant = {}; continue
                if ch == "ё":
                    out.append(FONT.lower["ё"][0]); variants[i] = 1; i += 1
                else:
                    gid, var = self.pick_variant(ch, FONT.lower[ch], force=force_variants.get(i))
                    out.append(gid); variants[i] = var; i += 1
            elif is_cyr_upper(ch):
                out.append(FONT.upper[ch]); i += 1; self.last_variant = {}
            elif ch in FONT.lat_upper:
                out.append(FONT.lat_upper[ch]); i += 1; self.last_variant = {}
            elif ch in FONT.lat_lower:
                out.append(FONT.lat_lower[ch]); i += 1; self.last_variant = {}
            elif ch in FONT.digits:
                out.append(FONT.digits[ch]); i += 1; self.last_variant = {}
            elif ch in ARROW_CHARS:
                out.append(self.pick_arrow(ch)); i += 1; self.last_variant = {}
            elif ch in FONT.symbols:
                out.append(FONT.symbols[ch]); i += 1; self.last_variant = {}
            else:
                raise ValueError("No glyph for character %r (U+%04X) in word %r" % (ch, ord(ch), word))
        return out, variants, ligas
    def shape_word(self, word, reset_context=True, para_idx=None):
        out, variants, ligas = self._shape_once(word, reset_context=reset_context)
        key = word
        prev = self.history.get(key)
        recent = prev is not None and (para_idx is None or prev["para"] is None or para_idx - prev["para"] <= 2)
        if recent and tuple(out) == tuple(prev["gids"]):
            # identical signature -> re-shape: flip variants of the previous occurrence and break its ligatures
            force = {i: (3 - v) for i, v in prev["variants"].items()}
            cand = None
            for attempt in range(5):
                avoid = set(prev["ligas"]) if attempt < 2 else set(FONT.liga)
                self.last_variant = {}
                cand = self._shape_once(word, reset_context=True, force_variants=force, avoid_ligas=avoid,
                                        p_liga=0.25 if attempt < 2 else 0.0)
                if tuple(cand[0]) != tuple(prev["gids"]): break
            out, variants, ligas = cand
        elif recent:
            # same word nearby but not identical: bias new decomposition/variants away from the previous one
            force = {i: (3 - v) for i, v in prev["variants"].items()}
            avoid = set(prev["ligas"])
            self.last_variant = {}
            cand = self._shape_once(word, reset_context=True, force_variants=force, avoid_ligas=avoid, p_liga=0.30)
            if tuple(cand[0]) != tuple(prev["gids"]):
                out, variants, ligas = cand
        self.history[key] = dict(para=para_idx, gids=out, variants=variants, ligas=ligas)
        return out

def glyphs_width(gids):
    w = 0.0
    for k, gid in enumerate(gids):
        w += GL[gid].w_mm
        if k > 0: w += gap_between(gids[k-1], gid)
    return w

def place_glyphs(gids, x_start):
    out = []; x = x_start
    for k, gid in enumerate(gids):
        if k > 0: x += gap_between(gids[k-1], gid)
        out.append((gid, x)); x += GL[gid].w_mm
    return out, x

# ---------------- parse text ----------------
TEXT_FILE = os.path.join(ROOT, "work", "pechat", "extracted_text.md")
paras = []
for raw in open(TEXT_FILE, encoding="utf-8").read().splitlines():
    s = raw.strip()
    if not s or s.startswith("#"): continue
    if s.startswith("- "):
        paras.append(("bullet", s[2:].strip()))
    else:
        paras.append(("p", s))
print("paragraphs:", len(paras), "chars:", sum(len(t) for _, t in paras))

shaper = Shaper(args.seed)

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

def wrap_paragraph(kind, text, para_idx=None):
    words = text.split()
    shaped = [shaper.shape_word(w, reset_context=True, para_idx=para_idx) for w in words]
    widths = [glyphs_width(ws) for ws in shaped]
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
        if not first_word and x + need > X_RIGHT + 1e-6:
            cur.x_end = x
            lines.append(cur)
            cur = Line(kind="wrap", x_start=rest_x, rest_x=rest_x)
            x = rest_x; first_word = True
            need = ww
        if not first_word:
            x += SPACE
        pl, x_after = place_glyphs(ws, x)
        cur.glyphs.extend(pl)
        x = x_after
        cur.text += ((" " if not first_word else "") + words[wi])
        first_word = False
    cur.x_end = x
    lines.append(cur)
    return lines

# First build all paragraph lines (unpaginated)
all_para_lines = []
for para_i, (kind, text) in enumerate(paras):
    plines = wrap_paragraph(kind, text, para_i)
    all_para_lines.append((kind, text, plines))
total_lines = sum(len(pl) for _, _, pl in all_para_lines)
print("estimated total lines:", total_lines)
if args.list_paras:
    idx = 0
    for pi, (kind, text, pl) in enumerate(all_para_lines):
        print("%3d +%d %-6s %s" % (idx, len(pl), kind, text[:70]))
        idx += len(pl)
    sys.exit(0)

# ---------------- pagination ----------------
pages = [[]]   # list of list[Line]
def add_line(page_idx, line):
    idx = len(pages[page_idx])
    line.page = page_idx; line.line_in_page = idx; line.baseline = BASELINES[idx]
    pages[page_idx].append(line)

def paginate_block(plines):
    """Place a block of lines (paragraph or heading+next paragraph) avoiding 1-line widows/orphans."""
    q = list(plines)
    while q:
        cur_page = len(pages) - 1
        rem = LINES_PER_PAGE - len(pages[cur_page])
        n = len(q)
        if n <= rem:
            for ln in q: add_line(cur_page, ln)
            return
        if rem == 0:
            pages.append([]); continue
        if n <= LINES_PER_PAGE:
            if args.keep_together or rem < 2 or (n - rem) < 2:
                pages.append([]); continue
            for ln in q[:rem]: add_line(cur_page, ln)
            q = q[rem:]; pages.append([]); continue
        # very long paragraph: split keeping at least 2 lines for the next page
        take = rem
        if n - take == 1 and take > 1: take -= 1
        if take < 2:
            pages.append([]); continue
        for ln in q[:take]: add_line(cur_page, ln)
        q = q[take:]; pages.append([])

# Group single-line headings with the following paragraph so headings never hang alone at a page bottom.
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

for kind, text, plines in blocks:
    paginate_block(plines)

npages = len(pages)
print("pages: %d, sheets duplex needed: %d (pages=%d)" % (npages, math.ceil(npages / 2.0), npages))
for pi, pg in enumerate(pages):
    print("  page %d: %d lines, baseline %.1f..%.1f, first: %s | last: %s" % (pi+1, len(pg), pg[0].baseline, pg[-1].baseline, (pg[0].text[:48]), (pg[-1].text[:48])))
    for ln in pg:
        if ln.x_end > X_RIGHT + 0.05:
            print("    OVERFLOW? line in page %d: x_end=%.1f > %.1f text=%s" % (pi+1, ln.x_end, X_RIGHT, ln.text[:50]))

# ---------------- render ----------------
def page_side(page_idx):
    """odd pages (1,3,5,7) are printed on the FRONT side of physical sheets, even pages (2,4,6,8) on the BACK side."""
    return 1 if page_idx % 2 == 0 else 2

CAL = r"C:\Users\user\Documents\myproject\font_conspect\work\calibration"
# The back-side calibration photo was taken with the sheet flipped "same perforated edge on the right"
# (horizontal-axis flip, holes right, back side up) -> the picture is aligned to the back grid in that FEED view.
# In the notebook, pages are turned around the vertical perforated edge (spine on the right in front view),
# so the back side must be printed ROTATED 180 deg relative to the front: in the feed view it looks upside down,
# and after turning the page around the spine it reads upright on the back grid.
# Rotation center: horizontal center of the text band (x 14..185 -> maps onto itself) and midpoint of the
# 28 back baselines (maps the baseline set onto itself, i.e. every line lands on a grid line).
ROT_CX_MM = 0.5 * (X_LEFT + X_RIGHT) + SIDE_DX[2]
ROT_CY_MM = 0.5 * (BASELINES_SIDE[2][0] + BASELINES_SIDE[2][-1])
BACK_SHEET_TRANSFORM = json.load(open(os.path.join(CAL, "back_sheet_transform.json"), encoding="utf-8")) if os.path.exists(os.path.join(CAL, "back_sheet_transform.json")) else None

PAD_JITTER = 16   # px padding around a jittered glyph stamp (rotation/scale can spill over the original box)

def _word_jitter(rng):
    """Per-word handwriting instability: baseline drift (mm), small rotation (deg), scale factor."""
    dy_w = max(-0.24, min(0.24, rng.gauss(0.0, 0.10)))
    rot_w = max(-0.9, min(0.9, rng.gauss(0.0, 0.38)))
    sc_w = 1.0 + max(-0.022, min(0.022, rng.gauss(0.0, 0.009)))
    return (dy_w, rot_w, sc_w)

def render_page_upright(pg, side, page_idx=0):
    """Reader-orientation layout on an A4 canvas (logical page as the reader sees it in the notebook).
    Every word and glyph gets a small deterministic jitter (rotation/scale/dx/dy) so identical words never
    repeat pixel-for-pixel (in addition to the v1/v2 letter variants and anti-repeat shaping)."""
    bl = BASELINES_SIDE[side]
    Wp = int(round(A4_W_MM * PXMM)); Hp = int(round(A4_H_MM * PXMM))
    img = np.full((Hp, Wp), 255, np.uint8)
    def stamp_region(stamp, x_px, y_px):
        h, w = stamp.shape
        x0 = int(round(x_px)); y0 = int(round(y_px)); x1 = x0 + w; y1 = y0 + h
        if x1 <= 0 or y1 <= 0 or x0 >= Wp or y0 >= Hp: return
        sx0 = max(0, -x0); sy0 = max(0, -y0); dx0 = max(0, x0); dy0 = max(0, y0)
        dx1 = min(Wp, x1); dy1 = min(Hp, y1)
        sub = stamp[sy0:sy0 + (dy1 - dy0), sx0:sx0 + (dx1 - dx0)]
        reg = img[dy0:dy1, dx0:dx1]
        np.minimum(reg, 255 - sub, out=reg)
    dxs = SIDE_DX[side]
    for ln in pg:
        by = bl[ln.line_in_page]
        rng = random.Random((args.seed * 1000003 + page_idx * 7919 + ln.line_in_page * 131 + side * 17) & 0x7FFFFFFF)
        placements = [(gid, gx + dxs) for gid, gx in ln.prefix] + [(gid, gx + dxs) for gid, gx in ln.glyphs]
        wpar = _word_jitter(rng)
        prev_end = None
        for gid, gx in placements:
            g = GL[gid]
            if prev_end is None or gx - prev_end > 0.95:
                wpar = _word_jitter(rng)
            dy_w, rot_w, sc_w = wpar
            rot = rot_w + max(-1.3, min(1.3, rng.gauss(0.0, 0.5)))
            sc = sc_w * (1.0 + max(-0.020, min(0.020, rng.gauss(0.0, 0.0075))))
            dx = max(-0.08, min(0.08, rng.gauss(0.0, 0.03)))
            dy = dy_w + max(-0.09, min(0.09, rng.gauss(0.0, 0.04)))
            st = g.stamp
            h, w = st.shape
            cx = w / 2.0; cy = g.top_above_mm * PXMM     # baseline anchor under the glyph centre
            M = cv2.getRotationMatrix2D((cx, cy), rot, sc)
            M[0, 2] += PAD_JITTER; M[1, 2] += PAD_JITTER
            out = cv2.warpAffine(st, M, (w + 2 * PAD_JITTER, h + 2 * PAD_JITTER), flags=cv2.INTER_LINEAR, borderValue=0)
            stamp_region(out, gx * PXMM + dx * PXMM - PAD_JITTER, by * PXMM + dy * PXMM - cy - PAD_JITTER)
            prev_end = gx + g.w_mm
    return Image.fromarray(img, mode="L")

def rotate_180_about(img, cx_mm, cy_mm, px_per_mm=None, fill=255):
    """Rotate an A4-size image 180 deg about the page point (cx_mm, cy_mm) (not necessarily the page center)."""
    if px_per_mm is None: px_per_mm = PXMM
    Wp, Hp = img.size
    rot = img.rotate(180)   # about image center
    dx = int(round((2.0 * cx_mm - A4_W_MM) * px_per_mm))
    dy = int(round((2.0 * cy_mm - A4_H_MM) * px_per_mm))
    out = Image.new(img.mode, (Wp, Hp), fill)
    out.paste(rot, (dx, dy))
    return out

def render_page_clean(pg, page_idx):
    """Returns (reading_view_img, print_bitmap_img, side).
    reading_view_img: what the reader should see on that side of the notebook (upright).
    print_bitmap_img: what is actually sent to the printer for the chosen feeding orientation:
      side 1 (front): same as reading view (front side up, perforation right, top edge leading);
      side 2 (back):  rotated 180 deg about (ROT_CX_MM, ROT_CY_MM) -> sheet is fed blank side up, perforation right,
                      top edge leading; after turning the page around the perforated spine it reads upright."""
    side = page_side(page_idx)
    upright = render_page_upright(pg, side, page_idx)
    if side == 1:
        return upright, upright, side
    printed = rotate_180_about(upright, ROT_CX_MM, ROT_CY_MM, fill=255)
    return upright, printed, side

def grid_background(side, px_per_mm=4.0, reading_view=True):
    """Grid lines in page coordinates as measured from the calibration scan.
    side 1: front feed view == reading view.
    side 2: scan was taken in the back FEED view (blank side up, holes right); the reading view is that view
            rotated 180 deg about (ROT_CX_MM, ROT_CY_MM) (sheet turned in-plane: holes move to the left)."""
    Wp = int(round(A4_W_MM * px_per_mm)); Hp = int(round(A4_H_MM * px_per_mm))
    bg = Image.new("RGB", (Wp, Hp), (255, 255, 250)); d = ImageDraw.Draw(bg)
    gg = SIDE_GRID[side]
    m = gg["slope_h"]
    for y97 in gg["y97"]:
        if not (-5 <= y97 <= 305): continue
        ya = y97 + m * (0.0 - 97.0); yb = y97 + m * (A4_W_MM - 97.0)
        d.line([(0, ya * px_per_mm), (Wp - 1, yb * px_per_mm)], fill=(186, 220, 238), width=1)
    vm = gg["slope_v"]
    for x145 in gg["x145"]:
        if not (-5 <= x145 <= 215): continue
        xa = x145 + vm * (0.0 - 145.0); xb = x145 + vm * (A4_H_MM - 145.0)
        d.line([(xa * px_per_mm, 0), (xb * px_per_mm, Hp - 1)], fill=(186, 220, 238), width=1)
    if side == 2 and reading_view:
        bg = rotate_180_about(bg, ROT_CX_MM, ROT_CY_MM, px_per_mm=px_per_mm, fill=(255, 255, 250))
    return bg

def overlay_text_on_grid(upright_img, side, px_per_mm=4.0):
    bg = grid_background(side, px_per_mm, reading_view=True)
    txt = upright_img.resize(bg.size, Image.LANCZOS).convert("L")
    mask = ImageOps.invert(txt)
    bg.paste(Image.new("RGB", bg.size, (18, 18, 22)), (0, 0), mask)
    return bg

if args.render:
    os.makedirs(os.path.join(OUT, "print"), exist_ok=True)
    os.makedirs(os.path.join(OUT, "print_reading"), exist_ok=True)
    previews = []
    for pi, pg in enumerate(pages):
        upright, printed, side = render_page_clean(pg, pi)
        # reading-orientation page = what the reader sees in the notebook
        upright.save(os.path.join(OUT, "pages", f"page_{pi+1:02d}.png"))
        upright.point(lambda p: 255 if p >= 128 else 0, mode="1").save(os.path.join(OUT, "print_reading", f"page_{pi+1:02d}.png"))
        # print-ready 1-bit A4 page (actually sent to printer; side 2 is rotated 180 deg for the feed)
        bw = printed.point(lambda p: 255 if p >= 128 else 0, mode="1")
        bw.save(os.path.join(OUT, "print", f"page_{pi+1:02d}.png"))
        arr = np.array(bw.convert("L"))
        print("  page %d (side %d): black %.3f%%%s" % (pi + 1, side, float((arr < 128).mean() * 100),
                                                       "  [print bitmap rotated 180 deg about (%.2f, %.2f)]" % (ROT_CX_MM, ROT_CY_MM) if side == 2 else ""))
        previews.append((upright, side))
        if pi in (0, 1, 2, 3):
            og = overlay_text_on_grid(upright, side, 4.0)
            og.save(os.path.join(OUT, f"on_grid_page_{pi+1:02d}.png"))
    # duplex explainer: front side (printed as-is) + back side print bitmap (rotated) + back reading view
    if npages >= 2:
        p1_reading, p1_print, _ = render_page_clean(pages[0], 0)
        p2_reading, p2_print, _ = render_page_clean(pages[1], 1)
        tw, th = 620, int(round(620 * A4_H_MM / A4_W_MM))
        exp = Image.new("RGB", (tw * 3 + 80, th + 90), (238, 238, 238)); de = ImageDraw.Draw(exp)
        fe = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 20)
        fs = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 15)
        panels = [(p1_print, "1. Лицо: печатается так", "лист лицом вверх, перфорация справа"),
                  (p2_print, "2. Оборот: файл печати (вверх ногами)", "лист пустой стороной вверх, перфорация справа"),
                  (p2_reading, "3. Оборот после переворота через корешок", "читается обычно, ровно по сетке")]
        for i, (im, t1, t2) in enumerate(panels):
            x0 = 20 + i * (tw + 20); y0 = 60
            exp.paste(im.resize((tw, th), Image.LANCZOS).convert("RGB"), (x0, y0))
            de.rectangle([x0 - 1, y0 - 1, x0 + tw, y0 + th], outline=(140, 140, 140))
            de.text((x0, 14), t1, fill=(20, 20, 20), font=fe)
            de.text((x0, y0 + th + 6), t2, fill=(90, 90, 90), font=fs)
        exp.save(os.path.join(OUT, "duplex_explainer.png"))
        print("saved duplex explainer:", os.path.join(OUT, "duplex_explainer.png"))
    # overview clean (A4 pages)
    pw = 420; ph = int(round(pw * A4_H_MM / A4_W_MM))
    cols = 5; rows = (npages + cols - 1) // cols
    pad = 20
    sheet = Image.new("RGB", (cols * pw + (cols + 1) * pad, rows * ph + (rows + 1) * pad), (235, 235, 235))
    d = ImageDraw.Draw(sheet)
    f = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 16)
    for i, (im, side) in enumerate(previews):
        r, c = divmod(i, cols)
        x0 = pad + c * (pw + pad); y0 = pad + r * (ph + pad)
        sheet.paste(im.resize((pw, ph), Image.LANCZOS).convert("RGB"), (x0, y0))
        d.rectangle([x0 - 1, y0 - 1, x0 + pw, y0 + ph], outline=(150, 150, 150))
        d.text((x0 + 4, y0 + 4), f"стр. {i+1} (сторона {side})", fill=(200, 60, 60), font=f)
    sheet.save(os.path.join(OUT, "overview.png"))
    print("saved overview:", os.path.join(OUT, "overview.png"))
    # overview on grid (2 rows x 4 pages? 5 cols like above)
    sheetg = Image.new("RGB", (cols * pw + (cols + 1) * pad, rows * ph + (rows + 1) * pad), (235, 235, 235))
    dg = ImageDraw.Draw(sheetg)
    for i, (im, side) in enumerate(previews):
        r, c = divmod(i, cols)
        x0 = pad + c * (pw + pad); y0 = pad + r * (ph + pad)
        og = overlay_text_on_grid(im, side, 2.0).resize((pw, ph), Image.LANCZOS)
        sheetg.paste(og, (x0, y0))
        dg.rectangle([x0 - 1, y0 - 1, x0 + pw, y0 + ph], outline=(120, 120, 120))
        dg.text((x0 + 4, y0 + 4), f"стр. {i+1} (сторона {side})", fill=(200, 60, 60), font=f)
    sheetg.save(os.path.join(OUT, "overview_on_grid.png"))
    print("saved overview_on_grid:", os.path.join(OUT, "overview_on_grid.png"))

meta_out = dict(scale=S, pages=npages, lines_total=total_lines, sheets=math.ceil(npages / 2.0),
                lines_per_page=LINES_PER_PAGE, baselines_front=BASELINES_SIDE[1], baselines_back=BASELINES_SIDE[2],
                margins=[X_LEFT, X_RIGHT], page_mm=[A4_W_MM, A4_H_MM],
                grids={str(k): {kk: CAL_SIDE[k][kk] for kk in ("h_step", "h_intercept_x97", "h_slope_mean",
                                                                 "v_step", "v_intercept_y145", "v_slope_mean", "baselines")} for k in (1, 2)},
                keep_together=args.keep_together,
                print_offset_expected=dict(paper_size_id=9, source=4, paper_length=2970, paper_width=2100,
                                           offset_px=[-112, -115]))
json.dump(meta_out, open(os.path.join(OUT, f"build_meta{args.tag}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
