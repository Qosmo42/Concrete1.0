#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""hc_forms.py — handwriting sample forms (specs, 600-dpi 1-bit previews, safe printing).

Forms:
  base-ru      — basic Cyrillic kit (2 lowercase variants, uppercase, digits/symbols, Russian links, 2 free lines)
  base-lat     — Latin + extra symbols + English/Russian combos (second side for Latin/extra chars)
  natural-a    — natural-mode add-on, side A: lowercase v3 (20 frequent) + v4 (8) + uppercase v2 (14) + free lines
  natural-b    — natural-mode add-on, side B: 64 frequent links/endings (incl. re-samples of disabled base links)

Every form is a spec (cells in mm relative to the printable-area origin) that is also used by hc_extract.py.
Forms are rendered as 1-bit 600 dpi A4 images in PAPER coordinates (origin shift = origin_mm) and printed
via printer_lib with the device print profile from the user store (offset -112,-115 px for Pantum A4 auto).

CLI:
  python hc_forms.py list
  python hc_forms.py preview [form_id ...] [--out DIR]
  python hc_forms.py print <form_id> --out DIR [--store DIR] [--device ID] [--profile a4_auto]
                           [--print --confirm-inserted]
Printing is REFUSED unless both --print and --confirm-inserted are given (the agent must first show the
preview and get the user's explicit "печатай" after the right sheet is loaded).
"""
import os
import sys
import json
import argparse

PXMM = 600.0 / 25.4
A4_W_MM, A4_H_MM = 210.0, 297.0
LEFT, WIDTH = 0.8, 198.4
ORIGIN_MM = (4.74, 4.86)   # printable-area origin in paper coords for A4 auto tray (Pantum M6500W)
FONT_DIR = r"C:\Windows\Fonts"
F_BOLD = os.path.join(FONT_DIR, "segoeuib.ttf")
F_REG = os.path.join(FONT_DIR, "segoeui.ttf")
F_SYM = os.path.join(FONT_DIR, "seguisym.ttf")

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
LAT_U = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ")
LAT_L = list("abcdefghijklmnopqrstuvwxyz")
SYMS = [
    ["→", "←", "↑", "↓", "&", "$", "^", "₽", "☆"],
    ["@", "#", "~", "|", "\\", "<", ">", "≈", "√"],
]
SYM_KEYS = {
    "→": "sym2_arrow_right", "←": "sym2_arrow_left", "↑": "sym2_arrow_up", "↓": "sym2_arrow_down",
    "&": "sym2_amp", "$": "sym2_dollar", "^": "sym2_caret", "₽": "sym2_ruble", "☆": "sym2_star",
    "@": "sym2_at", "#": "sym2_hash", "~": "sym2_tilde", "|": "sym2_bar", "\\": "sym2_backslash",
    "<": "sym2_lt", ">": "sym2_gt", "≈": "sym2_approx", "√": "sym2_sqrt",
}
ENG = [
    ["th", "he", "in", "er", "an", "re", "on", "at"],
    ["en", "nd", "ti", "es", "or", "te", "of", "ed"],
    ["the", "and", "ing", "ion", "ent", "for", "you", "pro"],
]
RUS2 = [
    ["ст", "ов", "во", "го", "ер", "ол", "ан", "ет"],
    ["ал", "ат", "ом", "ит", "ие", "ая", "ое", "ые"],
    ["ать", "ять", "ить", "еть", "ция", "ость", "ство", "ение"],
    ["ание", "ется", "ается", "ится", "про", "че", "чи", "ша"],
    ["ше", "ле", "ло", "ма", "ме", "мо", "му", "ую"],
]

# ---- natural add-on kit (frequency-weighted) ----
# lowercase v3: top-20 letters of Russian notes (~95% of letters); v4: top-8 (~59%)
NAT_LOWER_V3 = ["а", "в", "д", "е", "з", "и", "к", "л", "м", "н", "о", "п", "р", "с", "т", "у", "ч", "ы", "ь", "я"]
NAT_LOWER_V4 = ["а", "е", "и", "н", "о", "р", "с", "т"]
NAT_UPPER_V2 = ["А", "В", "Г", "Д", "Е", "И", "К", "М", "Н", "О", "П", "Р", "С", "Т"]
# 64 links: 11 re-samples of disabled base links + 24 bigrams + 29 trigrams (frequent in notes, not in base)
NAT_LINKS = [
    "ра", "ан", "че", "ол", "ат", "ом", "ло", "мо",
    "ал", "му", "ое", "тр", "да", "ны", "ва", "ль",
    "ор", "ис", "та", "нн", "ав", "за", "сл", "од",
    "ия", "ти", "ля", "ди", "ог", "ир", "ре", "вы",
    "те", "ри", "об", "ени", "стр", "дан", "ани", "нны",
    "анн", "ров", "ние", "ова", "иро", "ные", "ния", "тра",
    "для", "ост", "тся", "ных", "гра", "ран", "ото", "ста",
    "льн", "диа", "сло", "олн", "ком", "вая", "ред", "сле",
]
# prompts that already exist in base forms (re-samples get variant 2)
BASE_LINK_PROMPTS = set(sum(LINK_ROWS, [])) | set(sum(RUS2, []))
# prompts deliberately disabled in base after QA — re-sample gets a clean v2
BASE_DISABLED_LINKS = {"че", "ол", "ан", "ом", "ал", "ат", "ое", "мо", "му", "ло", "ра"}


def _cell(ch, kind, variant=1, block_kind=None):
    if kind == "lower":
        gid = "lower_%04x_v%d" % (ord(ch), variant)
    elif kind == "upper":
        gid = "upper_%04x%s" % (ord(ch), ("_v%d" % variant) if variant > 1 else "")
    elif kind == "liga":
        gid = "liga_%s_v%d" % ("_".join("%04x" % ord(c) for c in ch), variant)
    else:
        gid = kind
    return {"id": gid, "prompt": ch, "variant": variant}


def _row(block, row, y, cellH, lb, desc, ncols, cells_props):
    cells = []
    for ci, cp in enumerate(cells_props):
        c = dict(cp)
        c["x_mm"] = round(LEFT + ci * (WIDTH / ncols), 4)
        c["w_mm"] = round(WIDTH / ncols, 4)
        cells.append(c)
    return {"block": block, "row": row, "y_mm": y, "cellH": cellH, "lb": lb, "desc": desc,
            "ncols": ncols, "cells": cells}


def _spec(form_id):
    s = {"form_id": form_id, "left": LEFT, "width": WIDTH, "origin_mm": list(ORIGIN_MM),
         "paper_mm": [A4_W_MM, A4_H_MM], "sections": [], "rows": [], "free_lines": []}
    if form_id == "base-ru":
        s.update(title="Бланк №1 — кириллица, цифры, знаки, связки", subtitle="лист 1 / 1",
                 instructions="Пиши своей обычной ручкой, как в тетради, не старайся «красиво». "
                              "Заполняй нижние прямоугольники под подсказками; свободные строки — внизу.")
        rows = []
        r = 0
        s["sections"].append(dict(y_mm=9.8, title="СТРОЧНЫЕ БУКВЫ — 2 ВАРИАНТА",
                                  hint="в строке <1> — первый вариант буквы, в строке <2> — второй, чуть иначе"))
        for grp in LOWER_GROUPS:
            for v in (1, 2):
                cells = [_cell(ch, "lower", v) for ch in grp]
                rows.append(_row("lower", r, 14.0 + r * 14.2, 14.2, 3.5, 2.8, 11, cells))
                r += 1
        s["sections"].append(dict(y_mm=100.4, title="ЗАГЛАВНЫЕ (ПРОПИСНЫЕ) БУКВЫ",
                                  hint="по одному разу каждую"))
        for r2, grp in enumerate(UPPER_GROUPS):
            cells = [_cell(ch, "upper", 1) for ch in grp]
            rows.append(_row("upper", r2, 104.0 + r2 * 14.6, 14.6, 3.5, 3.0, 11, cells))
        s["sections"].append(dict(y_mm=149.6, title="ЦИФРЫ И ЗНАКИ",
                                  hint="все так, как ты обычно пишешь в конспекте"))
        for r2, arr in enumerate(DP_ROWS):
            cells = []
            for ch in arr:
                if ch.isdigit():
                    cells.append(_cell(ch, "digit_%s" % ch, 1))
                elif ch in SPECIAL_NAMES:
                    cells.append(_cell(ch, "sym_" + SPECIAL_NAMES[ch], 1))
                else:
                    cells.append(_cell(ch, "letter_%s" % ch, 1))
            rows.append(_row("dp", r2, 152.6 + r2 * 13.8, 13.8, 3.3, 2.6, 12, cells))
        s["sections"].append(dict(y_mm=196.4, title="СВЯЗКИ И СОЕДИНЕНИЯ",
                                  hint="пиши так, как эти буквы соединяются у тебя в тетради"))
        for r2, arr in enumerate(LINK_ROWS):
            cells = [{"id": "liga_%s" % "_".join("%04x" % ord(c) for c in s_), "prompt": s_, "variant": 1}
                     for s_ in arr]
            rows.append(_row("links", r2, 198.8 + r2 * 14.4, 14.4, 3.3, 3.0, 8, cells))
        s["sections"].append(dict(y_mm=242.6, title="СВОБОДНЫЕ СТРОКИ",
                                  hint="2 строки обычного текста, как в тетради, — не старайся"))
        s["free_lines"] = [{"y_mm": 258.9, "x0_mm": LEFT, "x1_mm": LEFT + WIDTH},
                           {"y_mm": 274.1, "x0_mm": LEFT, "x1_mm": LEFT + WIDTH}]
        s["rows"] = rows
        return s
    if form_id == "base-lat":
        s.update(title="Бланк №2 — латиница, знаки и новые связки", subtitle="лист 1 / 1",
                 instructions="Пиши своей обычной ручкой, как в тетради, не старайся «красиво». "
                              "Заполняй нижние прямоугольники под подсказками; свободные строки — внизу.")
        rows = []
        s["sections"].append(dict(y_mm=9.6, title="ЛАТИНСКИЕ ЗАГЛАВНЫЕ (A–Z)", hint="по одному разу каждую; пиши как обычно"))
        for r in range(2):
            rows.append(_row("lat_upper", r, 13.8 + r * 14.0, 14.0, 3.3, 2.8, 13,
                             [_cell(ch, "lat_upper_" + ch, 1) for ch in LAT_U[r * 13:(r + 1) * 13]]))
        s["sections"].append(dict(y_mm=42.4, title="ЛАТИНСКИЕ СТРОЧНЫЕ (a–z)", hint="по одному разу каждую; пиши как обычно"))
        for r in range(2):
            rows.append(_row("lat_lower", r, 46.6 + r * 14.0, 14.0, 3.3, 2.8, 13,
                             [_cell(ch, "lat_lower_" + ch, 1) for ch in LAT_L[r * 13:(r + 1) * 13]]))
        s["sections"].append(dict(y_mm=75.2, title="СИМВОЛЫ И ЗНАКИ", hint="стрелки, валюты, математика — пиши как обычно"))
        for r in range(2):
            rows.append(_row("symbols", r, 79.4 + r * 13.8, 13.8, 3.3, 2.6, 9,
                             [{"id": SYM_KEYS[ch], "prompt": ch, "variant": 1} for ch in SYMS[r]]))
        s["sections"].append(dict(y_mm=107.6, title="АНГЛИЙСКИЕ СОЧЕТАНИЯ",
                                  hint="пиши так, как соединяешь буквы в английских словах"))
        for r in range(3):
            rows.append(_row("english", r, 111.8 + r * 14.2, 14.2, 3.3, 2.8, 8,
                             [{"id": "eng_" + s_, "prompt": s_, "variant": 1} for s_ in ENG[r]]))
        s["sections"].append(dict(y_mm=155.0, title="РУССКИЕ СВЯЗКИ И СОЧЕТАНИЯ — НОВЫЕ",
                                  hint="пиши так, как эти буквы соединяются у тебя в словах"))
        for r in range(5):
            rows.append(_row("rus2", r, 159.2 + r * 14.2, 14.2, 3.3, 2.8, 8,
                             [{"id": "liga2_%s" % "_".join("%04x" % ord(c) for c in s_), "prompt": s_, "variant": 1}
                              for s_ in RUS2[r]]))
        s["sections"].append(dict(y_mm=230.8, title="СВОБОДНЫЕ СТРОКИ",
                                  hint="1) русские связки/слова подряд  2) английские слова (Excel, Data, Project…)  3) любой текст"))
        s["free_lines"] = [{"y_mm": 247.1 + i * 15.2, "x0_mm": LEFT, "x1_mm": LEFT + WIDTH} for i in range(3)]
        s["rows"] = rows
        return s
    if form_id == "natural-a":
        s.update(title="Бланк natural-A — дополнительные варианты букв", subtitle="лист 1 / 2",
                 instructions="Для естественного режима. Пиши быстро, как на лекции, не старайся «красиво»: "
                              "это третьи/четвёртые варианты букв. Заполняй нижние прямоугольники; свободные строки — внизу.")
        rows = []
        s["sections"].append(dict(y_mm=9.6, title="СТРОЧНЫЕ — ВАРИАНТ 3 (20 частых букв)",
                                  hint="пиши как обычно, но быстро"))
        rows.append(_row("lower", 0, 13.8, 16.0, 3.4, 2.8, 10,
                         [_cell(ch, "lower", 3) for ch in NAT_LOWER_V3[:10]]))
        rows.append(_row("lower", 1, 29.8, 16.0, 3.4, 2.8, 10,
                         [_cell(ch, "lower", 3) for ch in NAT_LOWER_V3[10:]]))
        s["sections"].append(dict(y_mm=46.6, title="СТРОЧНЫЕ — ВАРИАНТ 4 (8 самых частых)",
                                  hint="ещё один, самый быстрый вариант"))
        rows.append(_row("lower", 2, 50.8, 16.0, 3.4, 2.8, 8,
                         [_cell(ch, "lower", 4) for ch in NAT_LOWER_V4]))
        s["sections"].append(dict(y_mm=68.0, title="ЗАГЛАВНЫЕ — ВАРИАНТ 2 (14 частых)",
                                  hint="пиши как обычно, быстро"))
        rows.append(_row("upper", 0, 72.2, 16.4, 3.4, 2.9, 7,
                         [_cell(ch, "upper", 2) for ch in NAT_UPPER_V2[:7]]))
        rows.append(_row("upper", 1, 88.6, 16.4, 3.4, 2.9, 7,
                         [_cell(ch, "upper", 2) for ch in NAT_UPPER_V2[7:]]))
        s["rows"] = rows
        s["sections"].append(dict(y_mm=106.2, title="СВОБОДНЫЕ СТРОКИ",
                                  hint="1) 2–3 фразы обычного текста, быстро  2) любой текст"))
        s["free_lines"] = [{"y_mm": 124.0 + i * 16.0, "x0_mm": LEFT, "x1_mm": LEFT + WIDTH} for i in range(2)]
        return s
    if form_id == "natural-b":
        s.update(title="Бланк natural-B — связки и сочетания", subtitle="лист 2 / 2",
                 instructions="Для естественного режима. Пиши быстро, как соединяешь буквы в словах; "
                              "каждая клетка — отдельное сочетание; свободные строки — внизу.")
        rows = []
        s["sections"].append(dict(y_mm=9.6, title="СВЯЗКИ И СОЧЕТАНИЯ — 64",
                                  hint="2–3 буквы; пиши слитно, как в словах"))
        for r in range(8):
            chunk = NAT_LINKS[r * 8:(r + 1) * 8]
            cells = []
            for s_ in chunk:
                v = 2 if s_ in BASE_LINK_PROMPTS else 1
                cells.append({"id": "liga_%s_v%d" % ("_".join("%04x" % ord(c) for c in s_), v),
                              "prompt": s_, "variant": v})
            rows.append(_row("links", r, 13.8 + r * 17.0, 17.0, 3.4, 3.0, 8, cells))
        s["rows"] = rows
        s["sections"].append(dict(y_mm=151.0, title="СВОБОДНЫЕ СТРОКИ",
                                  hint="1) фразы с этими сочетаниями (быстро)  2) любой текст"))
        s["free_lines"] = [{"y_mm": 168.5 + i * 16.0, "x0_mm": LEFT, "x1_mm": LEFT + WIDTH} for i in range(2)]
        return s
    raise KeyError(form_id)


FORM_IDS = ["base-ru", "base-lat", "natural-a", "natural-b"]


def build_spec(form_id):
    spec = _spec(form_id)
    # validate
    if form_id in ("natural-a", "natural-b"):
        ids = [c["id"] for r in spec["rows"] for c in r["cells"]]
        assert len(ids) == len(set(ids)), "duplicate glyph ids in %s" % form_id
    if form_id == "natural-b":
        assert len(NAT_LINKS) == 64 and len(set(NAT_LINKS)) == 64
    return spec


# ---------------- rendering ----------------
def _load_fonts():
    from PIL import ImageFont
    out = {}
    for key, path in (("bold", F_BOLD), ("reg", F_REG), ("sym", F_SYM)):
        if not os.path.exists(path):
            raise SystemExit("font not found: %s" % path)
        out[key] = path
    return out


def _is_symbol_prompt(p):
    if len(p) > 3:
        return False
    for ch in p:
        o = ord(ch)
        if o < 0x250:
            return False
        if 0x400 <= o <= 0x4FF:  # Cyrillic
            return False
    return True


def render_form(spec, out_png):
    """Renders the form as a 600-dpi 1-bit A4 PNG (paper coordinates; content shifted by origin_mm)."""
    from PIL import Image, ImageDraw, ImageFont
    paths = _load_fonts()
    ox, oy = spec["origin_mm"]
    Wp = int(round(A4_W_MM * PXMM))
    Hp = int(round(A4_H_MM * PXMM))
    img = Image.new("L", (Wp, Hp), 255)
    d = ImageDraw.Draw(img)
    BLACK = 25
    HINT = 85
    LIGHT = 120

    def x_px(xmm):
        return int(round((ox + xmm) * PXMM))

    def y_px(ymm):
        return int(round((oy + ymm) * PXMM))

    def line_mm(x0, y0, x1, y1, width_mm, fill=BLACK):
        d.line([(x_px(x0), y_px(y0)), (x_px(x1), y_px(y1))], fill=fill, width=max(1, int(round(width_mm * PXMM))))

    def text_mm(x, y, w, h, text, font_key, size_pt, fill=BLACK, anchor="mm"):
        f = ImageFont.truetype(paths[font_key], int(round(size_pt * 0.3528 * PXMM)))
        if anchor == "mm":
            d.text((x_px(x + w / 2.0), y_px(y + h / 2.0)), text, font=f, fill=fill, anchor="mm")
        elif anchor == "lm":
            d.text((x_px(x), y_px(y + h / 2.0)), text, font=f, fill=fill, anchor="lm")
        elif anchor == "rm":
            d.text((x_px(x + w), y_px(y + h / 2.0)), text, font=f, fill=fill, anchor="rm")

    def vtext_mm(x, y, text, size_pt=6.2, fill=LIGHT):
        f = ImageFont.truetype(paths["reg"], int(round(size_pt * 0.3528 * PXMM)))
        d.text((x_px(x), y_px(y)), text, font=f, fill=fill, anchor="rm")

    def dotted_guide(x0, x1, y):
        """Baseline guide: sparse 2x2 px dots every 7 px (prints as a light dotted line in 1-bit)."""
        py = y_px(y)
        step = 7
        for px in range(x_px(x0), x_px(x1) - 1, step):
            d.rectangle([px, py - 1, px + 1, py], fill=BLACK)

    L = spec["left"]; W = spec["width"]
    # header
    text_mm(L, 0.2, W - 24, 5.4, spec["title"], "bold", 12.8, BLACK, "lm")
    text_mm(L, 0.2, W, 5.4, spec.get("subtitle", ""), "reg", 7.0, HINT, "rm")
    text_mm(L, 5.3, W, 3.8, spec.get("instructions", ""), "reg", 6.6, 55, "lm")

    # sections
    for sec in spec.get("sections", []):
        y = sec["y_mm"]
        text_mm(L, y, W * 0.52, 4.0, sec["title"], "bold", 8.6, BLACK, "lm")
        text_mm(L, y, W, 4.0, sec.get("hint", ""), "reg", 6.6, HINT, "rm")

    # rows/cells
    for row in spec["rows"]:
        y = row["y_mm"]; ch_ = row["cellH"]; lb = row["lb"]; desc = row["desc"]
        ncols = row["ncols"]; cw = W / ncols
        for ci, cell in enumerate(row["cells"]):
            x = L + ci * cw
            # borders
            d.rectangle([x_px(x), y_px(y), x_px(x + cw), y_px(y + ch_)], outline=BLACK,
                        width=max(1, int(round(0.26 * PXMM))))
            line_mm(x, y + lb, x + cw, y + lb, 0.20, BLACK)
            prompt = cell["prompt"]
            fkey = "sym" if _is_symbol_prompt(prompt) else "bold"
            pt = 8.4 if len(prompt) <= 2 else 7.6
            text_mm(x, y, cw, lb, prompt, fkey, pt, BLACK, "mm")
            if cell.get("variant", 1) > 1 and row["block"] in ("lower",):
                vtext_mm(x + cw - 0.7, y + 0.4, "v%d" % cell["variant"], 5.8, LIGHT)
            # dotted writing baseline
            gy = y + ch_ - desc
            dotted_guide(x + 1.0, x + cw - 1.0, gy)

    for fl in spec.get("free_lines", []):
        dotted_guide(fl.get("x0_mm", L) + 1.0, fl.get("x1_mm", L + W) - 1.0, fl["y_mm"])

    bw = img.point(lambda p: 255 if p >= 128 else 0, mode="1")
    os.makedirs(os.path.dirname(os.path.abspath(out_png)), exist_ok=True)
    bw.save(out_png)
    return out_png


def make_preview_jpg(png_path, jpg_path, width=1200):
    from PIL import Image
    im = Image.open(png_path).convert("L")
    h = int(round(width * im.size[1] / im.size[0]))
    im.resize((width, h), Image.LANCZOS).save(jpg_path, quality=88)


# ---------------- printing ----------------
def print_form(form_id, out_dir, store=None, device_id=None, profile_name="a4_auto",
               do_print=False, confirm_inserted=False, printer_override=None, doc_name=None):
    here = os.path.dirname(os.path.abspath(__file__))
    if here not in sys.path:
        sys.path.insert(0, here)
    import hc_store
    import printer_lib as pl
    home = store or hc_store.default_home()
    prof = hc_store.load_profile(home)
    if prof is None:
        raise SystemExit("store not initialized: %s" % home)
    png = os.path.join(os.path.abspath(out_dir), form_id + ".png")
    if not os.path.exists(png):
        render_form(build_spec(form_id), png)
    # device profile
    devs = prof.get("devices") or {}
    device_id = device_id or next(iter(devs), None)
    if not device_id or device_id not in devs:
        raise SystemExit("device %r not found in store; pass --device" % device_id)
    dev = devs[device_id]
    pr = dev.get("printer") or {}
    pf = (pr.get("profiles") or {}).get(profile_name)
    if not pf:
        raise SystemExit("print profile %r not found for device %s" % (profile_name, device_id))
    printer_name = printer_override or pr.get("windows_name")
    pl.PRINTER_NAME = printer_name
    kwargs = dict(paper=int(pf.get("paper", 9)), source=int(pf.get("source", 7)),
                  paper_length=int(pf.get("paper_length_dmm", 2970)),
                  paper_width=int(pf.get("paper_width_dmm", 2100)),
                  offset_px=tuple(pf.get("offset_px", [-112, -115])),
                  max_black_fraction=0.15)
    doc = doc_name or ("Handwriting form %s" % form_id)
    info = pl.print_bitmaps([png], doc_name=doc, preview_only=True, **kwargs)
    print("dry check ok: %s (black fraction guard passed); printer=%r profile=%s paper=%s source=%s offset=%s" % (
        os.path.basename(png), printer_name, profile_name, kwargs["paper"], kwargs["source"], kwargs["offset_px"]))
    if not do_print:
        print("dry run only (add --print --confirm-inserted after the user confirms the sheet is loaded).")
        return info
    if not confirm_inserted:
        raise SystemExit("REFUSED: --print requires --confirm-inserted (user must confirm the right sheet is loaded).")
    pl.print_bitmaps([png], doc_name=doc, preview_only=False, **kwargs)
    print("SUBMITTED print job:", doc)
    return info


def main():
    ap = argparse.ArgumentParser(description="handwritten-conspect forms (specs, preview, print)")
    sub = ap.add_subparsers(dest="cmd")
    sub.add_parser("list")
    p_prev = sub.add_parser("preview")
    p_prev.add_argument("forms", nargs="*", default=[])
    p_prev.add_argument("--out", default=os.path.join(os.getcwd(), "out", "forms"))
    p_print = sub.add_parser("print")
    p_print.add_argument("form_id", choices=FORM_IDS)
    p_print.add_argument("--out", default=os.path.join(os.getcwd(), "out", "forms"))
    p_print.add_argument("--store", default=None)
    p_print.add_argument("--device", default=None)
    p_print.add_argument("--profile", default="a4_auto")
    p_print.add_argument("--print", dest="do_print", action="store_true")
    p_print.add_argument("--confirm-inserted", action="store_true")
    args = ap.parse_args()
    if args.cmd == "list":
        for fid in FORM_IDS:
            s = build_spec(fid)
            n = sum(len(r["cells"]) for r in s["rows"])
            print("%-10s cells=%-3d sides=1 sections=%d title=%s" % (fid, n, len(s["sections"]), s["title"]))
        return
    if args.cmd == "preview":
        forms = args.forms or FORM_IDS
        for fid in forms:
            spec = build_spec(fid)
            png = os.path.join(args.out, fid + ".png")
            render_form(spec, png)
            jpg = os.path.join(args.out, fid + "_preview.jpg")
            make_preview_jpg(png, jpg)
            spec_path = os.path.join(args.out, fid + ".spec.json")
            with open(spec_path, "w", encoding="utf-8") as f:
                json.dump(spec, f, ensure_ascii=False, indent=1)
            n = sum(len(r["cells"]) for r in spec["rows"])
            print("form %-10s cells=%-3d -> %s | %s | %s" % (fid, n, png, jpg, spec_path))
        return
    if args.cmd == "print":
        print_form(args.form_id, args.out, store=args.store, device_id=args.device, profile_name=args.profile,
                   do_print=args.do_print, confirm_inserted=args.confirm_inserted)
        return
    ap.print_help()


if __name__ == "__main__":
    main()
