# -*- coding: utf-8 -*-
"""生成“不重绘”修法预览：用每株自己的 stage03 缩放出 stage02。"""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import re

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
ROOT = PROJECT / "app" / "assets" / "plants"
OUT = PROJECT / "qa" / "plant-size-audit-20261207"
FONT_CN = r"C:\Windows\Fonts\msyh.ttc"
FONT_EN = r"C:\Windows\Fonts\arial.ttf"


def bbox_of(p):
    with Image.open(p) as im:
        im = im.convert("RGBA")
        a = im.getchannel("A").point(lambda v: 255 if v >= 16 else 0)
        return im, (a.getbbox() or (0, 0, im.width, im.height))


def scaled_stage(src, target_h, bottom_px):
    im, b = bbox_of(src)
    crop = im.crop(b)
    scale = target_h / crop.height
    if crop.width * scale > 864:
        scale = 864 / crop.width
    nw, nh = max(1, round(crop.width * scale)), max(1, round(crop.height * scale))
    crop = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (960, 960), (0, 0, 0, 0))
    x = round((960 - nw) / 2)
    y = round(960 - bottom_px - nh)
    canvas.alpha_composite(crop, (x, y))
    return canvas


def thumb(im, size=240):
    bg = Image.new("RGBA", (size, size), "#f7f9fb")
    bg.alpha_composite(im.resize((size, size), Image.Resampling.LANCZOS))
    return bg.convert("RGB")


font_title = ImageFont.truetype(FONT_CN, 26)
font_name = ImageFont.truetype(FONT_CN, 20)
font_metric = ImageFont.truetype(FONT_CN, 14)

cases = [
    ("椰子树", "summer/椰子树", "stage01", "stage02", "stage03"),
    ("繁茂草", "winter/繁茂草", "stage01", "stage02", "stage03"),
    ("樱花", "spring/樱花", "stage01", "stage02", "stage03"),
]

cell_w, cell_h = 780, 330
canvas = Image.new("RGB", (cell_w + 40, len(cases) * cell_h + 90), "#eef2f6")
draw = ImageDraw.Draw(canvas)
draw.text((20, 16), "不重绘修法预览：stage02 用本株 stage03 缩放，替换通用小树", font=font_title, fill="#1f2d3d")
draw.text((20, 50), "所有图同一 960×960 画布、同一缩放显示；目标是把 stage02 换成这株自己的物种，并落在 stage01 与 stage03 之间。", font=font_metric, fill="#5b6b7c")

for i, (name, rel, s1, s2, s3) in enumerate(cases):
    d = ROOT / rel
    p1, p2, p3 = d / f"{s1}.webp", d / f"{s2}.webp", d / f"{s3}.webp"
    im1, b1 = bbox_of(p1)
    im2, b2 = bbox_of(p2)
    im3, b3 = bbox_of(p3)
    hr1 = (b1[3] - b1[1]) / 960
    hr2 = (b2[3] - b2[1]) / 960
    hr3 = (b3[3] - b3[1]) / 960
    bottom2 = (960 - b2[3]) / 960
    # 目标：比真实 stage03 略小（95%），同时不超过现 stage02，且大于 stage01
    target_hr = min(hr2, hr3 * 0.95)
    target_hr = max(target_hr, hr1 + 0.015)
    proposed = scaled_stage(p3, round(target_hr * 960), round(bottom2 * 960))
    y0 = 90 + i * cell_h
    draw.rounded_rectangle([10, y0, cell_w + 30, y0 + cell_h - 12], radius=12, fill="#ffffff", outline="#d8e0e8", width=1)
    draw.text((26, y0 + 12), f"{name}：{s2} 现状 → 建议替换 → 真实 {s3}", font=font_name, fill="#1f2d3d")
    panels = [
        (im2, "现状 stage02", f"通用占位树 / 主体高 {hr2*100:.1f}%"),
        (proposed, "建议 stage02", f"本株 {s3} 缩到 {target_hr*100:.1f}%"),
        (im3, f"真实 {s3}", f"主体高 {hr3*100:.1f}%"),
    ]
    for j, (im, label, metric) in enumerate(panels):
        x = 26 + j * 250
        canvas.paste(thumb(im), (x, y0 + 46))
        draw.text((x, y0 + 292), label, font=font_metric, fill="#34495e")
        draw.text((x, y0 + 310), metric, font=font_metric, fill="#7f8c8d")

canvas.save(OUT / "plant-art-fix-preview.jpg", quality=92)
print(OUT / "plant-art-fix-preview.jpg")
