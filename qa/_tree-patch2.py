# -*- coding: utf-8 -*-
"""树木花园去地面投影 v2：椭圆内换成同一高度的干净草皮，并做一次色调对齐，避免“擦白”痕迹"""
import sys
import numpy as np
import cv2
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
a = np.asarray(im).astype(np.float32)
h, w, _ = a.shape

# (中心x, 中心y, 半径x, 半径y, 草皮来源横向偏移)
spots = [
    (0.085, 0.330, 0.110, 0.055, 0.315),
    (0.285, 0.350, 0.092, 0.045, 0.240),
    (0.865, 0.320, 0.125, 0.062, -0.340),
]

out = a.copy()
for (cx, cy, rx, ry, dx) in spots:
    m = np.zeros((h, w), np.float32)
    cv2.ellipse(m, (int(w * cx), int(h * cy)), (int(w * rx), int(h * ry)), 0, 0, 360, 1.0, -1)
    core = m > 0.5
    ring = (cv2.dilate(m, np.ones((61, 61), np.uint8)) > 0.5) & (~core)

    shift = int(w * dx)
    ys, xs = np.nonzero(m > 0.02)
    srcx = np.clip(xs + shift, 0, w - 1)
    patch = a[ys, srcx]

    # 色调对齐：让拼进来的草皮与周围一圈草地的均值一致
    ref = a[ring].mean(axis=0)
    got = patch.mean(axis=0)
    scale = np.clip(ref / np.maximum(got, 1), 0.9, 1.12)

    mf = cv2.GaussianBlur(m, (0, 0), 24)
    mf = np.clip(mf * 1.25, 0, 1)
    mfv = mf[ys, xs, None]
    out[ys, xs] = out[ys, xs] * (1 - mfv) + (patch * scale) * mfv

res = np.clip(out, 0, 255).astype(np.uint8)
Image.fromarray(res).save(dst, optimize=True)
print(dst, "patched")
