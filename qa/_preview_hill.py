"""土地效果候选 B：Theme 的「地面」小丘垫在树后，轮廓按植物挖掉"""
from PIL import Image, ImageFilter
import numpy as np
import os

BASE_DIR = r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材\_专注模式\Theme\拆件"
QA = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"

hill = Image.open(os.path.join(BASE_DIR, r"theme_6\01_地面_3072x748.webp")).convert("RGBA")
g6 = Image.open(os.path.join(BASE_DIR, r"theme_6\05_光晕_520x232.webp")).convert("RGBA")


def tight(im, thr=12):
    a = im.split()[-1].point(lambda v: 255 if v > thr else 0)
    return a.getbbox()


hill_c, g6c = hill.crop(tight(hill)), g6.crop(tight(g6, 8))


def plant_bbox(base, kind):
    a = np.array(base.convert("RGB")).astype(int)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    if kind == "tree":
        sel = (r - g > 25) & (r - b > 25) & (r < 180) & (g < 140)
    else:
        sel = (r - g > 20) & (r - b > 45) & (r < 200) & (g > 50) & (g < 150)
    ys, xs = np.nonzero(sel)
    keep = (xs > 400) & (xs < 1300) & (ys > 150) & (ys < 820)
    ys, xs = ys[keep], xs[keep]
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def plant_mask(base, kind, lum_thr):
    a = np.array(base.convert("RGB")).astype(int)
    lum = a.mean(axis=2)
    r, g = a[:, :, 0], a[:, :, 1]
    sel = (lum < lum_thr) & (r >= g - 6)
    m = Image.fromarray((sel * 255).astype(np.uint8), "L")
    return m.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(1.2))


def tint(im, color, t):
    r, g, b, a = im.split()
    out = [ch.point(lambda v, tg=c: int(v * (1 - t) + tg * t)) for ch, c in ((r, color[0]), (g, color[1]), (b, color[2]))]
    return Image.merge("RGBA", (out[0], out[1], out[2], a))


def sample(base, cx, y):
    px = base.convert("RGB").load()
    v = [px[cx - 220 + i, y] for i in range(0, 80, 4)]
    n = len(v)
    return tuple(sum(x[i] for x in v) // n for i in range(3))


def build(base_path, out_path, kind, lum_thr, w, alpha_hill=0.95, tint_t=0.4, glow_w=0, glow_a=0.4, drop=8):
    base = Image.open(base_path).convert("RGBA")
    x0, y0, x1, y1 = plant_bbox(base, kind)
    cx, by = (x0 + x1) // 2, y1

    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    if glow_w:
        h = round(glow_w * g6c.height / g6c.width)
        gl = g6c.resize((glow_w, h), Image.LANCZOS)
        gl.putalpha(gl.split()[-1].point(lambda v: int(v * glow_a)))
        layer.alpha_composite(gl, (cx - glow_w // 2, round(by - h * 0.5 + 20)))

    hh = round(w * hill_c.height / hill_c.width)
    hm = hill_c.resize((w, hh), Image.LANCZOS)
    hm = tint(hm, sample(base, cx, by + 6), tint_t)
    if alpha_hill < 1:
        hm.putalpha(hm.split()[-1].point(lambda v: int(v * alpha_hill)))
    layer.alpha_composite(hm, (cx - w // 2, by - round(hh * 0.10) + drop))

    m = plant_mask(base, kind, lum_thr)
    inv = m.point(lambda v: 255 - v)
    layer.putalpha(Image.composite(Image.new("L", layer.size, 0), layer.split()[-1], inv))

    out = base.copy()
    out.alpha_composite(layer)
    out.convert("RGB").save(out_path, quality=95)
    print("saved", out_path, (x0, y0, x1, y1))


A = os.path.join(QA, "bg114-a.png")
B = os.path.join(QA, "bg114-b.png")
build(A, os.path.join(QA, "land-a13.png"), "tree", 120, 430, glow_w=470, glow_a=0.35)
build(B, os.path.join(QA, "land-b11.png"), "seed", 150, 300, glow_w=320, glow_a=0.3)
