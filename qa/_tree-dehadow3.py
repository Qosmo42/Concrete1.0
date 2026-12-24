# -*- coding: utf-8 -*-
"""去掉树木花园地面投影 v3：只在三处树/亭根部的小区域里抬亮暗块，不碰整幅画面"""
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
gray = cv2.cvtColor(a.astype("uint8"), cv2.COLOR_RGB2GRAY)
edges = cv2.dilate(cv2.Canny(gray, 26, 78), np.ones((9, 9), np.uint8)).astype(np.float32) / 255.0
protect = np.clip(cv2.GaussianBlur(edges, (0, 0), 2.2) * 1.4, 0, 1)

zones = [(0.00, 0.205, 0.245, 0.40), (0.185, 0.345, 0.25, 0.40), (0.795, 1.00, 0.235, 0.40)]
total = np.zeros((h, w), np.float32)

for (x0, x1, y0, y1) in zones:
    X0, X1 = int(w * x0), int(w * x1)
    Y0, Y1 = int(h * y0), int(h * y1)
    sub = L[Y0:Y1, X0:X1]
    k = max(15, (X1 - X0) // 9 | 1)
    base = cv2.GaussianBlur(cv2.dilate(sub, np.ones((k, k), np.uint8)), (0, 0), k / 2.0)
    gap = np.clip((base - sub) / np.maximum(base, 1), 0, 1)
    m = np.clip((gap - 0.02) / 0.07, 0, 1) * (1 - protect[Y0:Y1, X0:X1] * 0.95)
    total[Y0:Y1, X0:X1] = np.maximum(total[Y0:Y1, X0:X1], m)

total = cv2.GaussianBlur(total, (0, 0), 1.2)
lift = 1.0 + total * 0.13
out = np.clip(a * lift[:, :, None], 0, 255).astype(np.uint8)
Image.fromarray(out).save(dst, optimize=True)
print(dst, "lifted", round(float((total > 0.05).mean()) * 100, 2), "%")
