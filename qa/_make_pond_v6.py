import os
from PIL import Image, ImageFilter, ImageChops
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
base = Image.open(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus\scene_pond.backup-20261205.webp').convert('RGB').resize((1920,1080), Image.LANCZOS)

src = Image.open(os.path.join(d,'51_草塘_空地_v5b.png')).convert('RGB')
scale = 1920/2047.0
# patch bbox in 2047x1152 space (from visual inspection)
box = (566, 626, 1152, 886)
patch = src.crop(box)
pw, ph = patch.size
# scale of generated -> base coords already same ratio because we resized by scale
patch = patch.resize((int(pw*scale), int(ph*scale)), Image.LANCZOS)

target_w = int(1920*0.19)         # 19% width
target_h = int(patch.size[1] * target_w / patch.size[0])
patch = patch.resize((target_w, target_h), Image.LANCZOS)

cx, cy = 960, int(1080*0.55)
left = cx - target_w//2
top = cy - target_h//2

# --- color match patch to local base ---
region = base.crop((left, top, left+target_w, top+target_h))
pa = np.asarray(patch).astype(np.float32)
ra = np.asarray(region).astype(np.float32)
# match per-channel mean only, keep texture
pa2 = pa * (ra.mean((0,1))/np.maximum(pa.mean((0,1)),1e-3))
pa2 = np.clip(pa2,0,255)
patch2 = Image.fromarray(pa2.astype(np.uint8))

# --- feathered elliptical mask ---
mask = Image.new('L', (target_w, target_h), 0)
from PIL import ImageDraw
dr = ImageDraw.Draw(mask)
inset_x = int(target_w*0.10); inset_y = int(target_h*0.14)
dr.ellipse([inset_x, inset_y, target_w-inset_x, target_h-inset_y], fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(max(6, int(target_w*0.055))))

out = base.copy()
out.paste(patch2, (left, top), mask)
out.save(os.path.join(d, '53_草塘_空地_合成_v6.png'))
print('patch', target_w, target_h, 'at', left, top, 'W %.1f%%'%(target_w/19.2))

# side-by-side preview at small size
prev = Image.new('RGB', (1920, 540), 'white')
prev.paste(base.resize((960,540)), (0,0))
prev.paste(out.resize((960,540)), (960,0))
prev.save(os.path.join(d, '53_对比_v6.png'))
