# -*- coding: utf-8 -*-
"""R102 交付图拼版：树木花园重画（地面无投影）+ 三园/深色重出"""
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


def compose(im, dst, title, sub, max_w=2100):
    im = im.convert("RGB")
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


# 三园 + 树林深色：树木园已经是重画后的无影草地
four = Image.open(os.path.join(QA, "garden102-four.png")).convert("RGB")
w = four.width
three = four.crop((0, 0, w, 2304))
dark = four.crop((0, 2304, w, four.height))

compose(three, os.path.join(OUT, "22_花园_三园_树林干净草地.png"),
        "花园：三座园子，树木园地面重画成无投影草地",
        "樱花、竹子、紫藤、桃树都直接站在草上，树下没有深色影块；三园各按自己的格子算额度，两座树园共用树木仓库")

compose(dark, os.path.join(OUT, "23_花园_树林深色模式.png"),
        "树林花园：深色模式",
        "入夜后草地整体压暗，和树木园同一套规则；六边形白描边在暗底上照样看得清")

# 树木花园单园：浅色 / 深色两张
src = Image.open(os.path.join(QA, "tree102.png")).convert("RGB")
pw, ph = 1767 - 48, 662
light = src.crop((24, 84, 24 + pw, 84 + ph))
dark2 = src.crop((24, 84 + ph + 84, 24 + pw, 84 + ph + 84 + ph))

compose(light, os.path.join(OUT, "24_花园_树木花园_地面无投影.png"),
        "树木花园：背景重画，地面没有任何投影",
        "樱花树、亭子、右侧大树底下原来的深色影块全部去掉，草坡是连续的；阴影区改成用同一水平高度的干净草皮补齐")

compose(dark2, os.path.join(OUT, "25_花园_树木花园_深色.png"),
        "树木花园：深色模式（同一张新背景）",
        "压暗规则不变，地面依旧没有投影；六边形格子和浅色模式落在同一位置")
