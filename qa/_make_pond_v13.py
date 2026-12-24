import os
from PIL import Image, ImageFilter, ImageDraw
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
base = Image.open(os.path.join(FF, r'app\assets\focus\scene_pond.backup-20261205.webp')).convert('RGB').resize((1920,1080), Image.LANCZOS)
src = Image.open(os.path.join(d, '55_草塘_土坑_v12a.png')).convert('RGB').resize((1920,1080), Image.LANCZOS)

PIT = (660, 545, 1210, 730)   # 含四周草边的裁片
CX_IN = 932 - PIT[0]
CY_IN = 635 - PIT[1]
patch = src.crop(PIT)

plant = Image.open(os.path.join(FF, r'app\assets\plants\spring\樱花\stage03.webp')).convert('RGBA')
PX0, PY0, PX1, PY1 = 810, 227, 1122, 644

def build(tw, tx, ty, alpha, name):
    s = tw / patch.size[0]
    th = int(patch.size[1] * s)
    p = patch.resize((tw, th), Image.LANCZOS)
    left, top = int(round(tx - CX_IN * s)), int(round(ty - CY_IN * s))
    region = base.crop((left, top, left + tw, top + th))
    pa = np.asarray(p).astype(np.float32); ra = np.asarray(region).astype(np.float32)
    ratio = ra.mean((0, 1)) / np.maximum(pa.mean((0, 1)), 1e-3)
    ratio = 1 + (ratio - 1) * 0.55
    p2 = np.clip(pa * ratio, 0, 255)
    # 压成“浅坑”：把明暗差只保留一部分
    p2 = ra + (p2 - ra) * alpha
    p2 = Image.fromarray(np.clip(p2, 0, 255).astype(np.uint8))
    mask = Image.new('L', (tw, th), 0)
    dr = ImageDraw.Draw(mask)
    dr.ellipse([int(tw * 0.06), int(th * 0.10), tw - int(tw * 0.06), th - int(th * 0.10)], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(max(10, int(tw * 0.07))))
    out = base.copy(); out.paste(p2, (left, top), mask)
    out.save(os.path.join(d, name))
    print(name, 'w', tw, 'h', th, 'left', left, 'top', top, 'bottom', top + th, 'alpha', alpha)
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

for tw, alpha, tag in [(345, 0.75, 'v13a'), (375, 0.6, 'v13b')]:
    img = build(tw, 966, 627, alpha, '56_草塘_土坑_%s.png' % tag)
    preview(img, '56_草塘_土坑_%s_预览.png' % tag)
