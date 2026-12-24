# -*- coding: utf-8 -*-
"""R101 交付图拼版：2.5.1 的草塘回草地、树林干净、树林深色"""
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


compose(Image.open(os.path.join(QA, "focus101-pond.png")),
        os.path.join(OUT, "21_专注_草塘回到平整草地.png"),
        "专注模式：草塘回到平整草地，没有坑",
        "种植处是原来的黄绿草地，植物直接站在草上 ｜ 立绘仍是小森林那套 7.8s 正弦摇摆，换背景/换阶段/倒计时刷新都不中断")

four = Image.open(os.path.join(QA, "garden101-four.png")).convert("RGB")
w = four.width
three = four.crop((0, 0, w, 2304))
dark = four.crop((0, 2304, w, four.height))

compose(three, os.path.join(OUT, "22_花园_三园_树林干净草地.png"),
        "花园：树林园换成没有三叶草的干净草地",
        "三叶草、四叶草、小白花全部去掉，只留平整草坡；树木拖到空六边形后也落进格子里，不再弹回悬空格上")

compose(dark, os.path.join(OUT, "23_花园_树林深色模式.png"),
        "树林花园：补上深色模式",
        "入夜切到树林园不再是一块亮草地，压暗跟两座树园同一套规则（这版底色更亮，略压重一点）｜ 六边形白描边在暗底上照样看得清")


