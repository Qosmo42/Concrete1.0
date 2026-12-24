# -*- coding: utf-8 -*-
"""R99 交付图拼版：给截图加标题条，输出到 专注模式横版背景\\"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2"
QA = os.path.join(ROOT, "forest-focus-v2", "qa")
OUT = os.path.join(ROOT, "专注模式横版背景")
os.makedirs(OUT, exist_ok=True)

F_TITLE = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 40)
F_SUB = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 26)

BG = (246, 243, 234)
INK = (29, 42, 31)
SUB = (79, 95, 82)


def compose(src, dst, title, sub, max_w=2100):
    im = Image.open(src).convert("RGB")
    if im.width > max_w:
        h = round(im.height * max_w / im.width)
        im = im.resize((max_w, h), Image.LANCZOS)
    band = 118
    canvas = Image.new("RGB", (im.width + 48, im.height + band + 24), BG)
    d = ImageDraw.Draw(canvas)
    d.text((24, 20), title, font=F_TITLE, fill=INK)
    d.text((24, 72), sub, font=F_SUB, fill=SUB)
    canvas.paste(im, (24, band))
    canvas.save(dst, optimize=True)
    print(dst, canvas.size, os.path.getsize(dst))


compose(os.path.join(QA, "probe99-gardens.png"),
        os.path.join(OUT, "17_三园_按园计额度_格子加深.png"),
        "额度按园计算：同一株树可以在两座树木园各摆一次",
        "花草 15 / 160 ｜ 树木花园 60 / 60 ｜ 树林花园 16 / 60（含 1 株同时在两园）｜ 仓库共 75 株树不再被 60/120 卡住 ｜ 格子改成苔绿描边")

compose(os.path.join(QA, "probe99-focus-2.png"),
        os.path.join(OUT, "18_专注_雪原坡对齐_草塘小坑.png"),
        "专注页：雪原的发光雪坡对齐植物脚下，草塘种植处加了小水坑",
        "植物整体再下移一小截 ｜ 雪坡坡顶落在植物脚点 ｜ 草塘的水坑按参考图做成清透蓝绿积水、坑沿压实")
