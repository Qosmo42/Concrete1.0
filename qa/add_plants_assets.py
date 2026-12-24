# -*- coding: utf-8 -*-
from PIL import Image, ImageFilter
import os

ROOT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
SRC = r"C:\Users\divin\OneDrive\Desktop\植物库\新植物 II"
ITEMS = [
    ("春之橡树.webp", "spring", "春之橡树.webp", "tree"),
    ("夏之橡树.webp", "summer", "夏之橡树.webp", "tree"),
    ("秋之橡树.webp", "autumn", "秋之橡树.webp", "tree"),
    ("冬之橡树.webp", "winter", "冬之橡树.webp", "tree"),
    ("大花葱.webp", "summer", "大花葱.webp", "flower"),
    ("山梅花.webp", "spring", "山梅花.webp", "flower"),
    ("红蘑菇.webp", "summer", "红蘑菇.webp", "flower"),
    ("水杉.webp", "autumn", "水杉.webp", "tree"),
    ("夜星花.webp", "summer", "夜星花.webp", "flower"),
    ("鹿角蕨.webp", "winter", "鹿角蕨.webp", "tree"),
    ("木棉.webp", "winter", "木棉.webp", "tree"),
]

CANVAS = 256
MAX_SIDE = 232
BOTTOM = 248

def clean_alpha(im):
    im = im.convert("RGBA")
    a = im.getchannel("A")
    a = a.point(lambda v: 0 if v < 8 else (255 if v >= 247 else v))
    im.putalpha(a)
    return im

for src_name, season, dst_name, kind in ITEMS:
    src_path = os.path.join(SRC, src_name)
    dst_dir = os.path.join(ROOT, "app", "assets", "plants", season)
    os.makedirs(dst_dir, exist_ok=True)
    dst_path = os.path.join(dst_dir, dst_name)

    im = clean_alpha(Image.open(src_path))
    box = im.getchannel("A").getbbox()
    if not box:
        raise RuntimeError("empty alpha: " + src_name)
    cropped = im.crop(box)
    w, h = cropped.size
    scale = MAX_SIDE / max(w, h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    rgb = resized.convert("RGB").filter(
        ImageFilter.UnsharpMask(radius=1.0, percent=48, threshold=3)
    )
    resized = Image.merge("RGBA", (*rgb.split(), resized.getchannel("A")))

    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    x = (CANVAS - nw) // 2
    y = BOTTOM - nh
    if y < 0:
        y = 0
    canvas.alpha_composite(resized, (x, y))
    canvas.save(dst_path, "WEBP", lossless=True, method=6)

    out = Image.open(dst_path).convert("RGBA")
    ob = out.getchannel("A").getbbox()
    print(
        f"{dst_name}: src={Image.open(src_path).size} crop={cropped.size} "
        f"out_bbox={ob} size={out.size} bytes={os.path.getsize(dst_path)} kind={kind}"
    )
