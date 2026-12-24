"""把 app/assets/plants 下所有立绘统一到 960×960 WebP，并对齐底边与水平中心。

- 已有 960×960 的 webp 直接跳过（避免二次压缩）；
- 其余（480/481/483/640、以及所有 png）用 Lanczos 放大 + 轻微锐化后落到 960 画布；
- 统一把主体底边压到画布 95.5% 高度、水平中心对齐 50%；
- png 统一转成同名 .webp，最后删掉 png 原件。
"""
import os
import sys
import json
import shutil
from PIL import Image, ImageFilter

ROOT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\plants"
TARGET = 960
BOTTOM = 0.955
QUALITY = 88
DRY = "--dry" in sys.argv

report = {"skip": [], "converted": [], "failed": []}


def fit_canvas(im):
    w, h = im.size
    scale = TARGET / max(w, h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    if scale > 1.001:
        nw = min(nw, TARGET)
        nh = min(nh, TARGET)
    resized = im.resize((nw, nh), Image.LANCZOS)
    if scale > 1.001:
        resized = resized.filter(ImageFilter.UnsharpMask(radius=1.1, percent=55, threshold=2))
    canvas = Image.new("RGBA", (TARGET, TARGET), (0, 0, 0, 0))
    canvas.paste(resized, ((TARGET - nw) // 2, 0), resized)
    # 底边 / 水平中心对齐
    bbox = canvas.split()[-1].getbbox()
    if bbox:
        x0, y0, x1, y1 = bbox
        dx = round(TARGET / 2 - (x0 + x1) / 2)
        dy = round(TARGET * BOTTOM - y1)
        if dx or dy:
            moved = Image.new("RGBA", (TARGET, TARGET), (0, 0, 0, 0))
            src = canvas.crop((max(0, -dx), max(0, -dy), TARGET - max(0, dx), TARGET - max(0, dy)))
            moved.paste(src, (max(0, dx), max(0, dy)))
            canvas = moved
    return canvas


for dirpath, dirnames, filenames in os.walk(ROOT):
    for fn in sorted(filenames):
        low = fn.lower()
        if not low.endswith((".webp", ".png")):
            continue
        src = os.path.join(dirpath, fn)
        stem = os.path.splitext(fn)[0]
        dst = os.path.join(dirpath, stem + ".webp")
        rel = os.path.relpath(src, ROOT).replace("\\", "/")
        try:
            with Image.open(src) as im:
                size = im.size
                fmt = im.format
                already = size == (TARGET, TARGET) and low.endswith(".webp")
                if already:
                    report["skip"].append(rel)
                    continue
                if DRY:
                    report["converted"].append([rel, size, fmt])
                    continue
                out = fit_canvas(im.convert("RGBA"))
                out.save(dst, "WEBP", quality=QUALITY, method=6, alpha_quality=100)
            if low.endswith(".png") and os.path.abspath(src) != os.path.abspath(dst):
                os.remove(src)
            report["converted"].append([rel, size, fmt])
        except Exception as exc:  # noqa: BLE001
            report["failed"].append([rel, str(exc)])

out = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\_plant_normalize_report.json"
with open(out, "w", encoding="utf-8") as fh:
    json.dump(report, fh, ensure_ascii=False)

print("skip", len(report["skip"]), "converted", len(report["converted"]), "failed", len(report["failed"]))
for item in report["failed"][:5]:
    print("FAIL", item)
if report["converted"]:
    print("sample", report["converted"][:3])
