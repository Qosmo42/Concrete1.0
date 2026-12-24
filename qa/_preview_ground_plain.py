"""土地层预览：05_光晕 当土地整块铺在植物下面，不调淡、不叠加"""
from PIL import Image, ImageFilter, ImageChops
import numpy as np
import os

BASE_DIR = r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材\_专注模式\Theme\拆件"
QA = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"

assets = {
    "t5": Image.open(os.path.join(BASE_DIR, r"theme_5\05_光晕_632x224.webp")).convert("RGBA"),
    "t6": Image.open(os.path.join(BASE_DIR, r"theme_6\05_光晕_520x232.webp")).convert("RGBA"),
    "t4": Image.open(os.path.join(BASE_DIR, r"theme_4\05_光晕_520x232.webp")).convert("RGBA"),
}


def tight(im, thr=12):
    a = im.split()[-1].point(lambda v: 255 if v > thr else 0)
    return a.getbbox()


for k in list(assets):
    assets[k] = assets[k].crop(tight(assets[k]))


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


def silhouette(base, kind, lum_thr):
    a = np.array(base.convert("RGB")).astype(int)
    lum = a.mean(axis=2)
    r, g = a[:, :, 0], a[:, :, 1]
    sel = (lum < lum_thr) & (r >= g - 8)
    m = Image.fromarray((sel * 255).astype(np.uint8), "L")
    return m.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(0.4))


def build(base_path, out_path, kind, key, width, drop=0, alpha=1.0, lum_thr=120):
    base = Image.open(base_path).convert("RGBA")
    x0, y0, x1, y1 = plant_bbox(base, kind)
    cx, by = (x0 + x1) // 2, y1
    g = assets[key]
    w = width
    h = round(w * g.height / g.width)
    im = g.resize((w, h), Image.LANCZOS)
    if alpha < 1:
        im.putalpha(im.split()[-1].point(lambda v: int(v * alpha)))

    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    pos = (cx - w // 2, round(by - h * 0.5) + drop)
    layer.alpha_composite(im, pos)

    m = silhouette(base, kind, lum_thr)
    inv = m.point(lambda v: 255 - v)
    layer.putalpha(ImageChops.multiply(layer.split()[-1], inv))

    out = base.copy()
    out.alpha_composite(layer)
    out.convert("RGB").save(out_path, quality=95)
    print("saved", out_path, key, "size", w, h, "pos", pos)


A = os.path.join(QA, "bg114-a.png")
B = os.path.join(QA, "bg114-b.png")

build(A, os.path.join(QA, "land-a14.png"), "tree", "t5", 520)
build(A, os.path.join(QA, "land-a15.png"), "tree", "t6", 520)
build(B, os.path.join(QA, "land-b12.png"), "seed", "t5", 340, lum_thr=150)

