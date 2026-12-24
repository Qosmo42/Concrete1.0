"""用 Theme 的「05_光晕」当植物脚下的小土地/草皮，出几张预览"""
from PIL import Image
import numpy as np
import os

BASE_DIR = r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材\_专注模式\Theme\拆件"
QA = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"

ground5 = Image.open(os.path.join(BASE_DIR, r"theme_5\05_光晕_632x224.webp")).convert("RGBA")
glow6 = Image.open(os.path.join(BASE_DIR, r"theme_6\05_光晕_520x232.webp")).convert("RGBA")


def tight(im, thr=10):
    a = im.split()[-1].point(lambda v: 255 if v > thr else 0)
    return a.getbbox()


g5 = ground5.crop(tight(ground5))
g6 = glow6.crop(tight(glow6))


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


def build(base_path, out_path, kind, w5=0, a5=1.0, w6=0, a6=1.0, dy5=0, dy6=0):
    base = Image.open(base_path).convert("RGBA")
    x0, y0, x1, y1 = plant_bbox(base, kind)
    cx, by = (x0 + x1) // 2, y1
    layer = base.copy()
    if w6:
        h = round(w6 * g6.height / g6.width)
        im = g6.resize((w6, h), Image.LANCZOS)
        if a6 < 1:
            im.putalpha(im.split()[-1].point(lambda v: int(v * a6)))
        layer.alpha_composite(im, (cx - w6 // 2, round(by - h * 0.55 + dy6)))
    if w5:
        h = round(w5 * g5.height / g5.width)
        im = g5.resize((w5, h), Image.LANCZOS)
        if a5 < 1:
            im.putalpha(im.split()[-1].point(lambda v: int(v * a5)))
        layer.alpha_composite(im, (cx - w5 // 2, round(by - h * 0.58 + dy5)))
    layer.convert("RGB").save(out_path, quality=95)
    print("saved", out_path, (x0, y0, x1, y1))


A = os.path.join(QA, "bg114-a.png")
B = os.path.join(QA, "bg114-b.png")

build(A, os.path.join(QA, "land-a6.png"), "tree", w5=460, w6=0)
build(A, os.path.join(QA, "land-a7.png"), "tree", w5=460, w6=520, a6=0.5, dy6=6)
build(A, os.path.join(QA, "land-a8.png"), "tree", w5=0, w6=520, a6=0.6)
build(B, os.path.join(QA, "land-b6.png"), "seed", w5=330, w6=0)
build(B, os.path.join(QA, "land-b7.png"), "seed", w5=330, w6=380, a6=0.5, dy6=4)
