import os, math, random
from PIL import Image, ImageFilter, ImageDraw
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
base = Image.open(os.path.join(FF, r'app\assets\focus\scene_pond.backup-20261205.webp')).convert('RGB').resize((1920,1080), Image.LANCZOS)
plant = Image.open(os.path.join(FF, r'app\assets\plants\spring\樱花\stage03.webp')).convert('RGBA')
PX0, PY0, PX1, PY1 = 810, 227, 1122, 644

random.seed(7)
def organic_mask(w, h, wobble=0.09, points=180):
    m = Image.new('L', (w, h), 0)
    dr = ImageDraw.Draw(m)
    pts = []
    for i in range(points):
        a = 2 * math.pi * i / points
        r = 1 + wobble * (math.sin(a * 3 + 0.7) * 0.5 + math.sin(a * 5 + 2.1) * 0.3 + math.sin(a * 7 + 4.2) * 0.2)
        pts.append((w / 2 + math.cos(a) * (w / 2 - 2) * r, h / 2 + math.sin(a) * (h / 2 - 2) * r))
    dr.polygon(pts, fill=255)
    return m.filter(ImageFilter.GaussianBlur(9))

def build(tw, th, tx, ty, name, erase=9, lift=0.0):
    left, top = int(tx - tw / 2), int(ty - th / 2)
    region = base.crop((left, top, left + tw, top + th))
    flat = region.filter(ImageFilter.MedianFilter(size=erase))
    flat = Image.blend(flat, flat.filter(ImageFilter.GaussianBlur(2.0)), 0.45)
    if lift:
        arr = np.asarray(flat).astype(np.float32) + lift
        flat = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    mask = organic_mask(tw, th)
    out = base.copy(); out.paste(flat, (left, top), mask)
    out.save(os.path.join(d, name))
    print(name, 'w', tw, 'h', th, 'left', left, 'top', top, 'bottom', top + th, 'aspect %.2f' % (tw / th))
    return out

def preview(img, name):
    pv = img.copy()
    pl = plant.resize((PX1 - PX0, PY1 - PY0), Image.LANCZOS)
    pv.paste(pl, (PX0, PY0), pl)
    ov = Image.new('RGBA', pv.size, (0, 0, 0, 0))
    ImageDraw.Draw(ov).ellipse([836, 616, 1083, 649], fill=(60, 46, 20, 46))
    ov = ov.filter(ImageFilter.GaussianBlur(6))
    pv = Image.alpha_composite(pv.convert('RGBA'), ov).convert('RGB')
    pv.crop((560, 380, 1360, 800)).resize((1200, 630), Image.LANCZOS).save(os.path.join(d, name))

for tw, th, ty, lift, tag in [(340, 250, 618, 4, 'v16a'), (380, 270, 622, 2, 'v16b')]:
    img = build(tw, th, 966, ty, '59_草塘_草地圆圈_%s.png' % tag, erase=9, lift=lift)
    preview(img, '59_草塘_草地圆圈_%s_预览.png' % tag)
