"""土地效果预览 v3：地面垫在植物底部，再把立绘盖回去，保证树干不被吃掉"""
from PIL import Image
import numpy as np
import os

BASE_DIR = r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材\_专注模式\Theme\拆件"
QA = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"
APP = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app"

ground = Image.open(os.path.join(BASE_DIR, r"theme_6\01_地面_3072x748.webp")).convert("RGBA")
glow = Image.open(os.path.join(BASE_DIR, r"theme_6\05_光晕_520x232.webp")).convert("RGBA")


def tight(im, thr=16):
    a = im.split()[-1].point(lambda v: 255 if v > thr else 0)
    return a.getbbox()


ground_c = ground.crop(tight(ground))
glow_c = glow.crop(tight(glow, 8))


def tint(im, color, t):
    r, g, b, a = im.split()
    out = [ch.point(lambda v, tg=c: int(v * (1 - t) + tg * t)) for ch, c in ((r, color[0]), (g, color[1]), (b, color[2]))]
    return Image.merge("RGBA", (out[0], out[1], out[2], a))


def sample_bg(base, x0, x1, y):
    px = base.convert("RGB").load()
    vals = [px[x, y] for x in range(x0, x1, 5)]
    n = len(vals)
    return tuple(sum(v[i] for v in vals) // n for i in range(3))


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
    return xs.min(), ys.min(), xs.max(), ys.max()


def build(base_path, out_path, asset_path, kind, width=380, sink=0,
          alpha=0.92, tint_t=0.45, glow_scale=0.0, glow_alpha=0.45):
    base = Image.open(base_path).convert("RGBA")
    x0, y0, x1, y1 = plant_bbox(base, kind)
    cx = (x0 + x1) // 2
    base_y = y1

    gw = width
    gh = round(gw * ground_c.height / ground_c.width)
    g = ground_c.resize((gw, gh), Image.LANCZOS)
    bg = sample_bg(base, cx - 190, cx - 120, base_y + 4)
    g = tint(g, bg, tint_t)
    if alpha < 1.0:
        g.putalpha(g.split()[-1].point(lambda v: int(v * alpha)))

    layer = base.copy()
    if glow_scale:
        lw = round(gw * glow_scale)
        lh = round(lw * glow_c.height / glow_c.width)
        gl = glow_c.resize((lw, lh), Image.LANCZOS)
        gl.putalpha(gl.split()[-1].point(lambda v: int(v * glow_alpha)))
        layer.alpha_composite(gl, (cx - lw // 2, base_y - lh // 2))

    gx, gy = cx - gw // 2, base_y - round(gh * 0.04) + sink
    layer.alpha_composite(g, (gx, gy))

    # 把立绘盖回最上层：按素材 alpha 包围盒对齐到画面里的立绘包围盒
    art = Image.open(os.path.join(APP, asset_path)).convert("RGBA")
    ab = art.getbbox()
    art_c = art.crop(ab)
    s = (x1 - x0 + 1) / art_c.width
    art_s = art_c.resize((max(1, round(art_c.width * s)), max(1, round(art_c.height * s))), Image.LANCZOS)
    # 只在土地附近贴回，避免影响画面其它区域
    keep_box = (gx - 30, gy - 40, gx + gw + 30, gy + gh + 10)
    patch = layer.crop(keep_box)
    tmp = Image.new("RGBA", patch.size, (0, 0, 0, 0))
    tmp.alpha_composite(art_s, (x0 - keep_box[0], (base_y - art_s.height) - keep_box[1]))
    patch.alpha_composite(tmp)
    layer.paste(patch, keep_box[:2])

    layer.convert("RGB").save(out_path, quality=95)
    print("saved", out_path, "plant", (x0, y0, x1, y1), "ground", gw, gh, "at", gx, gy, "bg", bg)


A = os.path.join(QA, "bg114-a.png")
B = os.path.join(QA, "bg114-b.png")

build(A, os.path.join(QA, "land-a5.png"), r"assets\plants\spring\樱花\stage02.webp", "tree", 380, glow_scale=0.62, glow_alpha=0.4)
build(B, os.path.join(QA, "land-b5.png"), r"assets\plants\winter\猫尾柳\stage01.webp", "seed", 300, glow_scale=0.55, glow_alpha=0.4)
