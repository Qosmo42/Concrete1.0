"""光晕当脚下小土地：先贴光晕，再把立绘盖回去，树干保持清晰"""
from PIL import Image
import numpy as np
import os

BASE_DIR = r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材\_专注模式\Theme\拆件"
QA = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"
APP = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app"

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


def build(base_path, out_path, asset_path, kind, w5, a5=1.0, w6=0, a6=0.45, drop6=18, drop5=14):
    base = Image.open(base_path).convert("RGBA")
    x0, y0, x1, y1 = plant_bbox(base, kind)
    cx, by = (x0 + x1) // 2, y1
    layer = base.copy()
    box = None

    if w6:
        h = round(w6 * g6.height / g6.width)
        im = g6.resize((w6, h), Image.LANCZOS)
        if a6 < 1:
            im.putalpha(im.split()[-1].point(lambda v: int(v * a6)))
        layer.alpha_composite(im, (cx - w6 // 2, round(by - h * 0.5 + drop6)))
        box = (cx - w6 // 2 - 20, round(by - h * 0.5 + drop6) - 20, cx + w6 // 2 + 20, round(by - h * 0.5 + drop6) + h + 20)

    if w5:
        h = round(w5 * g5.height / g5.width)
        im = g5.resize((w5, h), Image.LANCZOS)
        if a5 < 1:
            im.putalpha(im.split()[-1].point(lambda v: int(v * a5)))
        pos = (cx - w5 // 2, round(by - h * 0.55 + drop5))
        layer.alpha_composite(im, pos)
        b5 = (pos[0] - 20, pos[1] - 20, pos[0] + w5 + 20, pos[1] + h + 20)
        box = b5 if box is None else (min(box[0], b5[0]), min(box[1], b5[1]), max(box[2], b5[2]), max(box[3], b5[3]))

    # 立绘盖回：素材 alpha 包围盒对齐到画面立绘包围盒，只在土地范围附近贴
    art = Image.open(os.path.join(APP, asset_path)).convert("RGBA")
    art_c = art.crop(art.getbbox())
    s = (x1 - x0 + 1) / art_c.width
    art_s = art_c.resize((max(1, round(art_c.width * s)), max(1, round(art_c.height * s))), Image.LANCZOS)
    patch = layer.crop(box)
    tmp = Image.new("RGBA", patch.size, (0, 0, 0, 0))
    tmp.alpha_composite(art_s, (x0 - box[0], (by - art_s.height) - box[1]))
    patch.alpha_composite(tmp)
    layer.paste(patch, box[:2])

    layer.convert("RGB").save(out_path, quality=95)
    print("saved", out_path, (x0, y0, x1, y1), "w5", w5, "w6", w6)


A = os.path.join(QA, "bg114-a.png")
B = os.path.join(QA, "bg114-b.png")
TREE = r"assets\plants\spring\樱花\stage02.webp"
SEED = r"assets\plants\winter\猫尾柳\stage01.webp"

build(A, os.path.join(QA, "land-a9.png"), TREE, "tree", 430, w6=520, a6=0.45)
build(A, os.path.join(QA, "land-a10.png"), TREE, "tree", 340, w6=0)
build(B, os.path.join(QA, "land-b8.png"), SEED, "seed", 300, w6=360, a6=0.4)
