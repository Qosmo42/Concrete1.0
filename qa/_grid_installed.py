from PIL import Image, ImageDraw, ImageFont
import os
FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
im = Image.open(os.path.join(FF, r'app\assets\focus\scene_pond.webp')).convert('RGB')
print(im.size)
d = ImageDraw.Draw(im)
try:
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 16)
except Exception:
    font = None
for x in range(0, im.width, 60):
    d.line([(x,0),(x,im.height)], fill=(255,0,0) if x % 300 == 0 else (255,150,150), width=1)
    if x % 120 == 0:
        d.text((x+2, 2), str(x), fill=(200,0,0), font=font)
for y in range(0, im.height, 60):
    d.line([(0,y),(im.width,y)], fill=(0,0,255) if y % 300 == 0 else (150,150,255), width=1)
    if y % 120 == 0:
        d.text((2, y+1), str(y), fill=(0,0,200), font=font)
im.crop((480, 360, 1440, 840)).save(os.path.join(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景', '63_grid_installed.png'))
print('ok')
