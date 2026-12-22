# -*- coding: utf-8 -*-
"""Build the handwritten-style conspect from extracted glyphs and the confirmed text.
Lays text on the 332x202 mm notebook spread (2 pages, 5 mm grid, baselines every 2 grid rows = ~10 mm),
renders a preview and a print-ready Oficio-canvas 600 dpi 1-bit bitmap with calibrated sheet origin.
"""
import os, sys, json, math, random, argparse
from dataclasses import dataclass, field
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = r"C:\Users\user\Documents\myproject\font_conspect"
PXMM = 600.0 / 25.4
GLYPH_DIR = os.path.join(ROOT, "work", "glyphs")
OUT_DIR = os.path.join(ROOT, "out")
os.makedirs(OUT_DIR, exist_ok=True)

# ---------------- confirmed conspect text (from scanned photo, user-confirmed) ----------------
PARAGRAPHS = [
    ("p", "Регистрационное кодирование используется для однозначной идентификации объектов и не требует предварительной классификации объектов."),
    ("p", "Виды регистрационного кодирования:"),
    ("bullet", "порядковое"),
    ("bullet", "серийно-порядковое"),
    ("p", "Порядковая система кодирования предполагает последовательную нумерацию объектов натуральными числами."),
    ("bullet", "Этот подход может быть случайным или определенным после предварительного упорядочивания объектов, например, по алфавиту."),
    ("bullet", "Этот метод применяется в тех случаях, когда количество объектов невелико, например, кодирование факультетов."),
    ("p", "Серийно-порядковая система кодирования предусматривает:"),
    ("num", "1)", "Предварительное выделение групп объектов, которые составляют серию, а затем в каждой серии производится порядковая нумерация объектов."),
    ("num", "2)", "Каждая серия также имеет порядковую нумерацию."),
    ("p", "Классификационное кодирование применяется после проведения классификации подмножества объектов."),
    ("p", "Виды классификационного кодирования:"),
    ("bullet", "последовательное"),
    ("bullet", "параллельное"),
    ("p", "Последовательное кодирование используется здесь для ИСК."),
]

# ---------------- layout parameters (tunable) ----------------
ap = argparse.ArgumentParser()
ap.add_argument("--scale", type=float, default=0.90)
ap.add_argument("--space", type=float, default=2.55)
ap.add_argument("--gap", type=float, default=0.38)
ap.add_argument("--first-indent", type=float, default=8.5)
ap.add_argument("--bullet-indent", type=float, default=4.8)
ap.add_argument("--page1-left", type=float, default=24.0)
ap.add_argument("--page1-right", type=float, default=160.0)
ap.add_argument("--page2-left", type=float, default=172.0)
ap.add_argument("--page2-right", type=float, default=308.0)
ap.add_argument("--grid-top", type=float, default=1.99)
ap.add_argument("--grid-step", type=float, default=5.0116)
ap.add_argument("--seed", type=int, default=20261220)
ap.add_argument("--force-break-before", type=int, default=7, help="paragraph index to start on page 2 (if total lines fit)")
ap.add_argument("--disable-liga", type=str, default="")
ap.add_argument("--no-liga", action="store_true")
ap.add_argument("--no-indent", action="store_true")
ap.add_argument("--suffix", type=str, default="")
ap.add_argument("--print-size", action="store_true", help="also build Oficio canvas print bitmap")
args = ap.parse_args()

S = args.scale
GAP = args.gap
SPACE = args.space
FIRST_INDENT = 0.0 if args.no_indent else args.first_indent
BULLET_INDENT = args.bullet_indent
FORCE_BREAK_BEFORE = args.force_break_before
DISABLE_LIGA = set(x.strip() for x in args.disable_liga.split(",") if x.strip())

LINES_PER_PAGE = 19
BASELINES = [args.grid_top + args.grid_step * k for k in range(2, 40, 2)]  # 19 baselines after sheet top (reading mm)
assert len(BASELINES) == 19
PAGE_RANGES = [(args.page1_left, args.page1_right), (args.page2_left, args.page2_right)]

# ---------------- glyph database ----------------
meta = json.load(open(os.path.join(ROOT, "work", "glyphs_meta.json"), encoding="utf-8"))
GM = {g["id"]: g for g in meta["glyphs"]}

def code(ch): return ord(ch)

# x-height reference from simple lowercase letters (both variants), excluding ascenders/descenders/dotted
DESC_CHARS = set("рудзцщф")
SIMPLE_XH_CHARS = [ch for ch in "авежзиклмнопстхчъыьэюя" if ch not in DESC_CHARS]
xh_vals = []
for ch in SIMPLE_XH_CHARS:
    for v in (1, 2):
        xh_vals.append(GM[f"lower_{ord(ch):04x}_v{v}"]["ink_h_mm"])
XH_REF = float(np.median(xh_vals))
XH_FINAL = XH_REF * S
print("XH_REF=%.3f mm, XH_FINAL=%.3f mm, scale=%.3f" % (XH_REF, XH_FINAL, S))

# symbol vertical lifts in final mm (relative to bottom-on-baseline placement)
SYM_LIFT_MM = {
    "sym_comma": -1.20,        # head around +1.5 mm, tail below baseline
    "sym_semicolon": 0.0,      # scaled separately
    "sym_hyphen": 1.25,
    "sym_endash": 1.20,
    "sym_emdash": 1.20,
    "sym_equals": 0.75,
    "sym_laquo": 1.25,
    "sym_raquo": 1.25,
    "sym_dquote": 1.75,
    "sym_apos": 1.80,
    "sym_degree": 2.10,
    "sym_asterisk": 1.55,
    "sym_colon": 0.0,
    "sym_period": 0.0,
    "sym_ellipsis": 0.0,
    "sym_plus": 0.15,
    "sym_plusminus": 0.0,
    "sym_lparen": -0.10,
    "sym_rparen": -0.10,
    "sym_lbracket": 0.0,
    "sym_rbracket": 0.0,
    "sym_slash": 0.0,
    "sym_percent": 0.0,
    "sym_numero": 0.0,
}
SYM_SCALE_MUL = {
    "sym_semicolon": 0.62,     # was written very tall in the cell
}
BULLET_TOP_ABOVE = 2.30        # bullet dot (from sym_period stamp) placed around mid x-height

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
    stamp: np.ndarray     # uint8 ink intensity 0..255 (rows top->bottom, cols left->right)

def is_descender_glyph(m):
    block = m["block"]; prompt = m["prompt"]
    if block == "lower":
        return prompt[0] in DESC_CHARS
    if block == "links":
        return any(c in DESC_CHARS for c in prompt)
    return False

class Font:
    def __init__(self):
        self.glyphs = {}
        for gid, m in GM.items():
            if m.get("missing"):
                continue
            scale_mul = SYM_SCALE_MUL.get(gid, 1.0)
            w_px = max(1, int(round(m["w"] * S * scale_mul)))
            h_px = max(1, int(round(m["h"] * S * scale_mul)))
            mask = np.load(os.path.join(GLYPH_DIR, m["crop_file"].replace(".png", ".npy"))).astype(np.uint8) * 255
            if (w_px, h_px) != (m["w"], m["h"]):
                interp = cv2.INTER_AREA if (w_px < m["w"] or h_px < m["h"]) else cv2.INTER_LANCZOS4
                mask = cv2.resize(mask, (w_px, h_px), interpolation=interp)
            w_mm = w_px / PXMM; h_mm = h_px / PXMM
            lift = SYM_LIFT_MM.get(gid, 0.0)
            if is_descender_glyph(m):
                top_above = min(XH_FINAL, h_mm)
            else:
                top_above = h_mm + lift
            self.glyphs[gid] = Glyph(gid, m["prompt"], m["block"], w_px, h_px, w_mm, h_mm, top_above, mask)
        # maps
        self.lower = {}
        for c in range(0x430, 0x450):
            ch = chr(c)
            self.lower[ch] = (f"lower_{c:04x}_v1", f"lower_{c:04x}_v2")
        self.upper = {chr(c): f"upper_{c:04x}" for c in range(0x410, 0x430)}
        self.digits = {str(d): f"digit_{d}" for d in range(10)}
        self.symbols = {}
        for g in meta["glyphs"]:
            if g["block"] == "dp" and not g["prompt"].isdigit():
                self.symbols[g["prompt"]] = g["id"]
        self.liga = {}
        if not args.no_liga:
            for g in meta["glyphs"]:
                if g["block"] == "links":
                    # "ра": the 'а' in this ligature is too bold/heavy and stands out -> render separate р + а instead
                    if g["prompt"] in DISABLE_LIGA or g["prompt"] == "ра":
                        continue
                    self.liga[g["prompt"]] = g["id"]
        # bullet pseudo glyph
        per = self.glyphs["sym_period"]
        self.glyphs["BULLET"] = Glyph("BULLET", "•", "bullet", per.w_px, per.h_px, per.w_mm, per.h_mm, BULLET_TOP_ABOVE, per.stamp)

FONT = Font()
GL = FONT.glyphs

def is_lower_cyr(ch):
    return ("а" <= ch <= "я") or ch == "ё"

def gap_between(prev_gid, cur_gid):
    """Gap in final mm between two consecutive glyphs inside a word/token."""
    pp = GL[prev_gid].prompt if prev_gid in GL else ""
    cp = GL[cur_gid].prompt if cur_gid in GL else ""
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
    return GAP

class Shaper:
    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.last_variant = {}
    def pick_variant(self, ch, ids):
        v1, v2 = ids
        # avoid immediate repetition of the exact same glyph form for the same letter in a row
        if self.last_variant.get(ch) == 1:
            choice = 2
        elif self.last_variant.get(ch) == 2:
            choice = 1
        else:
            choice = 1 if self.rng.random() < 0.55 else 2
        self.last_variant[ch] = choice
        return v1 if choice == 1 else v2
    def shape_word(self, word, reset_context=True):
        # reset "last variant" between words to keep variation natural
        if reset_context:
            self.last_variant = {}
        out = []
        i = 0; n = len(word)
        while i < n:
            ch = word[i]
            if is_lower_cyr(ch):
                matched = None
                for L in (3, 2):
                    sub = word[i:i+L]
                    if len(sub) == L and all(is_lower_cyr(c) for c in sub) and sub in FONT.liga:
                        matched = (FONT.liga[sub], L); break
                if matched:
                    out.append(matched[0]); i += matched[1]; self.last_variant = {}
                    continue
                if ch == "ё":
                    # v2 of 'ё' in the form was written as plain 'е' (no dots), so always use v1 for 'ё'
                    out.append(FONT.lower["ё"][0]); i += 1
                else:
                    gid = self.pick_variant(ch, FONT.lower[ch]); out.append(gid); i += 1
            elif ch in FONT.upper:
                out.append(FONT.upper[ch]); i += 1; self.last_variant = {}
            elif ch in FONT.digits:
                out.append(FONT.digits[ch]); i += 1; self.last_variant = {}
            elif ch in FONT.symbols:
                out.append(FONT.symbols[ch]); i += 1; self.last_variant = {}
            else:
                raise ValueError("No glyph for character %r (U+%04X) in word %r" % (ch, ord(ch), word))
        return out

def glyphs_width(gids):
    w = 0.0
    for k, gid in enumerate(gids):
        w += GL[gid].w_mm
        if k > 0:
            w += gap_between(gids[k-1], gid)
    return w

def place_glyphs(gids, x_start, baseline):
    """Return list of (gid, x_left_mm, baseline_mm) for consecutive glyphs starting at x_start."""
    out = []
    x = x_start
    for k, gid in enumerate(gids):
        if k > 0:
            x += gap_between(gids[k-1], gid)
        out.append((gid, x, baseline))
        x += GL[gid].w_mm
    return out, x

# ---------------- wrap & paginate ----------------
@dataclass
class Placed:
    gid: str
    x: float
    baseline: float
    page: int
    line_idx: int
    top_above: float = None

shaper = Shaper(args.seed)
placed = []
lines_debug = []
page = 0
line_in_page = 0
overflow = False
para_start_page_line = []

def new_line_first(page, margin_l, first_x, rest_x):
    return first_x if False else None

for pi, para in enumerate(PARAGRAPHS):
    if FORCE_BREAK_BEFORE >= 0 and pi == FORCE_BREAK_BEFORE and page == 0:
        page = 1; line_in_page = 0
    kind = para[0]
    if kind == "p":
        text = para[1]; marker = None
    elif kind == "bullet":
        text = para[1]; marker = "BULLET"
    elif kind == "num":
        marker = para[1]; text = para[2]
    else:
        raise ValueError(kind)
    # shape words
    raw_words = text.split()
    shaped_words = [shaper.shape_word(w, reset_context=True) for w in raw_words]
    word_widths = [glyphs_width(ws) for ws in shaped_words]
    # prefix widths / indents for first line
    if kind == "p":
        first_x = PAGE_RANGES[page][0] + (FIRST_INDENT if FIRST_INDENT > 0 else 0.0)
        rest_x = PAGE_RANGES[page][0]
        prefix_placed = []
    elif kind == "bullet":
        m_l = PAGE_RANGES[page][0]
        first_x = m_l + BULLET_INDENT
        rest_x = m_l + BULLET_INDENT
        prefix_placed = [("BULLET", m_l + 0.9, GL["BULLET"].top_above_mm, 0.0)]
    else:  # num
        m_l = PAGE_RANGES[page][0]
        marker_gids = shaper.shape_word(marker, reset_context=True)
        mw = glyphs_width(marker_gids)
        first_x = m_l + 0.8 + mw + 2.5
        rest_x = first_x
        prefix_placed = []
        _pl, _ = place_glyphs(marker_gids, m_l + 0.8, 0.0)
        for gid, gx, _gy in _pl:
            prefix_placed.append((gid, gx, None, 0.0))
    para_start_page_line.append((page, line_in_page))
    # greedy line fill, with marker/prefix on first line only
    cur = 0  # index of next word
    is_first_line_of_para = True
    while cur < len(shaped_words):
        if line_in_page >= LINES_PER_PAGE:
            if page >= 1:
                overflow = True; break
            page += 1; line_in_page = 0
            # continuation after page break keeps rest_x
        margin_l, margin_r = PAGE_RANGES[page]
        if is_first_line_of_para:
            x_start = first_x if page == para_start_page_line[-1][0] else rest_x
            cur_prefix = prefix_placed
            x = x_start
            line_has_prefix = True
            line_words = []
            line_text = []
        else:
            x_start = rest_x
            cur_prefix = []
            x = x_start
            line_has_prefix = False
            line_words = []
            line_text = []
        # if first line of paragraph started at previous page? handled by loop resets
        first_word_on_line = True
        while cur < len(shaped_words):
            ww = word_widths[cur]
            add = (0.0 if first_word_on_line else SPACE) + ww
            if not first_word_on_line and (x + add > margin_r + 1e-6):
                break  # line full
            if first_word_on_line and (x + ww > margin_r + 1e-6) and x > x_start + 1e-6:
                break
            if not first_word_on_line:
                x += SPACE
            line_words.append((shaped_words[cur], x))
            x += ww
            line_text.append(raw_words[cur])
            first_word_on_line = False
            cur += 1
            if cur >= len(shaped_words):
                break
        # record line
        bl = BASELINES[line_in_page]
        line_records = []
        if is_first_line_of_para:
            for item in cur_prefix:
                if len(item) == 3:
                    # prefix bullet: (gid, x, top_above, baseline_idx?) -- baseline passed separately
                    gid, gx, top_above, _unused = item
                    placed.append(Placed(gid, gx, bl, page, line_in_page, top_above=top_above))
                else:
                    gid, gx, top_above, _ = item
                    placed.append(Placed(gid, gx, bl, page, line_in_page, top_above=top_above))
        for ws, wx in line_words:
            pl, _ = place_glyphs(ws, wx, bl)
            for gid, gx, gy in pl:
                placed.append(Placed(gid, gx, bl, page, line_in_page, top_above=None))
        lines_debug.append(dict(page=page, line=line_in_page, baseline=bl,
                                text=("• " if kind == "bullet" and is_first_line_of_para else (marker + " " if kind == "num" and is_first_line_of_para else "")) + " ".join(line_text),
                                x_end=float(x), x_start=float(x_start), margin_r=margin_r, type=("first" if is_first_line_of_para else "wrap")))
        is_first_line_of_para = False
        line_in_page += 1
        if line_in_page >= LINES_PER_PAGE and cur < len(shaped_words):
            if page >= 1:
                overflow = True; break
            page += 1; line_in_page = 0
    if overflow:
        break

pages_lines = [0, 0]
for ld in lines_debug: pages_lines[ld["page"]] += 1
print("lines total: %d (page1=%d, page2=%d); overflow=%s" % (len(lines_debug), pages_lines[0], pages_lines[1], overflow))
for ld in lines_debug:
    print("  p%d L%02d  %-5s x=%.1f..%.1f/%.1f  %s" % (ld["page"]+1, ld["line"]+1, ld["type"], ld["x_start"], ld["x_end"], ld["margin_r"], ld["text"]))
if overflow:
    print("!!! TEXT DOES NOT FIT into one spread with current parameters")
    sys.exit(2)

# ---------------- render reading-oriented sheet at 600 dpi ----------------
SHEET_LEN_MM, SHEET_WID_MM = 332.0, 202.0   # reading orientation: X right (332), Y down (202)
W_R = int(round(SHEET_LEN_MM * PXMM))   # 7843 px (reading X / feed direction)
H_R = int(round(SHEET_WID_MM * PXMM))   # 4772 px (reading Y / cross-feed)
R = np.full((H_R, W_R), 255, np.uint8)

def stamp_region(dst, stamp, x_px, y_px):
    h, w = stamp.shape
    x0 = int(round(x_px)); y0 = int(round(y_px))
    x1 = x0 + w; y1 = y0 + h
    # clip
    sx0 = max(0, -x0); sy0 = max(0, -y0)
    dx0 = max(0, x0); dy0 = max(0, y0)
    dx1 = min(dst.shape[1], x1); dy1 = min(dst.shape[0], y1)
    if dx1 <= dx0 or dy1 <= dy0: return
    sub = stamp[sy0:sy0 + (dy1 - dy0), sx0:sx0 + (dx1 - dx0)]
    region = dst[dy0:dy1, dx0:dx1]
    np.minimum(region, 255 - sub, out=region)

for pl in placed:
    g = GL[pl.gid]
    top_above = g.top_above_mm if pl.top_above is None else pl.top_above
    top_y_mm = pl.baseline - top_above
    stamp_region(R, g.stamp, pl.x * PXMM, top_y_mm * PXMM)

# save reading previews
suffix = args.suffix
preview_w = 1500
prev_h = int(round(H_R * preview_w / W_R))
R_img = Image.fromarray(R, mode="L")
R_small = R_img.resize((preview_w, prev_h), Image.LANCZOS)
R_small.save(os.path.join(OUT_DIR, f"conspect_preview_text{suffix}.png"))
# grid-overlay preview in reading orientation
def make_grid_preview(save_path, width=1800):
    h = int(round(H_R * width / W_R))
    sx = width / W_R  # preview px per source px
    mmx = (W_R / SHEET_LEN_MM) * sx  # preview px per mm along reading X (332 mm)
    mmy = (H_R / SHEET_WID_MM) * sx  # preview px per mm along reading Y (202 mm)
    bg = Image.new("RGB", (width, h), (255, 255, 248))
    d = ImageDraw.Draw(bg)
    # vertical grid lines (perpendicular to text lines) approx: 5 mm spacing, 1.4 mm from outer edges
    x = 1.4
    while x < SHEET_LEN_MM - 0.1:
        c = (188, 222, 238)
        d.line([(x * mmx, 0), (x * mmx, h)], fill=c, width=1)
        x += 5.0
    # horizontal grid lines (text baselines on these), measured 1.99 + k*5.0116
    k = 0
    while True:
        y = args.grid_top + k * args.grid_step
        if y > SHEET_WID_MM: break
        d.line([(0, y * mmy), (width, y * mmy)], fill=(188, 222, 238), width=1)
        k += 1
    # red margin lines at 21 mm from outer edges
    for x in (21.0, SHEET_LEN_MM - 21.0):
        d.line([(x * mmx, 0), (x * mmx, h)], fill=(235, 150, 150), width=2)
    # fold at 166 mm from outer edges (unfolded spread: left page 0..166, right page 166..332)
    fx = 166.0 * mmx
    for yy in range(0, h, 14):
        d.line([(fx, yy), (fx, min(h, yy + 7))], fill=(180, 180, 180), width=2)
    ink = ImageOps.invert(R_small.resize((width, h), Image.LANCZOS))
    bg.paste(Image.new("RGB", (width, h), (25, 25, 30)), (0, 0), ink)
    bg.save(save_path, quality=92)
make_grid_preview(os.path.join(OUT_DIR, f"conspect_preview_on_grid{suffix}.png"))
print("saved previews:", os.path.join(OUT_DIR, f"conspect_preview_text{suffix}.png"), "and conspect_preview_on_grid")

# ---------------- build print page (Oficio 216x343 mm, 600 dpi) ----------------
# calibrated sheet origin in printer canvas (page mm from physical page top-left):
SHEET_ORIGIN_X_MM = 4.58
SHEET_ORIGIN_Y_MM = 2.65
PAGE_W_MM, PAGE_H_MM = 216.0, 343.0
PAGE_W = int(round(PAGE_W_MM * PXMM))   # 5102
PAGE_H = int(round(PAGE_H_MM * PXMM))   # 8102
# rotate reading sheet 90 deg clockwise -> canvas (x_b = 202 - Y, y_b = X)
C = np.rot90(R, k=3)
x0p = int(round(SHEET_ORIGIN_X_MM * PXMM)); y0p = int(round(SHEET_ORIGIN_Y_MM * PXMM))
page_img = np.full((PAGE_H, PAGE_W), 255, np.uint8)
y1 = y0p + C.shape[0]; x1 = x0p + C.shape[1]
assert y1 <= PAGE_H and x1 <= PAGE_W, (y1, PAGE_H, x1, PAGE_W)
region = page_img[y0p:y1, x0p:x1]
np.minimum(region, C, out=region)
# 1-bit threshold (black if < 128)
bw_bool = page_img < 128
black_fraction = float(bw_bool.mean())
print("print page %dx%d px; content black coverage: %.3f%% (%.2f%% of sheet)" % (
    PAGE_W, PAGE_H, black_fraction * 100.0, black_fraction * PAGE_W * PAGE_H / (C.shape[0] * C.shape[1]) * 100.0))
bw_img = Image.fromarray(np.where(bw_bool, 0, 255).astype(np.uint8), mode="L").point(lambda p: 255 if p >= 128 else 0, mode="1")
page_png = os.path.join(OUT_DIR, f"conspect_print_page{suffix}.png")
bw_img.save(page_png)
# page preview small (canvas orientation)
w = 800; h = int(round(PAGE_H * w / PAGE_W))
bw_img.convert("L").resize((w, h), Image.LANCZOS).save(os.path.join(OUT_DIR, f"conspect_print_page_preview{suffix}.jpg"), quality=88)
print("print bitmap saved:", page_png)
# also save layout metadata for the print step
meta_out = dict(scale=S, xh_final_mm=XH_FINAL, lines=len(lines_debug), pages_lines=pages_lines,
                sheet_origin_mm=[SHEET_ORIGIN_X_MM, SHEET_ORIGIN_Y_MM], page_px=[PAGE_W, PAGE_H],
                offset_px=[-103, -115], black_fraction=black_fraction, print_png=page_png,
                preview_text=os.path.join(OUT_DIR, f"conspect_preview_text{suffix}.png"),
                preview_grid=os.path.join(OUT_DIR, f"conspect_preview_on_grid{suffix}.png"))
json.dump(meta_out, open(os.path.join(OUT_DIR, f"conspect_build_meta{suffix}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
