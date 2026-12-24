# -*- coding: utf-8 -*-
"""R100 交付图拼版：2.5.0 的专注土坑与花园白格"""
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


compose(os.path.join(QA, "focus100-pond.png"),
        os.path.join(OUT, "19_专注_草塘土坑_植物摇摆.png"),
        "专注模式：草塘换成挖开的土坑，植物重新摆起来",
        "土坑是翻起的深褐耕土 + 浅褐干土，没有水色 ｜ 立绘和小森林同一套 7.8s 正弦摇摆，换背景/换阶段/倒计时刷新都不中断")

compose(os.path.join(QA, "garden100-three.png"),
        os.path.join(OUT, "20_花园_白框透明格_树木贴格.png"),
        "花园格子回到白描边透明格，树木整体下移半格",
        "格子 fill 透明、白色描边 0.40 / 加号 0.50 ｜ 树木根部下移 0.52 个格高，实测压进六边形 18.9px（格高 39.3px）")
