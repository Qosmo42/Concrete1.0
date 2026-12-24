# -*- coding: utf-8 -*-
"""大王花 stage01-04 生长序列（B/C 后）。"""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
ROOT = PROJECT / "app" / "assets" / "plants" / "summer" / "大王花"
OUT = PROJECT / "qa" / "plant-size-audit-20261207"
FONT = r"C:\Windows\Fonts\msyh.ttc"
heights = {"stage01": 28.33, "stage02": 38.44, "stage03": 39.79, "stage04": 48.75}


def font(s):
    return ImageFont.truetype(FONT, s)


def thumb(p, size):
    with Image.open(p) as im:
        im = im.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    bg = Image.new("RGBA", (size, size), "#f7f9fb")
    bg.alpha_composite(im)
    return bg.convert("RGB")


W, H = 1060, 360
canvas = Image.new("RGB", (W, H), "#eef2f6")
d = ImageDraw.Draw(canvas)
d.text((22, 16), "大王花：B/C 后 stage01 → stage04", font=font(25), fill="#1f2d3d")
d.text((22, 50), "stage03 放大到 39.79%，承上启下；stage04 48.75%，生长顺序恢复递增。", font=font(12), fill="#5b6b7c")
for i, stage in enumerate(["stage01", "stage02", "stage03", "stage04"]):
    x = 22 + i * 255
    canvas.paste(thumb(ROOT / f"{stage}.webp", 220), (x, 82))
    d.text((x, 310), stage, font=font(16), fill="#1f2d3d")
    d.text((x, 332), f"主体高 {heights[stage]}%", font=font(12), fill="#5b6b7c")
canvas.save(OUT / "plant-art-dawanghua-sequence.jpg", quality=92)
print(OUT / "plant-art-dawanghua-sequence.jpg")
