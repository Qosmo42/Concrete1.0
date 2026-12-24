import os
from PIL import Image, ImageFilter, ImageDraw
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
base = Image.open(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus\scene_pond.backup-20261205.webp').convert('RGB').resize((1920,1080), Image.LANCZOS)
src = Image.open(os.path.join(d,'51_草塘_空地_v5b.png')).convert('RGB')
scale = 1920/2047.0
box = (566, 626, 1152, 886)
patch = src.crop(box)
pw, ph = patch.size
patch = patch.resize((int(pw*scale), int(ph*scale)), Image.LANCZOS)

def build(frac, match_strength, name):
    tw = int(1920*frac); th = int(patch.size[1]*tw/patch.size[0])
    p = patch.resize((tw, th), Image.LANCZOS)
    cx, cy = 960, int(1080*0.55)
    left, top = cx-tw//2, cy-th//2
    region = base.crop((left, top, left+tw, top+th))
    pa = np.asarray(p).astype(np.float32); ra = np.asarray(region).astype(np.float32)
    ratio = ra.mean((0,1))/np.maximum(pa.mean((0,1)),1e-3)
    ratio = 1 + (ratio-1)*match_strength
    pa2 = np.clip(pa*ratio, 0, 255)
    p2 = Image.fromarray(pa2.astype(np.uint8))
    mask = Image.new('L', (tw, th), 0)
    dr = ImageDraw.Draw(mask)
    dr.ellipse([int(tw*0.09), int(th*0.12), tw-int(tw*0.09), th-int(th*0.12)], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(max(7, int(tw*0.06))))
    out = base.copy(); out.paste(p2, (left, top), mask)
    out.save(os.path.join(d, name))
    # full-res crop preview
    out.crop((cx-360, cy-220, cx+360, cy+180)).resize((1080,600), Image.LANCZOS).save(os.path.join(d, name.replace('.png','_crop.png')))
    print(name, tw, th, 'W %.1f%%'%(tw/19.2))

build(0.22, 0.55, '53_草塘_空地_合成_v7.png')
build(0.23, 0.75, '53_草塘_空地_合成_v7b.png')
