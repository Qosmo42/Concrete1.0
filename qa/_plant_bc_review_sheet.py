# -*- coding: utf-8 -*-
"""B/C 复核图：3 株形状变化不改 + 大王花轻修前后。"""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import csv

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
ROOT = PROJECT / "app" / "assets" / "plants"
BEFORE = PROJECT / "qa" / "plant-size-backup-20261207-bc"
OUT = PROJECT / "qa" / "plant-size-audit-20261207"
FONT = r"C:\Windows\Fonts\msyh.ttc"


def font(s):
    return ImageFont.truetype(FONT, s)


rows = list(csv.DictReader((OUT / "bc-visual-review.csv").open(encoding="utf-8-sig")))
by_name = {r["name"]: r for r in rows}


def thumb(p, size):
    with Image.open(p) as im:
        im = im.convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    bg = Image.new("RGBA", (size, size), "#f7f9fb")
    bg.alpha_composite(im)
    return bg.convert("RGB")


# 图 1：3 株“不是真缩小”
names = ["槲寄生花环", "太空树", "台湾扶桑"]
cell_w, cell_h = 430, 390
W, H = cell_w * 3 + 40, cell_h + 110
canvas = Image.new("RGB", (W, H), "#eef2f6")
d = ImageDraw.Draw(canvas)
d.text((20, 16), "B/C 复核：这 3 株是形状变化，不是真缩小", font=font(26), fill="#1f2d3d")
d.text((20, 52), "高度下降，但宽度变大或 alpha 覆盖面积没降；硬拉高度会撑出画布或破坏构图，所以不改。", font=font(12), fill="#5b6b7c")

for i, name in enumerate(names):
    r = by_name[name]
    x0 = 20 + i * cell_w
    y0 = 90
    d.rounded_rectangle([x0, y0, x0 + cell_w - 20, y0 + cell_h - 10], radius=12, fill="#ffffff", outline="#d8e0e8")
    d.text((x0 + 14, y0 + 10), name, font=font(19), fill="#1f2d3d")
    d.text((x0 + 14, y0 + 34), r["pair"], font=font(12), fill="#7f8c8d")
    for j, (base, label) in enumerate([(BEFORE, "前"), (ROOT, "后")]):
        stage = r["pair"].split("->")[j]
        canvas.paste(thumb(base / r["plant"] / f"{stage}.webp", 170), (x0 + 14 + j * 185, y0 + 56))
        d.text((x0 + 14 + j * 185, y0 + 230), f"{stage} {label}", font=font(12), fill="#34495e")
    d.text((x0 + 14, y0 + 258), f"高度 {r['from_h']}% → {r['to_h']}%  ({r['h_change']}%)", font=font(13), fill="#c0392b")
    d.text((x0 + 14, y0 + 280), f"宽度 {r['from_w']}% → {r['to_w']}%  ({float(r['w_change']):+.1f}%)", font=font(13), fill="#2c7a4b")
    d.text((x0 + 14, y0 + 302), f"覆盖面积 {r['from_alpha']}% → {r['to_alpha']}%  ({float(r['alpha_change']):+.1f}%)", font=font(13), fill="#2c7a4b")
    d.text((x0 + 14, y0 + 330), r["verdict"], font=font(16), fill="#2c7a4b")
    d.text((x0 + 14, y0 + 354), r["reason"], font=font(10), fill="#7f8c8d")

canvas.save(OUT / "plant-art-bc-review.jpg", quality=92)

# 图 2：大王花轻修
r = by_name["大王花"]
fix = list(csv.DictReader((OUT / "bc-fix-applied.csv").open(encoding="utf-8-sig")))[0]
W2, H2 = 760, 430
canvas = Image.new("RGB", (W2, H2), "#eef2f6")
d = ImageDraw.Draw(canvas)
d.text((20, 16), "C：大王花 stage03 轻修", font=font(26), fill="#1f2d3d")
d.text((20, 50), "stage02 叶丛 38.4% → stage03 原 33.1%；把 stage03 放大到 39.8%，底部回 0.83%。", font=font(12), fill="#5b6b7c")
items = [
    (ROOT / r["plant"] / "stage02.webp", "stage02", "38.4% / 73.4%"),
    (BEFORE / r["plant"] / "stage03.webp", "stage03 前", "33.1% / 62.4%"),
    (ROOT / r["plant"] / "stage03.webp", "stage03 后", f"{fix['after_h']}% / {fix['after_w']}%"),
]
for j, (p, label, metric) in enumerate(items):
    x = 24 + j * 240
    canvas.paste(thumb(p, 210), (x, 88))
    d.text((x, 306), label, font=font(16), fill="#1f2d3d")
    d.text((x, 330), f"主体高 / 宽：{metric}", font=font(12), fill="#5b6b7c")
d.text((24, 372), "覆盖面积 12.6% → 18.2%，花冠不再比前阶段小；stage04 仍为 48.8%，生长顺序保持。", font=font(13), fill="#2c7a4b")
canvas.save(OUT / "plant-art-dawanghua-fix.jpg", quality=92)
print(OUT / "plant-art-bc-review.jpg")
print(OUT / "plant-art-dawanghua-fix.jpg")
