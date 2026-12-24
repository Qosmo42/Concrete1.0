"""生成坑位核对图：四张场景各缩到 960×540，画 0.465 红线和 x=0.5 青线。"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus"
DST = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景\03_坑位对齐_0.465.png"
TARGET = 0.465
names = [("scene_meadow.webp", "草地"), ("scene_pond.webp", "草塘"),
         ("scene_underwater.webp", "海底"), ("scene_snow.webp", "雪原")]
cw, ch, pad, top = 960, 540, 14, 34
sheet = Image.new("RGB", (cw * 2 + pad * 3, (ch + top) * 2 + pad * 3), (250, 250, 248))
d = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype("msyh.ttc", 20)
except Exception:
    font = ImageFont.load_default()
for i, (f, label) in enumerate(names):
    cx = pad + (i % 2) * (cw + pad)
    cy = pad + (i // 2) * (ch + top + pad) + top
    im = Image.open(os.path.join(OUT, f)).convert("RGB").resize((cw, ch), Image.LANCZOS)
    sheet.paste(im, (cx, cy))
    d.text((cx, cy - 28), label, fill=(40, 50, 40), font=font)
    y = cy + round(ch * TARGET)
    d.line([(cx, y), (cx + cw, y)], fill=(230, 30, 30), width=3)
    d.line([(cx + cw // 2, cy), (cx + cw // 2, cy + ch)], fill=(0, 190, 220), width=2)
sheet.save(DST)
print(DST, sheet.size)
