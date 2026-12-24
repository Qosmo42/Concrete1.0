import os
from PIL import Image, ImageFilter, ImageDraw
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
base = Image.open(os.path.join(FF, r'app\assets\focus\scene_pond.backup-20261205.webp')).convert('RGB').resize((1920,1080), Image.LANCZOS)
src = Image.open(os.path.join(d, '57_草塘_圆圈_v14a.png')).convert('RGB').resize((1920,1080), Image.LANCZOS)
plant = Image.open(os.path.join(FF, r'app\assets\plants\spring\樱花\stage03.webp')).convert('RGBA')
PX0, PY0, PX1, PY1 = 810, 227, 1122, 644

INNER = (706, 574, 1154, 690)   # 只取没有草叶的内部
inner = src.crop(INNER)

def build(tw, th, tx, ty, name, feather=0.14):
    p = inner.resize((tw, th), Image.LANCZOS)
    left, top = int(tx - tw / 2), int(ty - th / 2)
    region = base.crop((left, top, left + tw, top + th))
    pa = np.asarray(p).astype(np.float32); ra = np.asarray(region).astype(np.float32)
    ratio = ra.mean((0, 1)) / np.maximum(pa.mean((0, 1)), 1e-3)
    ratio = 1 + (ratio - 1) * 0.75
    p2 = Image.fromarray(np.clip(pa * ratio, 0, 255).astype(np.uint8))
    mask = Image.new('L', (tw, th), 0)
    dr = ImageDraw.Draw(mask)
    dr.ellipse([int(tw * feather / 2), int(th * feather / 2), tw - int(tw * feather / 2), th - int(th * feather / 2)], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(int(tw * 0.06)))
    out = base.copy(); out.paste(p2, (left, top), mask)
    out.save(os.path.join(d, name))
    print(name, 'w', tw, 'h', th, 'top', top, 'bottom', top + th)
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

img = build(340, 210, 966, 636, '61_草塘_草地圆圈_v18a.png')
preview(img, '61_草塘_草地圆圈_v18a_预览.png')
