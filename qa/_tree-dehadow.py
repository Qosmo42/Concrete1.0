# -*- coding: utf-8 -*-
"""去掉树木花园地面上的投影：只抬亮“明显比周围暗”的草地像素，保留水彩纹理与树干"""
import sys
import numpy as np
import cv2
from PIL import Image

src = sys.argv[1]
dst = sys.argv[2]

im = Image.open(src).convert("RGB")
a = np.asarray(im).astype(np.float32)
h, w, _ = a.shape

lab = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
L = lab[:, :, 0]

# 只处理地面：树冠与树干都在 0.24h 以上
ground = np.zeros((h, w), np.float32)
ground[int(h * 0.235):, :] = 1.0

# “周围亮草地”的亮度：先大核膨胀再模糊，避开暗块
k = max(31, int(w / 34) | 1)
Lmax = cv2.dilate(L, np.ones((k, k), np.uint8))
Lbase = cv2.GaussianBlur(Lmax, (0, 0), sigmaX=k / 2.2)

# 明显偏暗、且不是树干/花（树干亮度 <175，粉色花饱和度很高）
hsv = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
sat = hsv[:, :, 1] / 255.0
not_object = ((L > 175) & (sat < 0.75)).astype(np.float32)
not_object = cv2.GaussianBlur(not_object, (0, 0), 3)

gap = np.clip((Lbase - L) / np.maximum(Lbase, 1), 0, 1)
gap = np.clip((gap - 0.015) / 0.075, 0, 1) * 0.92  # 3.5%~9% 的差距线性抬满
mask = (gap * ground * not_object)

lift = 1.0 + mask * 0.115
out = np.clip(a * lift[:, :, None], 0, 255).astype(np.uint8)

Image.fromarray(out).save(dst, optimize=True)
print(dst, "mask mean", round(float(mask.mean()) * 100, 2), "%", Image.open(dst).size)
