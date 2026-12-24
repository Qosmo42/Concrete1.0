# -*- coding: utf-8 -*-
"""去掉树木花园地面投影 v4：三块椭圆软遮罩内，把低于“亮草地”水平的像素按比例提亮（保纹理、保色相）"""
import sys
import numpy as np
import cv2
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
a = np.asarray(im).astype(np.float32)
h, w, _ = a.shape

lab = cv2.cvtColor(a.astype("uint8"), cv2.COLOR_RGB2LAB).astype(np.float32)
L = lab[:, :, 0]

# 树/亭根部阴影所在的椭圆（中心 x,y 半径 rx,ry，均为相对值）
ellipses = [
    (0.075, 0.340, 0.095, 0.055),
    (0.285, 0.352, 0.085, 0.042),
    (0.880, 0.335, 0.105, 0.055),
]

mask = np.zeros((h, w), np.float32)
for (cx, cy, rx, ry) in ellipses:
    cv2.ellipse(mask, (int(w * cx), int(h * cy)), (int(w * rx), int(h * ry)), 0, 0, 360, 1.0, -1)
mask = cv2.GaussianBlur(mask, (0, 0), 26)

gray = cv2.cvtColor(a.astype("uint8"), cv2.COLOR_RGB2GRAY)
edges = cv2.dilate(cv2.Canny(gray, 30, 86), np.ones((11, 11), np.uint8)).astype(np.float32) / 255.0
edges = np.clip(cv2.GaussianBlur(edges, (0, 0), 3) * 1.6, 0, 1)
mask = mask * (1 - edges * 0.95)

region = mask > 0.25
base = float(np.percentile(L[region], 78))
print("base L", round(base, 1), "region mean L", round(float(L[region].mean()), 1))

amount = np.clip((base * 0.985 - L) / (base * 0.085), 0, 1) * mask
out = np.clip(a * (1.0 + amount[:, :, None] * 0.105), 0, 255).astype(np.uint8)
Image.fromarray(out).save(dst, optimize=True)
print(dst, "lifted", round(float((amount > 0.05).mean()) * 100, 2), "%")
