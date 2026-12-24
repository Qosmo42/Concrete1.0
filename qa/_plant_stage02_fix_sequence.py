# -*- coding: utf-8 -*-
"""A 方案后的三阶段生长序列对照：stage01 → stage02 → stage03，同一 960 画布。"""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
ROOT = PROJECT / "app" / "assets" / "plants"
OUT = PROJECT / "qa" / "plant-size-audit-20261207"
FONT_CN = r"C:\Windows\Fonts\msyh.ttc"
ALPHA = 16


def font(size):
    return ImageFont.truetype(FONT_CN, size)


def hr(p):
    with Image.open(p) as im:
        im = im.convert("RGBA")
        a = im.getchannel("A").point(lambda v: 255 if v >= ALPHA else 0)
        b = a.getbbox() or (0, 0, im.width, im.height)
        return (b[3] - b[1]) / im.height


cases = [
    ("椰子树", "summer/椰子树"),
    ("繁茂草", "winter/繁茂草"),
    ("樱花", "spring/樱花"),
]

cell_w, cell_h = 300, 360
cols, nrows = 3, 3
margin, header = 20, 80
W = cols * cell_w + margin * 2
H = nrows * cell_h + margin * 2 + header
canvas = Image.new("RGB", (W, H), "#eef2f6")
d = ImageDraw.Draw(canvas)
d.text((margin, 16), "A 方案后：stage01 → stage02 → stage03 生长序列", font=font(26), fill="#1f2d3d")
d.text((margin, 50), "同一 960×960 画布、同一缩放显示；stage02 已换成这株自己的物种，且小于 stage03。", font=font(12), fill="#5b6b7c")

for i, (name, rel) in enumerate(cases):
    y0 = margin + header + i * cell_h
    d.rounded_rectangle([10, y0, W - 10, y0 + cell_h - 12], radius=12, fill="#ffffff", outline="#d8e0e8")
    d.text((26, y0 + 10), name, font=font(20), fill="#1f2d3d")
    for j, stage in enumerate(["stage01", "stage02", "stage03"]):
        p = ROOT / rel / f"{stage}.webp"
        with Image.open(p) as im:
            im = im.convert("RGBA").resize((220, 220), Image.Resampling.LANCZOS)
        bg = Image.new("RGBA", (220, 220), "#f7f9fb")
        bg.alpha_composite(im)
        x = 26 + j * 260
        canvas.paste(bg.convert("RGB"), (x, y0 + 52))
        d.text((x, y0 + 280), stage, font=font(13), fill="#34495e")
        d.text((x, y0 + 300), f"主体高 {hr(p)*100:.1f}%", font=font(13), fill="#7f8c8d")
        if j < 2:
            d.text((x + 226, y0 + 145), "→", font=font(24), fill="#95a5a6")

canvas.save(OUT / "plant-art-stage01-03-after.jpg", quality=92)
print(OUT / "plant-art-stage01-03-after.jpg")
