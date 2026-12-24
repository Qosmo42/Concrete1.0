import os
from PIL import Image, ImageFilter, ImageDraw
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
base = Image.open(os.path.join(FF, r'app\assets\focus\scene_pond.backup-20261205.webp')).convert('RGB').resize((1920,1080), Image.LANCZOS)
src = Image.open(os.path.join(d, '51_草塘_空地_v5b.png')).convert('RGB')

BOX = (590, 640, 1140, 870)          # 只框住坑本身
CX_IN, CY_IN = 849 - BOX[0], 733 - BOX[1]   # 坑内容质心在裁片内的位置
patch = src.crop(BOX)

plant = Image.open(os.path.join(FF, r'app\assets\plants\spring\樱花\stage03.webp')).convert('RGBA')
PX0, PY0, PX1, PY1 = 810, 227, 1122, 644

def build(target_w, tx, ty, name):
    s = target_w / patch.size[0]
    tw, th = target_w, int(patch.size[1] * s)
    p = patch.resize((tw, th), Image.LANCZOS)
    left = int(round(tx - CX_IN * s))
    top = int(round(ty - CY_IN * s))
    region = base.crop((left, top, left + tw, top + th))
    pa = np.asarray(p).astype(np.float32); ra = np.asarray(region).astype(np.float32)
    ratio = ra.mean((0, 1)) / np.maximum(pa.mean((0, 1)), 1e-3)
    ratio = 1 + (ratio - 1) * 0.62
    p2 = Image.fromarray(np.clip(pa * ratio, 0, 255).astype(np.uint8))
    mask = Image.new('L', (tw, th), 0)
    dr = ImageDraw.Draw(mask)
    dr.ellipse([int(tw * 0.08), int(th * 0.12), tw - int(tw * 0.08), th - int(th * 0.12)], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(max(7, int(tw * 0.06))))
    out = base.copy(); out.paste(p2, (left, top), mask)
    out.save(os.path.join(d, name))
    print(name, 'w', tw, 'h', th, 'left', left, 'top', top, 'bottom', top + th,
          'content center', tx, ty, 'W %.1f%%' % (tw / 19.2))
    return out

def preview(img, name):
    pv = img.copy()
    pl = plant.resize((PX1 - PX0, PY1 - PY0), Image.LANCZOS)
    pv.paste(pl, (PX0, PY0), pl)
    ov = Image.new('RGBA', pv.size, (0, 0, 0, 0))
    ImageDraw.Draw(ov).ellipse([836, 616, 1083, 649], fill=(60, 46, 20, 46))
    ov = ov.filter(ImageFilter.GaussianBlur(6))
    pv = Image.alpha_composite(pv.convert('RGBA'), ov).convert('RGB')
    pv.crop((560, 400, 1360, 800)).resize((1200, 600), Image.LANCZOS).save(os.path.join(d, name))

for tw, ty, tag in [(345, 628, 'v10a'), (375, 634, 'v10b')]:
    img = build(tw, 966, ty, '54_草塘_土坑_%s.png' % tag)
    preview(img, '54_草塘_土坑_%s_预览.png' % tag)
