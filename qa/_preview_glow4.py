"""光晕当脚下土地 v4：光晕单独成层，再按植物轮廓挖掉，避免糊到树干"""
from PIL import Image, ImageFilter
import numpy as np
import os

BASE_DIR = r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材\_专注模式\Theme\拆件"
QA = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"

g5 = Image.open(os.path.join(BASE_DIR, r"theme_5\05_光晕_632x224.webp")).convert("RGBA")
g6 = Image.open(os.path.join(BASE_DIR, r"theme_6\05_光晕_520x232.webp")).convert("RGBA")


def tight(im, thr=10):
    a = im.split()[-1].point(lambda v: 255 if v > thr else 0)
    return a.getbbox()


g5, g6 = g5.crop(tight(g5)), g6.crop(tight(g6))


def plant_bbox(base, kind):
    a = np.array(base.convert("RGB")).astype(int)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    if kind == "tree":
        mask = (r - g > 25) & (r - b > 25) & (r < 180) & (g < 140)
    else:
        mask = (r - g > 20) & (r - b > 45) & (r < 200) & (g > 50) & (g < 150)
    ys, xs = np.nonzero(mask)
    keep = (xs > 400) & (xs < 1300) & (ys > 150) & (ys < 820)
    ys, xs = ys[keep], xs[keep]
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def plant_mask(base, kind, lum_thr, grow=5, blur=1.4):
    a = np.array(base.convert("RGB")).astype(int)
    lum = a.mean(axis=2)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    if kind == "tree":
        sel = (lum < lum_thr) & (r >= g - 6)
    else:
        sel = (lum < lum_thr) & (r > g - 10)
    m = Image.fromarray((sel * 255).astype(np.uint8), "L")
    m = m.filter(ImageFilter.MaxFilter(2 * grow + 1)).filter(ImageFilter.GaussianBlur(blur))
    return m


def build(base_path, out_path, kind, lum_thr, w5, w6=0, a6=0.45, drop5=16, drop6=22):
    base = Image.open(base_path).convert("RGBA")
    x0, y0, x1, y1 = plant_bbox(base, kind)
    cx, by = (x0 + x1) // 2, y1

    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    if w6:
        h = round(w6 * g6.height / g6.width)
        im = g6.resize((w6, h), Image.LANCZOS)
        im.putalpha(im.split()[-1].point(lambda v: int(v * a6)))
        layer.alpha_composite(im, (cx - w6 // 2, round(by - h * 0.5 + drop6)))
    h5 = round(w5 * g5.height / g5.width)
    im5 = g5.resize((w5, h5), Image.LANCZOS)
    layer.alpha_composite(im5, (cx - w5 // 2, round(by - h5 * 0.55 + drop5)))

    # 把植物轮廓从光晕层里挖掉
    m = plant_mask(base, kind, lum_thr, grow=6 if kind == "seed" else 4, blur=1.2)
    inv = m.point(lambda v: 255 - v)
    layer.putalpha(Image.composite(Image.new("L", layer.size, 0), layer.split()[-1], inv))

    out = base.copy()
    out.alpha_composite(layer)
    out.convert("RGB").save(out_path, quality=95)
    print("saved", out_path, (x0, y0, x1, y1))


A = os.path.join(QA, "bg114-a.png")
B = os.path.join(QA, "bg114-b.png")

build(A, os.path.join(QA, "land-a12.png"), "tree", 120, 450, w6=520, a6=0.45)
build(B, os.path.join(QA, "land-b10.png"), "seed", 150, 310, w6=360, a6=0.4)
