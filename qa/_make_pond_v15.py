import os
from PIL import Image, ImageFilter, ImageDraw
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
base = Image.open(os.path.join(FF, r'app\assets\focus\scene_pond.backup-20261205.webp')).convert('RGB').resize((1920,1080), Image.LANCZOS)
src = Image.open(os.path.join(d, '57_草塘_圆圈_v14a.png')).convert('RGB').resize((1920,1080), Image.LANCZOS)

# v14a 里那块“没有草的草地”的内部（避开它自己那圈立草）
INNER = (700, 568, 1160, 692)     # 460 x 124
patch = src.crop(INNER)

plant = Image.open(os.path.join(FF, r'app\assets\plants\spring\樱花\stage03.webp')).convert('RGBA')
PX0, PY0, PX1, PY1 = 810, 227, 1122, 644

def build(tw, tx, ty, name, soften=0.0):
    s = tw / patch.size[0]
    th = int(patch.size[1] * s)
    p = patch.resize((tw, th), Image.LANCZOS)
    if soften > 0:
        p = Image.blend(p, p.filter(ImageFilter.GaussianBlur(2.2)), soften)
    left, top = int(round(tx - tw / 2)), int(round(ty - th / 2))
    region = base.crop((left, top, left + tw, top + th))
    pa = np.asarray(p).astype(np.float32); ra = np.asarray(region).astype(np.float32)
    ratio = ra.mean((0, 1)) / np.maximum(pa.mean((0, 1)), 1e-3)
    ratio = 1 + (ratio - 1) * 0.7
    p2 = Image.fromarray(np.clip(pa * ratio, 0, 255).astype(np.uint8))
    mask = Image.new('L', (tw, th), 0)
    dr = ImageDraw.Draw(mask)
    dr.ellipse([int(tw * 0.02), int(th * 0.02), tw - int(tw * 0.02), th - int(th * 0.02)], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(max(12, int(tw * 0.075))))
    out = base.copy(); out.paste(p2, (left, top), mask)
    out.save(os.path.join(d, name))
    print(name, 'w', tw, 'h', th, 'left', left, 'top', top, 'bottom', top + th)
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

img = build(345, 966, 626, '58_草塘_草地圆圈_v15a.png', soften=0.35)
preview(img, '58_草塘_草地圆圈_v15a_预览.png')
img2 = build(375, 966, 630, '58_草塘_草地圆圈_v15b.png', soften=0.25)
preview(img2, '58_草塘_草地圆圈_v15b_预览.png')
