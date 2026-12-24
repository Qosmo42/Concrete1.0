"""土地效果预览 v2：把地面调成和草塘同一个色调，再垫到植物脚下"""
from PIL import Image
import os, colorsys

BASE_DIR = r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材\_专注模式\Theme\拆件"
QA = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"

ground = Image.open(os.path.join(BASE_DIR, r"theme_6\01_地面_3072x748.webp")).convert("RGBA")
glow = Image.open(os.path.join(BASE_DIR, r"theme_6\05_光晕_520x232.webp")).convert("RGBA")


def tight(im, thr=16):
    a = im.split()[-1].point(lambda v: 255 if v > thr else 0)
    return a.getbbox()


ground_c = ground.crop(tight(ground))
glow_c = glow.crop(tight(glow, 8))


def sample_bg(base, plant_x, plant_base_y, half=90):
    """在植物脚下左右两侧取背景色，避开中间的植物"""
    px = base.convert("RGB").load()
    vals = []
    for x in range(plant_x - half, plant_x + half, 6):
        for y in range(plant_base_y - 6, plant_base_y + 26, 6):
            if abs(x - plant_x) < 46:
                continue
            vals.append(px[x, y])
    n = len(vals)
    return tuple(sum(v[i] for v in vals) // n for i in range(3))


def tint(im, color, t):
    """把图片往目标色靠 t，保留原有明暗层次"""
    r, g, b, a = im.split()
    out = []
    for ch, target in ((r, color[0]), (g, color[1]), (b, color[2])):
        out.append(ch.point(lambda v, tg=target: int(v * (1 - t) + tg * t)))
    return Image.merge("RGBA", (out[0], out[1], out[2], a))


def place(base_path, out_path, plant_x, plant_base_y, width, sink=4,
          alpha=0.92, tint_t=0.42, glow_scale=0.0, glow_alpha=0.5, bright=1.0):
    base = Image.open(base_path).convert("RGBA")
    bg = sample_bg(base, plant_x, plant_base_y)
    gw = width
    gh = round(gw * ground_c.height / ground_c.width)
    g = ground_c.resize((gw, gh), Image.LANCZOS)
    g = tint(g, bg, tint_t)
    if bright != 1.0:
        r, gg, b, a = g.split()
        g = Image.merge("RGBA", tuple(ch.point(lambda v: min(255, int(v * bright))) for ch in (r, gg, b)) + (a,))
    if alpha < 1.0:
        a = g.split()[-1].point(lambda v: int(v * alpha))
        g.putalpha(a)

    layer = base.copy()
    if glow_scale:
        lw = round(gw * glow_scale)
        lh = round(lw * glow_c.height / glow_c.width)
        gl = glow_c.resize((lw, lh), Image.LANCZOS)
        if glow_alpha < 1.0:
            a = gl.split()[-1].point(lambda v: int(v * glow_alpha))
            gl.putalpha(a)
        layer.alpha_composite(gl, (round(plant_x - lw / 2), round(plant_base_y - lh / 2)))

    gx = round(plant_x - gw / 2)
    gy = round(plant_base_y - gh * 0.06 + sink)
    layer.alpha_composite(g, (gx, gy))
    layer.convert("RGB").save(out_path, quality=95)
    print("saved", out_path, "bg", bg, "ground", gw, gh, "at", gx, gy)


A = os.path.join(QA, "bg114-a.png")
B = os.path.join(QA, "bg114-b.png")

place(A, os.path.join(QA, "land-a3.png"), 818, 620, 380, sink=2, alpha=0.9, tint_t=0.45)
place(B, os.path.join(QA, "land-b3.png"), 838, 617, 380, sink=2, alpha=0.9, tint_t=0.45)
place(A, os.path.join(QA, "land-a4.png"), 818, 620, 300, sink=2, alpha=0.95, tint_t=0.5, bright=1.06, glow_scale=0.65, glow_alpha=0.45)
