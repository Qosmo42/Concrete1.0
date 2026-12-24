import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

qa = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"
out_dir = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景"

items = [
    ("r100-focus-1-meadow.png", "草地晨光 · 默认（春）"),
    ("r100-focus-3-pond.png", "草塘暖阳（夏 / 秋）"),
    ("r100-focus-4-underwater.png", "海底静水"),
    ("r100-focus-5-snow.png", "雪原初雪（冬）"),
]
cw, ch = 1400, 813
gap = 26
pad = 34
title_h = 74
label_h = 58
W = pad*2 + cw*2 + gap
H = pad*2 + title_h + (ch + label_h)*2 + gap

sheet = Image.new("RGB", (W, H), (247, 244, 235))
d = ImageDraw.Draw(sheet)
font_path = r"C:\Windows\Fonts\msyh.ttc"
f_title = ImageFont.truetype(font_path, 46)
f_label = ImageFont.truetype(font_path, 30)
f_tag = ImageFont.truetype(font_path, 24)

d.text((pad, pad - 6), "专注模式 · 四套 Forest 横版场景实装效果", font=f_title, fill=(44, 62, 46))
d.text((W - pad - 300, pad + 12), "TomaPlan / 绿野番茄", font=f_tag, fill=(120, 132, 116))

for i, (name, label) in enumerate(items):
    img = Image.open(os.path.join(qa, name)).convert("RGB")
    img = img.resize((cw, ch), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1.2, percent=45, threshold=2))
    x = pad + (i % 2) * (cw + gap)
    y = pad + title_h + (i // 2) * (ch + label_h + gap)
    sheet.paste(img, (x, y))
    d.rectangle([x, y + ch, x + cw, y + ch + label_h], fill=(247, 244, 235))
    d.text((x + 4, y + ch + 12), label, font=f_label, fill=(58, 76, 58))

out = os.path.join(out_dir, "00_实装效果_四套总览.png")
sheet.save(out, optimize=True)
print(out, sheet.size, os.path.getsize(out))