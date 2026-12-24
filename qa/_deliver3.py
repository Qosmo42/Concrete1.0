# -*- coding: utf-8 -*-
"""本轮交付图：植物入坑、树木花园新背景、粒子特写。"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
OUT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景"
FONT = r"C:\Windows\Fonts\msyh.ttc"
FONT_B = r"C:\Windows\Fonts\msyhbd.ttc"


def font(size, bold=False):
    return ImageFont.truetype(FONT_B if bold else FONT, size)


HEAD_BG = (247, 250, 243)
INK = (47, 75, 55)
SUB = (122, 140, 120)


def header(width, title, subtitle):
    im = Image.new("RGB", (width, 104), HEAD_BG)
    d = ImageDraw.Draw(im)
    d.text((26, 14), title, font=font(30, True), fill=INK)
    d.text((26, 62), subtitle, font=font(19), fill=SUB)
    return im


def label(img, text):
    im = img.copy()
    d = ImageDraw.Draw(im)
    f = font(26, True)
    tw = d.textlength(text, font=f)
    d.rounded_rectangle((18, 14, 18 + tw + 20, 58), radius=12, fill=(255, 255, 255))
    d.text((28, 22), text, font=f, fill=INK)
    return im


def stack(parts):
    w = max(p.width for p in parts)
    h = sum(p.height for p in parts)
    im = Image.new("RGB", (w, h), HEAD_BG)
    y = 0
    for p in parts:
        im.paste(p, (0, y))
        y += p.height
    return im


def split_sheet(path, cols, rows):
    im = Image.open(path).convert("RGB")
    w, h = im.width // cols, im.height // rows
    return [im.crop(((i % cols) * w, (i // cols) * h, (i % cols) * w + w, (i // cols) * h + h))
            for i in range(cols * rows)]


# 1) 四套里植物都站进光池
tiles = split_sheet(os.path.join(ROOT, "qa", "focus-probe3.png"), 2, 2)
names = ["草地晨光", "草塘暖阳", "海底静水", "雪原初雪"]
tiles = [label(t, n) for t, n in zip(tiles, names)]
w, h = tiles[0].size
grid = Image.new("RGB", (w * 2, h * 2), HEAD_BG)
for i, t in enumerate(tiles):
    grid.paste(t, ((i % 2) * w, (i // 2) * h))
head = header(w * 2, "植物站进坑的中心", "立绘底边从视口 0.67 抬到 0.578，和光池中心对齐；四套背景各自再微调一档，脚边柔光跟着一起上移")
final = stack([head, grid])
final.save(os.path.join(OUT, "11_专注_植物入坑.png"))
print("11", final.size)

# 2) 树木花园新背景：原图 + 实装
shot = Image.open(os.path.join(ROOT, "qa", "probe-gardens4.png")).convert("RGB")
h2 = shot.height // 2
scene = shot.crop((298, h2 + 215, 1200, h2 + 575))
scene = scene.resize((1600, int(1600 * scene.height / scene.width)), Image.LANCZOS)

bg = Image.open(os.path.join(ROOT, "app", "assets", "gardens", "tree-garden.png")).convert("RGB")
bg = bg.resize((1600, int(1600 * bg.height / bg.width)), Image.LANCZOS)

head = header(1600, "树木花园：空地抬高 + 中式亭子", "干净草地从 20% 高度一直铺到底，种植格全落在草地上；亭子、樱花、大树都退到地平线，被薄雾淡化成远景")
final = stack([head, label(bg, "新背景原图"), label(scene, "花园里实装（10 × 6 = 60 格）")])
final.save(os.path.join(OUT, "12_树木花园_亭子.png"))
print("12", final.size)

# 3) 粒子特写：截取草地一角的 1:1
crop = tiles[0].crop((int(w * 0.05), int(h * 0.10), int(w * 0.55), int(h * 0.62)))
crop = crop.resize((crop.width, crop.height), Image.LANCZOS)
head = header(crop.width, "浮尘加密：26 颗 → 56 颗", "分成近景大颗（略虚）与远景小颗两层，位置与节奏仍按固定种子生成，每次打开都一样")
final = stack([head, crop])
final.save(os.path.join(OUT, "13_浮尘加密.png"))
print("13", final.size)

