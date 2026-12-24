import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

base = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus"
out_dir = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景"
names = [("scene_meadow.webp","草地晨光"),("scene_pond.webp","草塘暖阳"),("scene_underwater.webp","海底静水"),("scene_snow.webp","雪原初雪")]
font = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 26)
cell_w, cell_h = 960, 540
sheet = Image.new("RGB", (cell_w*2+30*3, (cell_h+40)*2+30*3-40), (250,250,248))
d0 = ImageDraw.Draw(sheet)
for i,(n,label) in enumerate(names):
    im = Image.open(os.path.join(base,n)).convert("RGB").resize((cell_w,cell_h), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    for frac in [0.30,0.40,0.423,0.48,0.55,0.65,0.75]:
        y = int(cell_h*frac)
        col = (255,60,60) if abs(frac-0.423)<0.001 else (255,255,255)
        d.line([(0,y),(cell_w,y)], fill=col, width=2)
        d.text((8,y+2), "%.3f" % frac, font=font, fill=col)
    x = int(cell_w*0.5)
    d.line([(x,0),(x,cell_h)], fill=(0,220,255), width=2)
    px, py = 30 + (i%2)*(cell_w+30), 30 + (i//2)*(cell_h+40+30)
    sheet.paste(im, (px,py))
    d0.text((px+6, py+cell_h+4), label, font=font, fill=(40,50,40))
out = os.path.join(out_dir, "02_坑位核对_参考线.png")
sheet.save(out)
print(out, sheet.size)