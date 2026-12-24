# -*- coding: utf-8 -*-
"""去掉树木花园地面上的投影 v2：
- 基线用更大尺度的“亮草地”估计，只抹局部暗块，不动整体明暗渐变
- 用边缘（树干、亭柱、栅栏）做保护，避免把结构一起提亮
"""
import sys
import numpy as np
import cv2
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
a = np.asarray(im).astype(np.float32)
h, w, _ = a.shape

lab = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
L = lab[:, :, 0]

ground = np.zeros((h, w), np.float32)
ground[int(h * 0.225):, :] = 1.0

k = max(41, int(w / 10) | 1)
Lmax = cv2.dilate(L, np.ones((k, k), np.uint8))
Lbase = cv2.GaussianBlur(Lmax, (0, 0), sigmaX=k / 2.4)

gray = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2GRAY)
edges = cv2.dilate(cv2.Canny(gray, 26, 78), np.ones((9, 9), np.uint8)).astype(np.float32) / 255.0
protect = cv2.GaussianBlur(edges, (0, 0), 2.5)

gap = np.clip((Lbase - L) / np.maximum(Lbase, 1), 0, 1)
gap = np.clip((gap - 0.028) / 0.085, 0, 1) * 0.95
mask = gap * ground * (1 - np.clip(protect, 0, 1) * 0.92)

lift = 1.0 + mask * 0.105
out = np.clip(a * lift[:, :, None], 0, 255).astype(np.uint8)

Image.fromarray(out).save(dst, optimize=True)
print(dst, "lifted area", round(float((mask > 0.05).mean()) * 100, 2), "%", "max lift px", int(mask.max() * 100))
