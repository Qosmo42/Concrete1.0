"""Original chibi-anime couple illustrations, drawn procedurally with Pillow.

No third-party artwork is used: every scene is generated from code, in one consistent
pastel romantic style (pink / purple / pastel). Drop your own PNG/JPG/GIF files into
assets/custom/<scene>.<ext> to override any scene without touching code.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass, field, replace
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFilter, ImageFont

Color = Tuple[int, int, int]
FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"
SS = 2  # supersampling factor


@lru_cache(maxsize=64)
def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(str(FONT_DIR / name), size)
    except OSError:
        return ImageFont.truetype("DejaVuSans-Bold.ttf", size)


def mix(a: Color, b: Color, f: float) -> Color:
    return tuple(int(a[i] + (b[i] - a[i]) * f) for i in range(3))  # type: ignore[return-value]


def rgba(c: Color, a: int = 255) -> Tuple[int, int, int, int]:
    return (c[0], c[1], c[2], a)


def ell_poly(cx, cy, rx, ry, ang=0.0, n=28):
    ca, sa = math.cos(ang), math.sin(ang)
    pts = []
    for k in range(n):
        t = 2 * math.pi * k / n
        x, y = rx * math.cos(t), ry * math.sin(t)
        pts.append((cx + x * ca - y * sa, cy + x * sa + y * ca))
    return pts


def star(d, cx, cy, r, fill):
    pts = []
    for k in range(8):
        rr = r if k % 2 == 0 else r * 0.28
        a = math.pi / 4 * k - math.pi / 2
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    d.polygon(pts, fill=fill)


def blossom(d, cx, cy, r, petal=(255, 183, 208), centre=(255, 236, 160)):
    for k in range(5):
        a = 2 * math.pi * k / 5
        d.polygon(ell_poly(cx + math.cos(a) * r * 0.62, cy + math.sin(a) * r * 0.62, r * 0.55, r * 0.38, a), fill=rgba(petal, 235))
    d.ellipse([cx - r * 0.22, cy - r * 0.22, cx + r * 0.22, cy + r * 0.22], fill=rgba(centre))


# ---------------------------------------------------------------------------- characters
SKIN: Color = (255, 228, 212)
INK: Color = (70, 48, 78)


@dataclass(frozen=True)
class Char:
    hair: Color = (255, 150, 190)
    hair_style: str = "long"        # long | bob | short | twin | spiky | bun
    eye: Color = (110, 90, 220)
    expr: str = "smile"             # smile | open | closed | heart | angry | shy | wink | sad
    outfit: str = "sailor"          # sailor | blazer | dress | hoodie | suit | wedding
    c1: Color = (60, 70, 140)
    c2: Color = (235, 70, 100)
    c3: Color = (60, 60, 90)
    skirt: bool = True
    girl: bool = True
    extras: Tuple[str, ...] = ()    # bow | cap | veil | blush | sweat | flower | glasses | bowtie
    hands: Tuple[Optional[Tuple[float, float]], Optional[Tuple[float, float]]] = (None, None)  # (left, right) in units


def draw_char(img: Image.Image, cx: float, cy: float, u: float, c: Char) -> None:
    d = ImageDraw.Draw(img, "RGBA")
    hair_dark = mix(c.hair, (30, 20, 50), 0.35)
    hair_light = mix(c.hair, (255, 255, 255), 0.45)

    def E(x0, y0, x1, y1, **k):
        d.ellipse([cx + x0 * u, cy + y0 * u, cx + x1 * u, cy + y1 * u], **k)

    def P(pts, **k):
        d.polygon([(cx + x * u, cy + y * u) for x, y in pts], **k)

    def L(pts, w, fill):
        d.line([(cx + x * u, cy + y * u) for x, y in pts], fill=fill, width=max(1, int(w * u)), joint="curve")

    def A(x0, y0, x1, y1, a0, a1, w, fill):
        d.arc([cx + x0 * u, cy + y0 * u, cx + x1 * u, cy + y1 * u], a0, a1, fill=fill, width=max(1, int(w * u)))

    # ---- shadow
    E(-34, 100, 34, 112, fill=(80, 40, 110, 40))

    # ---- back hair / veil
    if c.hair_style == "long":
        E(-38, -38, 38, 26, fill=rgba(c.hair), outline=rgba(hair_dark), width=max(1, int(1.3 * u))); d.rounded_rectangle([cx - 38 * u, cy - 2 * u, cx + 38 * u, cy + 70 * u], int(18 * u), fill=rgba(c.hair), outline=rgba(hair_dark), width=max(1, int(1.3 * u))); E(-36.5, -34, 36.5, 24, fill=rgba(c.hair))
    elif c.hair_style == "bob":
        E(-38, -38, 38, 40, fill=rgba(c.hair), outline=rgba(hair_dark), width=max(1, int(1.3 * u)))
    elif c.hair_style == "twin":
        E(-36, -36, 36, 20, fill=rgba(c.hair), outline=rgba(hair_dark), width=max(1, int(1.3 * u)))
        for s in (-1, 1):
            E(s * 40 - 12, -2, s * 40 + 12, 62, fill=rgba(c.hair), outline=rgba(hair_dark), width=max(1, int(1.3 * u))); E(s * 40 - 8, 40, s * 40 + 8, 66, fill=rgba(hair_dark))
    elif c.hair_style == "bun":
        E(-35, -36, 35, 14, fill=rgba(c.hair), outline=rgba(hair_dark), width=max(1, int(1.3 * u))); E(-15, -58, 15, -32, fill=rgba(c.hair), outline=rgba(hair_dark), width=max(1, int(1.3 * u))); E(-9, -50, 9, -40, fill=rgba(hair_light, 160))
    else:  # short / spiky
        E(-35, -36, 35, 14, fill=rgba(c.hair), outline=rgba(hair_dark), width=max(1, int(1.3 * u)))
    if "veil" in c.extras:
        P([(-30, -34), (30, -34), (52, 78), (-52, 78)], fill=(255, 255, 255, 120))

    # ---- body
    legs_y0, legs_y1 = 76, 100
    if c.outfit in ("sailor", "blazer", "dress", "hoodie", "suit", "wedding"):
        torso = {"sailor": (255, 255, 255), "blazer": c.c1, "dress": c.c1, "hoodie": c.c1, "suit": (40, 40, 60), "wedding": (255, 255, 255)}[c.outfit]
        # legs / skirt first
        if c.outfit == "wedding":
            P([(-17, 60), (17, 60), (50, 102), (-50, 102)], fill=rgba((255, 255, 255)))
            for k in range(-2, 3):
                E(k * 20 - 12, 94, k * 20 + 12, 108, fill=rgba((250, 235, 245)))
            L([(-30, 100), (-8, 66)], 0.8, (225, 205, 225, 200)); L([(30, 100), (8, 66)], 0.8, (225, 205, 225, 200))
        elif c.outfit == "dress":
            P([(-17, 62), (17, 62), (32, 98), (-32, 98)], fill=rgba(c.c1)); P([(-32, 94), (32, 94), (33, 100), (-33, 100)], fill=rgba(c.c2))
            for x in (-8, 8):
                E(x - 5, 98, x + 5, 108, fill=rgba((250, 235, 225)))
        elif c.skirt:
            P([(-18, 62), (18, 62), (31, 94), (-31, 94)], fill=rgba(c.c3 if c.outfit != "sailor" else c.c1))
            for k in (-16, -6, 4, 14):
                L([(k * 0.6, 64), (k * 1.25, 93)], 0.6, (0, 0, 0, 35))
            for x in (-9, 9):
                d.rectangle([cx + (x - 4) * u, cy + 92 * u, cx + (x + 4) * u, cy + 104 * u], fill=rgba(SKIN))
                E(x - 7, 100, x + 7, 109, fill=rgba((90, 60, 80)))
        else:
            for x in (-9, 9):
                d.rectangle([cx + (x - 7) * u, cy + 62 * u, cx + (x + 7) * u, cy + 102 * u], fill=rgba(c.c3))
                E(x - 9, 99, x + 9, 109, fill=rgba((70, 50, 70)))
        # torso
        d.rounded_rectangle([cx - 19 * u, cy + 28 * u, cx + 19 * u, cy + 70 * u], int(9 * u), fill=rgba(torso))
        d.rectangle([cx - 5 * u, cy + 24 * u, cx + 5 * u, cy + 34 * u], fill=rgba(SKIN))
        if c.outfit == "sailor":
            P([(-19, 32), (0, 52), (19, 32), (26, 40), (0, 62), (-26, 40)], fill=rgba(c.c1))
            P([(-4, 50), (4, 50), (9, 62), (0, 58), (-9, 62)], fill=rgba(c.c2)); E(-4, 46, 4, 54, fill=rgba(c.c2))
        elif c.outfit == "blazer":
            P([(-6, 30), (6, 30), (0, 58)], fill=(255, 255, 255, 255)); P([(-6, 30), (-1, 58), (-19, 52), (-12, 32)], fill=rgba(mix(c.c1, (255, 255, 255), 0.18)))
            P([(6, 30), (1, 58), (19, 52), (12, 32)], fill=rgba(mix(c.c1, (255, 255, 255), 0.18)))
            P([(-3, 34), (3, 34), (4, 56), (0, 60), (-4, 56)], fill=rgba(c.c2))
        elif c.outfit == "suit":
            P([(-7, 30), (7, 30), (0, 62)], fill=(255, 255, 255, 255)); P([(-7, 30), (-1, 62), (-19, 54), (-13, 31)], fill=rgba((70, 70, 96)))
            P([(7, 30), (1, 62), (19, 54), (13, 31)], fill=rgba((70, 70, 96)))
            P([(-9, 38), (0, 42), (-9, 47)], fill=rgba(c.c2)); P([(9, 38), (0, 42), (9, 47)], fill=rgba(c.c2)); E(-2.5, 39.5, 2.5, 44.5, fill=rgba(c.c2))
        elif c.outfit == "hoodie":
            E(-14, 24, 14, 40, fill=rgba(mix(c.c1, (0, 0, 0), 0.12))); d.rounded_rectangle([cx - 10 * u, cy + 54 * u, cx + 10 * u, cy + 66 * u], int(4 * u), fill=rgba(mix(c.c1, (0, 0, 0), 0.15)))
        elif c.outfit == "wedding":
            P([(-19, 36), (-8, 30), (0, 38), (8, 30), (19, 36), (19, 44), (-19, 44)], fill=rgba((255, 255, 255)))
            for k in range(-2, 3):
                E(k * 7 - 1.5, 52, k * 7 + 1.5, 55, fill=(255, 215, 235, 255))
        elif c.outfit == "dress":
            P([(-8, 30), (0, 40), (8, 30)], fill=rgba(c.c2))

    # ---- arms
    sleeve = {"sailor": (255, 255, 255), "wedding": (255, 255, 255), "suit": (40, 40, 60)}.get(c.outfit, c.c1)
    for side, hand in zip((-1, 1), c.hands):
        sx, sy = side * 18, 36
        hx, hy = hand if hand is not None else (side * 26, 74)
        mx, my = (sx + hx) / 2 + side * 3, (sy + hy) / 2
        L([(sx, sy), (mx, my), (hx, hy)], 9, rgba(sleeve))
        E(hx - 5.2, hy - 5.2, hx + 5.2, hy + 5.2, fill=rgba(SKIN))

    # ---- head
    E(-31, -29, 31, 30, fill=rgba(SKIN))
    E(-33, 4, -28, 16, fill=rgba(mix(SKIN, (230, 170, 160), 0.4))); E(28, 4, 33, 16, fill=rgba(mix(SKIN, (230, 170, 160), 0.4)))

    # ---- face
    exs = (-12.5, 12.5)
    expr = c.expr
    for i, ex in enumerate(exs):
        ey = 3
        if expr in ("smile", "closed") or (expr == "wink" and i == 1):
            A(ex - 7, ey - 3, ex + 7, ey + 9, 200, 340, 2.2, INK)
        elif expr == "heart":
            pts = [(ex + x * 0.34, ey + 2 - y * 0.34) for x, y in _HEART]
            P_abs = [(cx + x * u, cy + y * u) for x, y in pts]; d.polygon(P_abs, fill=rgba((255, 70, 120)))
            d.ellipse([cx + (ex - 4) * u, cy + (ey - 4) * u, cx + (ex - 1.5) * u, cy + (ey - 1.5) * u], fill=(255, 255, 255, 200))
        else:
            ry = 8.8 if expr not in ("angry",) else 6.2
            E(ex - 6.8, ey - ry, ex + 6.8, ey + ry, fill=(255, 255, 255, 255))
            ox = {"shy": 1.6 * (-1 if i == 0 else -1)}.get(expr, 0)
            E(ex - 5.4 + ox, ey - ry + 1.2, ex + 5.4 + ox, ey + ry + 0.6, fill=rgba(c.eye))
            E(ex - 5.4 + ox, ey + 0.5, ex + 5.4 + ox, ey + ry + 0.6, fill=rgba(mix(c.eye, (255, 255, 255), 0.35)))
            E(ex - 2.7 + ox, ey - 3, ex + 2.7 + ox, ey + 4, fill=rgba(mix(c.eye, (0, 0, 20), 0.75)))
            E(ex - 3.8 + ox, ey - 5, ex - 0.6 + ox, ey - 1.8, fill=(255, 255, 255, 255)); E(ex + 1.4 + ox, ey + 1.6, ex + 3.1 + ox, ey + 3.3, fill=(255, 255, 255, 230))
            A(ex - 7.4, ey - ry - 1, ex + 7.4, ey + ry - 3, 195, 345, 2.4, INK)
            if c.girl:
                s = -1 if i == 0 else 1
                L([(ex + s * 6.8, ey - 3), (ex + s * 10, ey - 6)], 1.3, INK)
    brow_y = -10
    if expr == "angry":
        L([(-20, brow_y - 3), (-6, brow_y + 3)], 2.4, mix(c.hair, (0, 0, 0), 0.4)); L([(20, brow_y - 3), (6, brow_y + 3)], 2.4, mix(c.hair, (0, 0, 0), 0.4))
    elif expr == "sad":
        L([(-19, brow_y + 2), (-6, brow_y - 3)], 1.8, hair_dark); L([(19, brow_y + 2), (6, brow_y - 3)], 1.8, hair_dark)
    elif expr not in ("closed", "heart"):
        A(-20, brow_y - 3, -5, brow_y + 6, 200, 330, 1.6, hair_dark); A(5, brow_y - 3, 20, brow_y + 6, 210, 340, 1.6, hair_dark)
    # blush
    if "blush" in c.extras or expr in ("shy", "heart"):
        for s in (-1, 1):
            E(s * 19 - 8, 12, s * 19 + 8, 21, fill=(255, 110, 150, 120))
            for k in range(3):
                L([(s * 19 - 4 + k * 3.5, 14.5), (s * 19 - 6 + k * 3.5, 19.5)], 0.7, (255, 255, 255, 140))
    # nose + mouth
    A(-1.6, 10, 1.6, 13, 20, 160, 0.9, (225, 165, 150))
    if expr in ("open",):
        E(-5.5, 15, 5.5, 25, fill=rgba((150, 40, 70))); E(-3.5, 21, 3.5, 25, fill=rgba((255, 130, 150)))
        d.arc([cx - 5.5 * u, cy + 15 * u, cx + 5.5 * u, cy + 25 * u], 0, 180, fill=INK, width=max(1, int(1.2 * u)))
    elif expr == "angry":
        A(-5, 19, 5, 26, 200, 340, 1.6, INK)
    elif expr == "sad":
        A(-4, 19, 4, 25, 200, 340, 1.4, INK)
    elif expr == "shy":
        L([(-3, 19), (3, 19.5)], 1.4, INK)
    else:
        A(-5.5, 12, 5.5, 22, 25, 155, 1.7, INK)
    if "sweat" in c.extras:
        P([(27, -6), (23, 4), (31, 4)], fill=(150, 215, 255, 230)); E(23, 1, 31, 9, fill=(150, 215, 255, 230))

    # ---- front hair
    if c.hair_style != "bun" or True:
        d.pieslice([cx - 36 * u, cy - 40 * u, cx + 36 * u, cy + 24 * u], 180, 360, fill=rgba(c.hair), outline=rgba(hair_dark), width=max(1, int(1.3 * u)))
        d.pieslice([cx - 32 * u, cy - 38 * u, cx + 32 * u, cy + 10 * u], 200, 330, fill=rgba(hair_light, 85))
    tips = {"spiky": [-10, 12, -14, 10, -12, 13, -9], "short": [8, 3, 10, 2, 9, 4, 7]}.get(c.hair_style, [9, 3, 12, 2, 11, 4, 8])
    n = len(tips)
    pts = [(-35, -8)]
    for k, h in enumerate(tips):
        xa = -35 + 70 * (k + 0.5) / n
        pts += [(-35 + 70 * k / n, -8 + 1), (xa, -8 + abs(h) + (6 if c.hair_style == "spiky" else 0))]
    pts += [(35, -8), (35, -20), (-35, -20)]
    P(pts, fill=rgba(c.hair))
    for s in (-1, 1):
        P([(s * 34, -10), (s * 29, -8), (s * 33, 22 if c.hair_style in ("long", "bob", "twin") else 10)], fill=rgba(c.hair))
    if c.hair_style == "spiky":
        for k in range(-3, 4):
            P([(k * 9 - 6, -33), (k * 9, -52 + abs(k) * 4), (k * 9 + 6, -33)], fill=rgba(c.hair))
    A(-26, -33, 26, -8, 210, 300, 2.2, mix(c.hair, (255, 255, 255), 0.6))
    # ---- accessories
    if "bow" in c.extras:
        P([(-28, -32), (-14, -40), (-14, -22)], fill=rgba(c.c2)); P([(-28, -32), (-42, -40), (-42, -22)], fill=rgba(c.c2)); E(-32, -36, -24, -28, fill=rgba(mix(c.c2, (0, 0, 0), 0.2)))
    if "cap" in c.extras:
        d.pieslice([cx - 34 * u, cy - 42 * u, cx + 34 * u, cy + 12 * u], 180, 360, fill=rgba(c.c2))
        d.rounded_rectangle([cx - 38 * u, cy - 12 * u, cx + 12 * u, cy - 5 * u], int(3 * u), fill=rgba(mix(c.c2, (0, 0, 0), 0.2)))
        E(-4, -44, 4, -36, fill=rgba((255, 255, 255)))
    if "flower" in c.extras or "veil" in c.extras:
        img2 = ImageDraw.Draw(img, "RGBA")
        for k, (fx, fy) in enumerate([(-24, -28), (-10, -36), (6, -37), (22, -29)]):
            blossom(img2, cx + fx * u, cy + fy * u, 6.5 * u, petal=(255, 190, 215) if k % 2 else (255, 255, 255))
    if "glasses" in c.extras:
        for ex in exs:
            E(ex - 9, -8, ex + 9, 14, outline=rgba((90, 70, 110)), width=max(1, int(1.6 * u)))
        L([(-3.5, 2), (3.5, 2)], 1.4, rgba((90, 70, 110)))


_HEART = []
for _k in range(40):
    _t = 2 * math.pi * _k / 40
    _HEART.append((16 * math.sin(_t) ** 3, 13 * math.cos(_t) - 5 * math.cos(2 * _t) - 2 * math.cos(3 * _t) - math.cos(4 * _t)))


# ---------------------------------------------------------------------------- characters presets
def girl(**kw) -> Char:
    base = dict(hair=(255, 150, 190), hair_style="long", eye=(130, 90, 230), outfit="sailor", c1=(70, 80, 160), c2=(240, 70, 110), girl=True)
    base.update(kw); return Char(**base)


def boy(**kw) -> Char:
    base = dict(hair=(52, 60, 120), hair_style="short", eye=(70, 150, 230), outfit="blazer", c1=(60, 70, 140), c2=(240, 70, 100),
                c3=(55, 55, 85), skirt=False, girl=False)
    base.update(kw); return Char(**base)


# ---------------------------------------------------------------------------- scene themes
@dataclass(frozen=True)
class Theme:
    stops: Tuple[Color, Color, Color]
    ground: Color
    accent: Color
    title: str = ""
    subtitle: str = ""
    moon: bool = False
    seed: int = 1


THEMES: Dict[str, Theme] = {
    "welcome":  Theme(((255, 196, 224), (214, 178, 255), (150, 136, 235)), (255, 170, 206), (255, 120, 170), "FLAMES", "LOVE CALCULATOR", True, 11),
    "play":     Theme(((255, 205, 226), (230, 190, 255), (178, 160, 250)), (255, 183, 214), (200, 110, 220), "Let's Play!", "", False, 12),
    "first":    Theme(((255, 214, 230), (255, 190, 220), (222, 170, 255)), (255, 188, 214), (255, 110, 160), "1st Name", "", False, 13),
    "second":   Theme(((214, 226, 255), (226, 196, 255), (255, 186, 222)), (206, 190, 255), (150, 120, 240), "2nd Name", "", False, 14),
    "calc":     Theme(((255, 190, 214), (255, 150, 190), (214, 120, 225)), (255, 150, 190), (236, 50, 95), "Reading Hearts...", "", True, 15),
    "loading":  Theme(((255, 178, 206), (255, 130, 180), (190, 110, 235)), (255, 130, 180), (236, 50, 95), "Matching Hearts...", "", True, 16),
    "friends":  Theme(((190, 232, 255), (200, 240, 232), (255, 240, 190)), (170, 226, 190), (70, 170, 230), "FRIENDS", "", False, 21),
    "lovers":   Theme(((255, 178, 206), (255, 150, 190), (214, 150, 245)), (255, 140, 180), (230, 40, 90), "LOVERS", "", True, 22),
    "affection": Theme(((255, 220, 204), (255, 196, 214), (240, 190, 250)), (255, 190, 200), (255, 110, 150), "AFFECTION", "", False, 23),
    "marriage": Theme(((255, 244, 214), (255, 214, 232), (230, 205, 255)), (255, 226, 236), (225, 175, 60), "MARRIAGE", "", False, 24),
    "enemies":  Theme(((190, 150, 235), (140, 110, 205), (86, 70, 150)), (110, 84, 170), (255, 210, 60), "ENEMIES", "", False, 25),
    "siblings": Theme(((214, 244, 200), (255, 246, 190), (255, 214, 214)), (170, 226, 160), (110, 190, 90), "SIBLINGS", "", False, 26),
    "about":    Theme(((255, 204, 228), (222, 188, 255), (160, 150, 240)), (255, 176, 214), (240, 100, 170), "About", "", True, 31),
    "help":     Theme(((220, 214, 255), (255, 210, 232), (255, 232, 200)), (240, 200, 240), (160, 110, 230), "How to Play", "", False, 32),
    "daily":    Theme(((255, 232, 190), (255, 200, 220), (220, 190, 255)), (255, 206, 200), (255, 140, 60), "Daily Challenge", "", False, 33),
    "stats":    Theme(((200, 226, 255), (222, 200, 255), (255, 200, 230)), (210, 196, 250), (110, 120, 240), "My Stats", "", False, 34),
}


def _gradient(W, H, stops: Tuple[Color, Color, Color]) -> Image.Image:
    col = Image.new("RGB", (1, H))
    px = col.load()
    for y in range(H):
        f = y / (H - 1)
        c = mix(stops[0], stops[1], f * 2) if f < 0.5 else mix(stops[1], stops[2], (f - 0.5) * 2)
        px[0, y] = c
    return col.resize((W, H)).convert("RGBA")


def background(th: Theme, W: int, H: int, card: bool) -> Image.Image:
    img = _gradient(W, H, th.stops)
    d = ImageDraw.Draw(img, "RGBA")
    rng = random.Random(th.seed)
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow, "RGBA")
    for _ in range(9):  # soft bokeh
        r = rng.uniform(0.04, 0.10) * W
        x, y = rng.uniform(0, W), rng.uniform(0, H * 0.75)
        gd.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, rng.randint(40, 80)))
    if th.moon:
        mx, my, r = W * 0.84, H * 0.20, W * 0.06
        gd.ellipse([mx - r * 2.2, my - r * 2.2, mx + r * 2.2, my + r * 2.2], fill=(255, 250, 220, 120))
    glow = glow.filter(ImageFilter.GaussianBlur(W * 0.012))
    img.alpha_composite(glow)
    d = ImageDraw.Draw(img, "RGBA")
    if th.moon:
        d.ellipse([mx - r, my - r, mx + r, my + r], fill=(255, 248, 214, 255))
        d.ellipse([mx - r * .35, my - r * .5, mx + r * .1, my - r * .05], fill=(250, 232, 190, 255))
    for _ in range(18):  # sparkles
        x, y = rng.uniform(0, W), rng.uniform(0, H * 0.85)
        star(d, x, y, rng.uniform(.008, .022) * W, (255, 255, 255, rng.randint(150, 235)))
    for _ in range(14):  # sakura
        blossom(d, rng.uniform(0, W), rng.uniform(0, H * 0.9), rng.uniform(.014, .03) * W)
    # ground hill + flowers
    gy = H * (0.80 if not card else 0.62)
    d.ellipse([-W * .25, gy, W * 1.25, H * 1.35], fill=th.ground + (255,))
    d.ellipse([-W * .1, gy + H * .035, W * 1.1, H * 1.4], fill=mix(th.ground, (255, 255, 255), .25) + (255,))
    for _ in range(16):
        blossom(d, rng.uniform(0, W), rng.uniform(gy + H * .04, gy + (H - gy) * .8), rng.uniform(.012, .022) * W,
                petal=rng.choice([(255, 255, 255), (255, 200, 225), (255, 236, 160)]))
    return img


def banner(img: Image.Image, th: Theme, W: int) -> None:
    if not th.title:
        return
    d = ImageDraw.Draw(img, "RGBA")
    size = int(W * (0.115 if len(th.title) < 12 else 0.082))
    f = font("Pacifico-Regular.ttf", size)
    y = int(W * 0.115)
    d.text((W / 2 + 3, y + 4), th.title, font=f, fill=(120, 60, 150, 90), anchor="mm")
    d.text((W / 2, y), th.title, font=f, fill=(255, 255, 255, 255), anchor="mm", stroke_width=max(2, int(W * 0.008)), stroke_fill=mix(th.accent, (90, 40, 120), 0.45) + (255,))
    if th.subtitle:
        f2 = font("Poppins-Bold.ttf", int(W * 0.04))
        d.text((W / 2, y + W * 0.085), "  ".join(th.subtitle), font=f2, fill=(255, 255, 255, 255), anchor="mm", stroke_width=2, stroke_fill=mix(th.accent, (90, 40, 120), 0.45) + (255,))


# ---------------------------------------------------------------------------- casts & props
def _cast(key: str):
    """-> (list of (Char, x_offset_units), props_back, props_front) for each scene."""
    pink, navy = girl(), boy()
    if key in ("welcome", "play", "lovers"):
        gap = 54 if key == "lovers" else 60
        g = girl(expr="closed" if key == "lovers" else "smile", extras=("blush", "bow"), hands=(None, (30, 58)),
                 hair=(176, 120, 255) if key == "lovers" else (255, 150, 190))
        b = boy(expr="closed" if key == "lovers" else "smile", extras=("blush",), hands=((-30, 58), None))
        return [(g, -gap / 2), (b, gap / 2)], [], []
    if key == "first":
        return [(girl(expr="shy", hair=(255, 170, 200), extras=("blush", "bow"), hands=(None, (24, 40))), 0)], ["qmark"], []
    if key == "second":
        return [(boy(expr="shy", extras=("blush",), hands=(None, (24, 44))), 0)], ["qmark"], []
    if key == "calc":
        g = girl(expr="open", extras=("bow",), hands=(None, (36, 38)))
        b = boy(expr="open", hands=((-34, 42), None))
        return [(g, -36), (b, 36)], [], ["loveletter"]
    if key == "loading":
        return [(girl(expr="closed", hair=(200, 160, 255), extras=("bow", "blush")), -30), (boy(expr="closed", extras=("blush",)), 30)], [], ["ring"]
    if key == "friends":
        g = girl(expr="open", hair=(255, 205, 120), hair_style="twin", outfit="hoodie", c1=(255, 150, 190), c3=(80, 100, 160), skirt=False, hands=((-34, 6), None))
        b = boy(expr="open", hair=(150, 95, 70), outfit="hoodie", c1=(90, 180, 240), hands=(None, (34, 6)))
        return [(g, -44), (b, 44)], ["stars"], ["bff"]
    if key == "affection":
        g = girl(expr="heart", hair=(255, 190, 150), hair_style="bob", outfit="dress", c1=(255, 170, 200), c2=(255, 110, 160), extras=("blush", "bow"), hands=((-6, 60), (6, 60)))
        b = boy(expr="shy", hair=(80, 70, 130), extras=("blush", "sweat"), hands=((-6, 62), (6, 62)))
        return [(g, -48), (b, 48)], ["hearts_ring"], []
    if key == "marriage":
        br = girl(expr="smile", hair=(255, 225, 150), hair_style="long", outfit="wedding", extras=("veil", "blush"), hands=(None, (30, 62)))
        gr = boy(expr="smile", hair=(60, 50, 100), outfit="suit", c2=(235, 80, 120), hands=((-30, 62), None), extras=("blush",))
        return [(br, -46), (gr, 46)], ["arch"], ["petals"]
    if key == "enemies":
        g = girl(expr="angry", hair=(200, 120, 255), hair_style="twin", outfit="blazer", c1=(110, 60, 150), c2=(255, 90, 140), hands=((12, 52), (-12, 52)))
        b = boy(expr="angry", hair=(220, 100, 80), hair_style="spiky", outfit="blazer", c1=(40, 60, 110), hands=((12, 52), (-12, 52)))
        return [(g, -64), (b, 64)], ["bolt"], ["anger"]
    if key == "siblings":
        g = girl(expr="open", hair=(170, 110, 75), hair_style="twin", outfit="dress", c1=(255, 190, 120), c2=(255, 120, 160), extras=("bow",), hands=(None, (36, 78)))
        b = boy(expr="open", hair=(95, 70, 55), outfit="hoodie", c1=(120, 200, 120), extras=("cap",), c3=(70, 90, 140), hands=((-36, 78), None))
        c = [(g, -40), (b, 40)]
        return c, [], ["siblings_hands"]
    if key in ("about", "help"):
        return [(girl(expr="smile", extras=("bow", "blush"), hands=(None, (34, 40))), -40), (boy(expr="smile", hands=((-34, 40), None)), 40)], [], ["flames_letters"]
    if key == "daily":
        return [(girl(expr="wink", hair=(255, 160, 200), extras=("bow",), hands=(None, (36, 30))), -38), (boy(expr="smile", hands=((-30, 54), None)), 38)], [], ["sun"]
    if key == "stats":
        return [(girl(expr="open", extras=("bow",), hands=(None, (34, 40))), -40), (boy(expr="smile", extras=("glasses",), hands=((-34, 40), None)), 40)], [], ["bars"]
    return [(pink, -30), (navy, 30)], [], []


def _props(img: Image.Image, names: List[str], W: int, H: int, u: float, cx: float, cy: float, th: Theme) -> None:
    d = ImageDraw.Draw(img, "RGBA")
    from .fx import heart_points
    for n in names:
        if n == "bigheart":
            d.polygon(heart_points(cx, cy - 66 * u, 40 * u), fill=(255, 100, 150, 245)); d.polygon(heart_points(cx, cy - 66 * u, 30 * u), fill=(255, 150, 190, 255))
            d.ellipse([cx - 20 * u, cy - 80 * u, cx - 8 * u, cy - 70 * u], fill=(255, 255, 255, 170))
        elif n == "qmark":
            f = font("Pacifico-Regular.ttf", int(70 * u)); d.text((cx + 60 * u, cy - 26 * u), "?", font=f, fill=(255, 255, 255, 255), anchor="mm", stroke_width=int(3 * u), stroke_fill=mix(th.accent, (90, 40, 120), .4) + (255,))
        elif n == "stars":
            for sx, sy in [(-90, -30), (92, -40), (-70, -60), (70, -70)]:
                star(d, cx + sx * u, cy + sy * u, 9 * u, (255, 245, 150, 255))
        elif n == "hearts_ring":
            for k in range(9):
                a = math.pi * (0.1 + 0.8 * k / 8); d.polygon(heart_points(cx - math.cos(a) * 104 * u, cy - 38 * u - math.sin(a) * 70 * u, 11 * u), fill=(255, 130, 170, 200))
        elif n == "arch":
            for s in (-1, 1):
                d.rounded_rectangle([cx + s * 112 * u - 6 * u, cy - 70 * u, cx + s * 112 * u + 6 * u, cy + 108 * u], int(5 * u), fill=(255, 255, 255, 235))
            d.arc([cx - 118 * u, cy - 112 * u, cx + 118 * u, cy + 6 * u], 180, 360, fill=(255, 255, 255, 240), width=int(12 * u))
            for k in range(14):
                a = math.pi * (1 + k / 13); blossom(d, cx + math.cos(a) * 118 * u, cy - 53 * u + math.sin(a) * 59 * u, 9 * u, petal=(255, 190, 215) if k % 2 else (255, 255, 255))
            for s in (-1, 1):
                for k in range(5):
                    blossom(d, cx + s * 112 * u, cy - 40 * u + k * 26 * u, 8 * u, petal=(255, 190, 215) if k % 2 else (255, 255, 255))
        elif n == "bolt":
            d.polygon([(cx - 8 * u, cy - 70 * u), (cx + 14 * u, cy - 70 * u), (cx + 2 * u, cy - 28 * u), (cx + 20 * u, cy - 28 * u), (cx - 14 * u, cy + 30 * u), (cx - 4 * u, cy - 14 * u), (cx - 20 * u, cy - 14 * u)], fill=(255, 224, 70, 255), outline=(255, 255, 255, 255))


def _front_props(img, names, W, H, u, cx, cy, th):
    d = ImageDraw.Draw(img, "RGBA")
    from .fx import heart_points
    for n in names:
        if n == "loveletter":     # a love letter held between the two of them, sealed with a heart
            lx, ly, lw, lh = cx, cy + 62 * u, 40 * u, 27 * u
            d.rounded_rectangle([lx - lw, ly - lh, lx + lw, ly + lh], int(5 * u), fill=(255, 250, 252, 255), outline=(240, 120, 165, 255), width=int(3 * u))
            d.line([(lx - lw, ly - lh), (lx, ly + 2 * u), (lx + lw, ly - lh)], fill=(240, 120, 165, 255), width=int(3 * u))
            d.polygon(heart_points(lx, ly + 2 * u, 24 * u), fill=(236, 50, 95, 255))
            d.ellipse([lx - 9 * u, ly - 8 * u, lx - 3 * u, ly - 3 * u], fill=(255, 255, 255, 170))
        elif n == "magnifier":
            mx, my = cx + 4 * u, cy + 46 * u
            d.line([(mx + 20 * u, my + 20 * u), (mx + 50 * u, my + 52 * u)], fill=(150, 90, 70, 255), width=int(8 * u))
            d.ellipse([mx - 30 * u, my - 30 * u, mx + 30 * u, my + 30 * u], fill=(255, 255, 255, 70), outline=(250, 190, 90, 255), width=int(6 * u))
            d.polygon(heart_points(mx, my, 20 * u), fill=(255, 100, 150, 220))
        elif n == "bff":
            f = font("Pacifico-Regular.ttf", int(26 * u)); d.text((cx + 96 * u, cy - 60 * u), "BFF", font=f, fill=(255, 255, 255, 255), anchor="mm", stroke_width=int(2 * u), stroke_fill=(80, 150, 220, 255))
        elif n == "anger":
            for sx, sy in [(-34, -62), (34, -62)]:
                x, y = cx + sx * u, cy + sy * u
                for a in (0, 1):
                    d.arc([x - 8 * u, y - 8 * u, x + 8 * u, y + 8 * u], 200 + a * 180, 340 + a * 180, fill=(255, 80, 90, 255), width=int(3 * u))
        elif n == "petals":
            rng = random.Random(7)
            for _ in range(14):
                blossom(d, rng.uniform(0, W), rng.uniform(0, H * .9), rng.uniform(.012, .022) * W, petal=(255, 205, 225))
        elif n == "ring":
            pass  # the orbiting multi-colour hearts are animated by the GIF builder
        elif n == "siblings_hands":
            pass
        elif n == "flames_letters":
            cols = [(255, 120, 150), (255, 170, 90), (255, 215, 90), (110, 205, 130), (110, 160, 245), (180, 120, 235)]
            for k, ch in enumerate("FLAMES"):
                x = cx + (k - 2.5) * 40 * u; y = cy + 96 * u
                d.ellipse([x - 17 * u, y - 17 * u, x + 17 * u, y + 17 * u], fill=cols[k] + (255,), outline=(255, 255, 255, 255), width=int(3 * u))
                d.text((x, y), ch, font=font("Poppins-Bold.ttf", int(22 * u)), fill=(255, 255, 255, 255), anchor="mm")
        elif n == "sun":
            sx, sy = cx + 110 * u, cy - 70 * u
            for k in range(12):
                a = 2 * math.pi * k / 12; d.line([(sx + math.cos(a) * 26 * u, sy + math.sin(a) * 26 * u), (sx + math.cos(a) * 40 * u, sy + math.sin(a) * 40 * u)], fill=(255, 190, 60, 255), width=int(4 * u))
            d.ellipse([sx - 22 * u, sy - 22 * u, sx + 22 * u, sy + 22 * u], fill=(255, 214, 80, 255))
        elif n == "bars":
            for k, hgt in enumerate((30, 52, 40, 70)):
                x = cx - 50 * u + k * 28 * u; d.rounded_rectangle([x - 9 * u, cy + 110 * u - hgt * u, x + 9 * u, cy + 110 * u], int(4 * u), fill=[(255, 150, 190), (190, 150, 255), (150, 200, 255), (255, 210, 120)][k] + (255,))


def _paint_fg(img: Image.Image, key: str, W: int, H: int, card: bool, title: bool) -> None:
    """Everything that stands in FRONT of the floating hearts: props, characters, banner."""
    th = THEMES[key]
    w, h = img.size
    u = (W / 320) * SS * (0.92 if card else 1.2)
    cx, cy = w / 2, h * (0.33 if card else 0.465)
    cast, back, front = _cast(key)
    _props(img, back, w, h, u, cx, cy, th)
    if key == "siblings":
        d = ImageDraw.Draw(img, "RGBA"); d.ellipse([cx - 6 * u, cy + 68 * u, cx + 6 * u, cy + 82 * u], fill=SKIN + (255,))
    for ch, dx in cast:
        draw_char(img, cx + dx * u, cy, u, ch)
    _front_props(img, front, w, h, u, cx, cy, th)
    if title and not card:
        banner(img, th, w)


def render_layers(key: str, W: int = 480, H: int = 480, card: bool = False, title: bool = True) -> Tuple[Image.Image, Image.Image]:
    """Return (background, foreground) as RGBA. Hearts are animated BETWEEN the two layers, so they
    float behind the characters instead of covering their faces.

    The foreground's transparency is recovered by rendering it on black and on white (matting),
    which keeps every semi-transparent detail (veil, blush, glows) exact."""
    import numpy as np
    th = THEMES[key]
    bg = background(th, W * SS, H * SS, card).resize((W, H), Image.LANCZOS)
    layers = []
    for base in ((0, 0, 0), (255, 255, 255)):
        canvas = Image.new("RGBA", (W * SS, H * SS), base + (255,))
        _paint_fg(canvas, key, W, H, card, title)
        layers.append(np.asarray(canvas.resize((W, H), Image.LANCZOS).convert("RGB"), dtype=np.float32))
    b0, b1 = layers
    alpha = np.clip(1.0 - (b1 - b0).mean(axis=2) / 255.0, 0.0, 1.0)
    safe = np.maximum(alpha, 1e-4)[..., None]
    rgb = np.clip(b0 / safe, 0, 255)
    rgb[alpha < 1e-3] = 0
    fg = Image.fromarray(np.dstack([rgb, alpha * 255]).astype("uint8"), "RGBA")
    return bg, fg


def render_scene(key: str, W: int = 480, H: int = 480, card: bool = False, title: bool = True) -> Image.Image:
    bg, fg = render_layers(key, W, H, card, title)
    out = bg.copy()
    out.alpha_composite(fg)
    return out
