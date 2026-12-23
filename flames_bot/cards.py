"""Static result cards (JPEG): couple artwork + multi-colour hearts + a glass panel with the result."""
from __future__ import annotations

import io
from collections import OrderedDict
from functools import lru_cache
from pathlib import Path
from typing import Tuple

from PIL import Image, ImageDraw

from . import fx
from . import hearts as H
from .art import font, mix

ROOT = Path(__file__).resolve().parent.parent
LAYERS = ROOT / "assets" / "cards"
SCENE = {"F": "friends", "L": "lovers", "A": "affection", "M": "marriage", "E": "enemies", "S": "siblings"}
EN_NAME = {"F": "Friends", "L": "Lovers", "A": "Affection", "M": "Marriage", "E": "Enemies", "S": "Siblings"}
ACCENT = {"F": (60, 150, 225), "L": (225, 35, 95), "A": (245, 85, 140), "M": (200, 140, 30), "E": (125, 65, 195), "S": (70, 160, 80)}
CARD_W, CARD_H = 540, 676
LOADER_PCTS = (13, 25, 38, 50, 63, 75, 88, 100)   # progress shown by the 8 loading images / captions


def card_safe(name: str) -> bool:
    """The bundled fonts cover Latin only; other scripts are shown in the caption instead of the image."""
    return all(ord(c) < 0x250 for c in name)


@lru_cache(maxsize=8)
def _layers(letter: str) -> Tuple[Image.Image, Image.Image]:
    key = SCENE[letter]
    return (Image.open(LAYERS / f"{key}_bg.png").convert("RGBA"), Image.open(LAYERS / f"{key}_fg.png").convert("RGBA"))


def _fit(text: str, face: str, size: int, max_w: int, min_size: int = 14):
    while size > min_size and font(face, size).getlength(text) > max_w:
        size -= 2
    f = font(face, size)
    while f.getlength(text) > max_w and len(text) > 3:
        text = text[:-2].rstrip() + "…"
    return f, text


def _panel(top: Image.Image, letter: str, n1: str, n2: str, pct: int, bot: str) -> None:
    w, h = top.size
    acc = ACCENT[letter]
    dark = mix(acc, (60, 20, 90), 0.45)
    x0, x1, y0, y1 = 24, w - 24, int(h * 0.585), h - 20
    shadow = Image.new("RGBA", top.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([x0 + 3, y0 + 6, x1 + 3, y1 + 6], 30, fill=(90, 30, 110, 70))
    top.alpha_composite(shadow)
    d = ImageDraw.Draw(top, "RGBA")
    d.rounded_rectangle([x0, y0, x1, y1], 30, fill=(255, 255, 255, 232), outline=acc + (255,), width=4)
    cx = w // 2
    d.text((cx, y0 + 28), "FLAMES RESULT", font=font("Pacifico-Regular.ttf", 30), fill=dark, anchor="mm")

    # names
    ny = y0 + 72
    if card_safe(n1) and card_safe(n2):
        a, b = n1.upper(), n2.upper()
        size = 30
        while size > 14:
            f = font("Poppins-Bold.ttf", size)
            if f.getlength(a) + f.getlength(b) + 54 <= (x1 - x0) - 40:
                break
            size -= 2
        f = font("Poppins-Bold.ttf", size)
        a = _fit(a, "Poppins-Bold.ttf", size, 190)[1] if f.getlength(a) > 190 else a
        b = _fit(b, "Poppins-Bold.ttf", size, 190)[1] if f.getlength(b) > 190 else b
        wa, wb = f.getlength(a), f.getlength(b)
        total = wa + wb + 54
        sx = cx - total / 2
        d.text((sx, ny), a, font=f, fill=dark, anchor="lm")
        hs = fx.heart_sprite((255, 92, 150), 30)
        top.alpha_composite(hs, (int(sx + wa + 27 - hs.width / 2), ny - hs.height // 2))
        d.text((sx + wa + 54, ny), b, font=f, fill=dark, anchor="lm")
    else:
        d.text((cx, ny), "Two Names, One Story", font=font("Poppins-Medium.ttf", 24), fill=dark, anchor="mm")

    # relationship
    d.text((cx, y0 + 126), EN_NAME[letter], font=font("Pacifico-Regular.ttf", 52), fill=acc, anchor="mm",
           stroke_width=2, stroke_fill=(255, 255, 255, 255))
    # compatibility bar
    d.text((cx, y0 + 172), f"Compatibility  {pct}%", font=font("Poppins-Bold.ttf", 20), fill=dark, anchor="mm")
    bx0, bx1, by0, by1 = x0 + 36, x1 - 36, y0 + 188, y0 + 210
    d.rounded_rectangle([bx0, by0, bx1, by1], 12, fill=(235, 220, 245, 255))
    fill_w = max(24, int((bx1 - bx0) * pct / 100))
    grad = Image.new("RGBA", (fill_w, by1 - by0))
    gp = grad.load()
    for x in range(fill_w):
        c = mix((255, 140, 190), (160, 110, 235), x / max(1, fill_w - 1))
        for y in range(by1 - by0):
            gp[x, y] = c + (255,)
    mask = Image.new("L", grad.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, fill_w - 1, by1 - by0 - 1], 12, fill=255)
    top.paste(grad, (bx0, by0), mask)
    d.text((cx, y1 - 22), f"@{bot}" if bot else "FLAMES Love Calculator", font=font("Poppins-Medium.ttf", 18),
           fill=mix(acc, (90, 60, 120), 0.4), anchor="mm")


def build_card(letter: str, n1: str, n2: str, pct: int, bot: str) -> Image.Image:
    """One still frame: background + multi-colour hearts (behind) + characters and result panel."""
    bg, fg = _layers(letter)
    top = fg.copy()
    _panel(top, letter, n1, n2, pct, bot)
    specs = fx.default_hearts(seed=ord(letter) * 7, count=12)
    return fx.build_frames(bg, top, specs, 1)[0]


_cache: "OrderedDict[tuple, Tuple[bytes, str]]" = OrderedDict()


def render_card(letter: str, n1: str, n2: str, pct: int, bot: str = "") -> Tuple[bytes, str]:
    """Blocking (run it in a thread). Returns (JPEG bytes, filename); cached for repeat requests."""
    key = (letter, n1, n2, pct, bot)
    if key in _cache:
        _cache.move_to_end(key)
        return _cache[key]
    buf = io.BytesIO()
    build_card(letter, n1, n2, pct, bot).convert("RGB").save(buf, format="JPEG", quality=93, optimize=True)
    out = (buf.getvalue(), "flames.jpg")
    _cache[key] = out
    while len(_cache) > 48:
        _cache.popitem(last=False)
    return out
