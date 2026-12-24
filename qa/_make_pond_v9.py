import os
from PIL import Image, ImageFilter, ImageDraw
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
base = Image.open(os.path.join(FF, r'app\assets\focus\scene_pond.backup-20261205.webp')).convert('RGB').resize((1920,1080), Image.LANCZOS)
src = Image.open(os.path.join(d, '51_草塘_空地_v5b.png')).convert('RGB')
scale = 1920/2047.0
patch = src.crop((566, 626, 1152, 886))
pw, ph = patch.size
patch = patch.resize((int(pw*scale), int(ph*scale)), Image.LANCZOS)

plant = Image.open(os.path.join(FF, r'app\assets\plants\spring\樱花\stage03.webp')).convert('RGBA')
# 植物在背景坐标系中的位置（由实机 rect 反算：scene 0.9074 缩放、左右各裁 27、上偏移 22）
PX0, PY0, PX1, PY1 = 810, 227, 1122, 644

def build(frac, cy, name):
    tw = int(1920*frac); th = int(patch.size[1]*tw/patch.size[0])
    p = patch.resize((tw, th), Image.LANCZOS)
    cx = 960
    left, top = cx-tw//2, cy-th//2
    region = base.crop((left, top, left+tw, top+th))
    pa = np.asarray(p).astype(np.float32); ra = np.asarray(region).astype(np.float32)
    ratio = ra.mean((0,1))/np.maximum(pa.mean((0,1)),1e-3)
    ratio = 1 + (ratio-1)*0.62
    p2 = Image.fromarray(np.clip(pa*ratio, 0, 255).astype(np.uint8))
    mask = Image.new('L', (tw, th), 0)
    dr = ImageDraw.Draw(mask)
    dr.ellipse([int(tw*0.09), int(th*0.12), tw-int(tw*0.09), th-int(th*0.12)], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(max(7, int(tw*0.06))))
    out = base.copy()
    out.paste(p2, (left, top), mask)
    out.save(os.path.join(d, name))
    print(name, 'w', tw, 'h', th, 'top', top, 'bottom', top+th, 'W %.1f%% cy %.1f%%' % (tw/19.2, cy/10.8))
    return out

def preview(img, name):
    pv = img.copy()
    pl = plant.resize((PX1-PX0, PY1-PY0), Image.LANCZOS)
    pv.paste(pl, (PX0, PY0), pl)
    # 应用自带的落地阴影椭圆
    ov = Image.new('RGBA', pv.size, (0,0,0,0))
    ImageDraw.Draw(ov).ellipse([836, 616, 1083, 649], fill=(60, 46, 20, 46))
    ov = ov.filter(ImageFilter.GaussianBlur(6))
    pv = Image.alpha_composite(pv.convert('RGBA'), ov).convert('RGB')
    pv.crop((560, 380, 1360, 800)).resize((1200, 630), Image.LANCZOS).save(os.path.join(d, name))
    return pv

for frac, cy, tag in [(0.18, 624, 'v9a'), (0.19, 632, 'v9b')]:
    img = build(frac, cy, '54_草塘_土坑_%s.png' % tag)
    preview(img, '54_草塘_土坑_%s_预览.png' % tag)
