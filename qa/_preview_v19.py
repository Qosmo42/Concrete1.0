import os
from PIL import Image, ImageFilter, ImageDraw

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
img = Image.open(os.path.join(d, '62_草塘_圆圈_v19a.png')).convert('RGB').resize((1920,1080), Image.LANCZOS)
plant = Image.open(os.path.join(FF, r'app\assets\plants\spring\樱花\stage03.webp')).convert('RGBA')
PX0, PY0, PX1, PY1 = 810, 227, 1122, 644

pv = img.copy()
pl = plant.resize((PX1-PX0, PY1-PY0), Image.LANCZOS)
pv.paste(pl, (PX0, PY0), pl)
ov = Image.new('RGBA', pv.size, (0,0,0,0))
ImageDraw.Draw(ov).ellipse([836, 616, 1083, 649], fill=(60,46,20,46))
ov = ov.filter(ImageFilter.GaussianBlur(6))
pv = Image.alpha_composite(pv.convert('RGBA'), ov).convert('RGB')
pv.crop((560,380,1360,800)).resize((1200,630), Image.LANCZOS).save(os.path.join(d,'62_草塘_圆圈_v19a_预览.png'))
print('ok')
