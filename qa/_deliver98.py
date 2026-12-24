# -*- coding: utf-8 -*-
"""R98 交付图拼版：给截图加标题条，输出到 专注模式横版背景\\"""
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


def compose(src, dst, title, sub, crop=None, max_w=2100):
    im = Image.open(src).convert("RGB")
    if crop:
        im = im.crop(crop)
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


compose(os.path.join(QA, "probe98-gardens-3.png"),
        os.path.join(OUT, "13_三座花园_花草160_树木60_树林60.png"),
        "三座花园：一座花草园 + 两座树木园（共用一间树木仓库）",
        "花草花园 20×8=160 格 ｜ 树木花园 10×6=60 株 ｜ 树林花园 10×6=60 株 ｜ 仓库里 75 株树：60 株在树木花园、15 株溢到树林花园")

compose(os.path.join(QA, "probe98-rows.png"),
        os.path.join(OUT, "14_树林花园_行距翻倍.png"),
        "树林花园的行距是树木花园的 2.14 倍",
        "树木花园 6 排、行距 35px ｜ 树林花园 6 排、行距 75px（场景从 420px 加高到 600px，植物本身大小不变）")

compose(os.path.join(QA, "focus98-shot.png"),
        os.path.join(OUT, "15_专注_空态在时钟上方.png"),
        "专注页空态移到时钟正上方居中",
        "「今天的地还空着」与舞台同轴：文字底边 672px，时钟顶边 691px，相距 19px")

compose(os.path.join(QA, "_stage-verify.png"),
        os.path.join(OUT, "16_图鉴_七阶齐全.png"),
        "图鉴生长阶段显示不全已修（深色主题连测 3 轮）",
        "根因是卡片祖先的 backdrop-filter 让后解码的子图不重绘；把毛玻璃挪到 ::before 后 7 阶全部正常")
