import os
from PIL import Image, ImageFilter
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
src = Image.open(os.path.join(d,'51_草塘_空地_v5b.png')).convert('RGB')
box = (560, 620, 1180, 900)
reg = src.crop(box)
a = np.asarray(reg).astype(np.float32)
blur = np.asarray(reg.filter(ImageFilter.GaussianBlur(30))).astype(np.float32)
dev = (a - blur).mean(2)
for th in (-6, -8, -10):
    m = dev < th
    ys, xs = np.nonzero(m)
    # 只取靠近中心的连通主体：限制在中间 80%
    keep = (xs > reg.size[0]*0.08) & (xs < reg.size[0]*0.92)
    xs, ys = xs[keep], ys[keep]
    if len(xs) == 0:
        print(th, 'none'); continue
    print('th', th, 'n', len(xs), 'centroid', round(xs.mean()+box[0]), round(ys.mean()+box[1]),
          'bbox x', xs.min()+box[0], xs.max()+box[0], 'y', ys.min()+box[1], ys.max()+box[1])
