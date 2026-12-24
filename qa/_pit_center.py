import numpy as np
from PIL import Image, ImageFilter
base = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus"
names = ["scene_meadow.webp", "scene_pond.webp", "scene_underwater.webp", "scene_snow.webp"]
for n in names:
    im = Image.open(base + "\\" + n).convert("RGB")
    W, H = im.size
    g = np.asarray(im.convert("L"), dtype=np.float32)
    # 去掉顶部 8% 天空区，避免整体亮度干扰
    g2 = g.copy()
    g2[: int(H*0.10), :] = 0
    thr = np.percentile(g2, 99.0)
    ys, xs = np.where(g2 >= thr)
    w = (g2[ys, xs] - thr + 1.0)
    cx = (xs * w).sum() / w.sum() / W
    cy = (ys * w).sum() / w.sum() / H
    thr2 = np.percentile(g2, 95.0)
    ys2, xs2 = np.where(g2 >= thr2)
    w2 = (g2[ys2, xs2] - thr2 + 1.0)
    cx2 = (xs2 * w2).sum() / w2.sum() / W
    cy2 = (ys2 * w2).sum() / w2.sum() / H
    print("%-22s p99 亮斑中心 (%.3f, %.3f)  p95 (%.3f, %.3f)  size=%dx%d" % (n, cx, cy, cx2, cy2, W, H))