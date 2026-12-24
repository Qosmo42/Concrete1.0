# -*- coding: utf-8 -*-
"""树木花园去地面投影：把树/亭根部的阴影椭圆换成同一水平高度的干净草皮（羽化拼接）"""
import sys
import numpy as np
import cv2
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
a = np.asarray(im).astype(np.float32)
h, w, _ = a.shape

# (中心x, 中心y, 半径x, 半径y, 干净草皮的横向偏移量)
spots = [
    (0.085, 0.330, 0.108, 0.052, 0.300),
    (0.285, 0.350, 0.090, 0.042, 0.230),
    (0.865, 0.318, 0.125, 0.058, -0.330),
]

out = a.copy()
for (cx, cy, rx, ry, dx) in spots:
    m = np.zeros((h, w), np.float32)
    cv2.ellipse(m, (int(w * cx), int(h * cy)), (int(w * rx), int(h * ry)), 0, 0, 360, 1.0, -1)
    m = cv2.GaussianBlur(m, (0, 0), 22)
    m = np.clip(m * 1.35, 0, 1)

    shift = int(w * dx)
    ys, xs = np.nonzero(m > 0.01)
    srcx = np.clip(xs + shift, 0, w - 1)
    out[ys, xs] = out[ys, xs] * (1 - m[ys, xs, None]) + a[ys, srcx] * m[ys, xs, None]

res = np.clip(out, 0, 255).astype(np.uint8)
Image.fromarray(res).save(dst, optimize=True)
print(dst, "patched")

