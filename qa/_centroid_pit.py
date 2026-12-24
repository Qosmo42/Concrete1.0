import os
from PIL import Image, ImageFilter
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
src = Image.open(os.path.join(d,'51_草塘_空地_v5b.png')).convert('RGB')
box = (500, 560, 1220, 940)
reg = src.crop(box).resize((720, 380))
a = np.asarray(reg).astype(np.float32)
lum = a.mean(2)
blur = np.asarray(Image.fromarray(a.astype(np.uint8)).filter(ImageFilter.GaussianBlur(28))).astype(np.float32).mean(2)
dev = lum - blur
mask = dev < -3.0   # 比周围暗的“坑”区域
ys, xs = np.nonzero(mask)
print('pixels', len(xs))
if len(xs):
    print('centroid x %.1f y %.1f (in crop 720x380)' % (xs.mean(), ys.mean()))
    print('bbox', xs.min(), xs.max(), ys.min(), ys.max())
# report in source coords
print('centroid source x %.0f y %.0f' % (box[0] + xs.mean(), box[1] + ys.mean()))
