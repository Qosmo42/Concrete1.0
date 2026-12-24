# -*- coding: utf-8 -*-
"""把本轮实装截图整理成交付图（带标题条）。"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
OUT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景"
FONT = r"C:\Windows\Fonts\msyh.ttc"
FONT_B = r"C:\Windows\Fonts\msyhbd.ttc"

os.makedirs(OUT, exist_ok=True)


def font(size, bold=False):
    return ImageFont.truetype(FONT_B if bold else FONT, size)


HEAD_BG = (247, 250, 243)
INK = (47, 75, 55)
SUB = (122, 140, 120)


def header(width, title, subtitle, th=54, sh=30):
    im = Image.new("RGB", (width, th + sh + 18), HEAD_BG)
    d = ImageDraw.Draw(im)
    d.text((26, 12), title, font=font(30, True), fill=INK)
    d.text((26, th - 6), subtitle, font=font(19), fill=SUB)
    return im


def stack(parts, gap=0):
    w = max(p.width for p in parts)
    h = sum(p.height for p in parts) + gap * (len(parts) - 1)
    im = Image.new("RGB", (w, h), HEAD_BG)
    y = 0
    for p in parts:
        im.paste(p, (0, y))
        y += p.height + gap
    return im


def split_sheet(path, cols, rows):
    im = Image.open(path).convert("RGB")
    w, h = im.width // cols, im.height // rows
    return [im.crop(((i % cols) * w, (i // cols) * h, (i % cols) * w + w, (i // cols) * h + h))
            for i in range(cols * rows)]


def label(img, text):
    im = img.copy()
    d = ImageDraw.Draw(im)
    pad = 10
    f = font(26, True)
    tw = d.textlength(text, font=f)
    d.rounded_rectangle((18, 14, 18 + tw + pad * 2, 14 + 44), radius=12, fill=(255, 255, 255))
    d.text((18 + pad, 22), text, font=f, fill=INK)
    return im


# 1) 四套宽幅实装
tiles = split_sheet(os.path.join(ROOT, "qa", "focus-probe2.png"), 2, 2)
names = ["草地晨光", "草塘暖阳", "海底静水（新）", "雪原初雪"]
tiles = [label(t, n) for t, n in zip(tiles, names)]
w, h = tiles[0].size
grid = Image.new("RGB", (w * 2, h * 2), HEAD_BG)
for i, t in enumerate(tiles):
    grid.paste(t, ((i % 2) * w, (i // 2) * h))
head = header(w * 2, "四套专注背景 · 回到宽幅构图", "草地 / 草塘 / 雪原用回上一版整张画面；海底重画：光池比上一版更高、水里多了几条鱼；植物整体上移一档")
final = stack([head, grid])
final.save(os.path.join(OUT, "07_四套宽幅实装.png"))
print("07", final.size)

# 2) 空态顶部居中
parts = split_sheet(os.path.join(ROOT, "qa", "focus-empty2.png"), 1, 2)
parts = [label(p, n) for p, n in zip(parts, ["草地晨光", "海底静水"])]
head = header(parts[0].width, "没有植物时：「今天的地还空着」在界面顶部居中", "四套背景统一改成深墨色字 + 白色外晕，压在亮底上也读得清")
final = stack([head] + parts)
final.save(os.path.join(OUT, "08_空态_顶部居中.png"))
print("08", final.size)

# 3) 树木花园
shot = Image.open(os.path.join(ROOT, "qa", "probe-gardens3.png")).convert("RGB")
h2 = shot.height // 2
tree = shot.crop((0, h2, shot.width, shot.height))
head = header(tree.width, "树木花园 · 背景重绘", "水彩晨光同花草园一套：左右各一棵树、中间留出干净草地；10 列 × 6 排 = 60 格")
final = stack([head, tree])
final.save(os.path.join(OUT, "09_树木花园_60格.png"))
print("09", final.size)

# 4) 花园分享图
card = Image.open(os.path.join(ROOT, "qa", "garden-share-card.png")).convert("RGB")
head = header(card.width, "花园分享图 · 加上四项数据", "累计专注 / 图鉴收集 / 这棵已累计 / 连续天数，取自花园页顶部那四张卡")
final = stack([head, card])
final.save(os.path.join(OUT, "10_花园分享图_四项统计.png"))
print("10", final.size)
