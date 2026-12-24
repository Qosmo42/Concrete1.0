"""把四张场景图里的“坑”（光池中心）统一裁到画面垂直 46.5% 处。

做法：先缩放到 1920×1080，再从顶部裁掉 d，使光池落到目标高度，
最后按 16:9 从左右对称裁掉多余宽度并缩回 1920×1080。
"""
import os
from PIL import Image

OUT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus"
SRC = {
    "scene_meadow.webp": (os.path.join(OUT, "scene_meadow.webp"), 0.575),
    "scene_pond.webp": (os.path.join(OUT, "scene_pond.webp"), 0.552),
    "scene_underwater.webp": (r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景\极简版\C3c_海底蓝_光池上移.png", 0.557),
    "scene_snow.webp": (os.path.join(OUT, "scene_snow.webp"), 0.589),
}
TARGET = 0.465
W, H = 1920, 1080

for name, (src, pit) in SRC.items():
    im = Image.open(src).convert("RGB")
    if im.size != (W, H):
        im = im.resize((W, H), Image.LANCZOS)
    d = (pit - TARGET) / (1 - TARGET)
    d = max(0.0, min(0.6, d))
    nh = round(H * (1 - d))
    nw = round(nh * 16 / 9)
    x0 = (W - nw) // 2
    box = (x0, round(H * d), x0 + nw, round(H * d) + nh)
    out = im.crop(box).resize((W, H), Image.LANCZOS)
    dst = os.path.join(OUT, name)
    out.save(dst, "WEBP", quality=90, method=6)
    print("%-24s pit %.3f -> crop %.3f  out %s %.1fKB" % (name, pit, d, out.size, os.path.getsize(dst) / 1024))
