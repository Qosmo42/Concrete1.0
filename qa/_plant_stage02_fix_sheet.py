# -*- coding: utf-8 -*-
"""生成 20 株 stage02 修复前后对照总览。"""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import csv

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
ROOT = PROJECT / "app" / "assets" / "plants"
BEFORE = PROJECT / "qa" / "plant-size-backup-20261207" / "plants"
OUT = PROJECT / "qa" / "plant-size-audit-20261207"
LOG = OUT / "stage02-fix-applied.csv"
FONT_CN = r"C:\Windows\Fonts\msyh.ttc"

rows = list(csv.DictReader(LOG.open(encoding="utf-8-sig")))
rows.sort(key=lambda r: float(r["stage02_before_h"]) - float(r["stage02_after_h"]), reverse=True)

def font(size):
    return ImageFont.truetype(FONT_CN, size)

f_title, f_name, f_metric, f_small = font(26), font(17), font(13), font(11)

cell_w, cell_h = 330, 290
cols, nrows = 4, 5
margin, header = 20, 75
W = cols * cell_w + margin * 2
H = nrows * cell_h + margin * 2 + header
canvas = Image.new("RGB", (W, H), "#eef2f6")
d = ImageDraw.Draw(canvas)
d.text((margin, 16), "A 方案执行结果：20 株 stage02 通用小树 → 本株真实立绘", font=f_title, fill="#1f2d3d")
d.text((margin, 48), "每格左为修复前、右为修复后；只做裁切/缩放/底部对齐，没有重绘。", font=f_small, fill="#5b6b7c")

for i, r in enumerate(rows):
    col, row = i % cols, i // cols
    x0 = margin + col * cell_w
    y0 = margin + header + row * cell_h
    d.rounded_rectangle([x0 + 4, y0 + 4, x0 + cell_w - 8, y0 + cell_h - 8], radius=10, fill="#ffffff", outline="#d8e0e8")
    d.text((x0 + 12, y0 + 8), r["name"], font=f_name, fill="#1f2d3d")
    d.text((x0 + 12, y0 + 30), f"stage02", font=f_small, fill="#7f8c8d")
    thumb = 140
    for j, (base, label) in enumerate([(BEFORE, "前"), (ROOT, "后")]):
        with Image.open(base / r["plant"] / "stage02.webp") as im:
            im = im.convert("RGBA").resize((thumb, thumb), Image.Resampling.LANCZOS)
        bg = Image.new("RGBA", (thumb, thumb), "#f7f9fb")
        bg.alpha_composite(im)
        canvas.paste(bg.convert("RGB"), (x0 + 12 + j * 154, y0 + 50))
        d.text((x0 + 12 + j * 154, y0 + 192), label, font=f_metric, fill="#34495e")
    d.text((x0 + 12, y0 + 214), f"{r['stage02_before_h']}% → {r['stage02_after_h']}%", font=f_metric, fill="#c0392b")
    d.text((x0 + 12, y0 + 234), f"替代：{r['replacement_stage']} {r['replacement_after_h']}%", font=f_small, fill="#5b6b7c")
    d.text((x0 + 12, y0 + 252), f"底部 {r['stage02_bottom_after']}% / 中心 {r['stage02_center_after']}%", font=f_small, fill="#7f8c8d")

canvas.save(OUT / "plant-art-stage02-fix-after.jpg", quality=92)
print(OUT / "plant-art-stage02-fix-after.jpg")
