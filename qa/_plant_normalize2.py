"""全量重建植物立绘：全部 960×960 WebP，主体底边 99.5%、水平中心 50%。

源 = 备份目录里的原始素材（不二次压缩）；已 960×960 的 webp 直接按字节拷贝。
输出到 plants.new，跑完再整体替换。
"""
import os
import sys
import json
import shutil
import time
from multiprocessing import Pool
from PIL import Image, ImageFilter

BK = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\_backup\plants-20261204"
DST = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\plants.new"
TARGET = 960
BOTTOM = 0.995
QUALITY = 86


def fit_canvas(im):
    w, h = im.size
    scale = TARGET / max(w, h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    if scale > 1.001:
        nw, nh = min(nw, TARGET), min(nh, TARGET)
    resized = im.resize((nw, nh), Image.LANCZOS)
    if scale > 1.001:
        resized = resized.filter(ImageFilter.UnsharpMask(radius=1.1, percent=55, threshold=2))
    canvas = Image.new("RGBA", (TARGET, TARGET), (0, 0, 0, 0))
    canvas.paste(resized, ((TARGET - nw) // 2, 0), resized)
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


def work(rel):
    src = os.path.join(BK, rel)
    stem = os.path.splitext(rel)[0]
    dst = os.path.join(DST, stem + ".webp")
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    try:
        low = rel.lower()
        if low.endswith(".webp"):
            with Image.open(src) as im:
                if im.size == (TARGET, TARGET):
                    shutil.copyfile(src, dst)
                    return ("copy", rel)
                im = im.convert("RGBA")
                out = fit_canvas(im)
        else:
            with Image.open(src) as im:
                out = fit_canvas(im.convert("RGBA"))
        out.save(dst, "WEBP", quality=QUALITY, method=4, alpha_quality=100)
        return ("conv", rel)
    except Exception as exc:  # noqa: BLE001
        return ("fail", rel + " :: " + str(exc))


if __name__ == "__main__":
    if os.path.isdir(DST):
        shutil.rmtree(DST)
    os.makedirs(DST, exist_ok=True)
    rels = []
    for dp, _, fns in os.walk(BK):
        for fn in sorted(fns):
            if fn.lower().endswith((".webp", ".png")):
                rels.append(os.path.relpath(os.path.join(dp, fn), BK))
    print("todo", len(rels), flush=True)
    t0 = time.time()
    stat = {"copy": 0, "conv": 0, "fail": []}
    with Pool(8) as pool:
        for i, (kind, rel) in enumerate(pool.imap_unordered(work, rels, chunksize=4), 1):
            if kind == "fail":
                stat["fail"].append(rel)
            else:
                stat[kind] += 1
            if i % 100 == 0:
                print(i, round(time.time() - t0, 1), "s", flush=True)
    print("copy", stat["copy"], "conv", stat["conv"], "fail", len(stat["fail"]), "in", round(time.time() - t0, 1), "s")
    for f in stat["fail"][:10]:
        print("FAIL", f)
    with open(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\_plant_normalize2_report.json", "w", encoding="utf-8") as fh:
        json.dump(stat, fh, ensure_ascii=False, indent=1)
