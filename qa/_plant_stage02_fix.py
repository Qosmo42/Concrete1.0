# -*- coding: utf-8 -*-
"""A 方案执行：把 20 株共用的 stage02 通用小树，换成该株自己的真实阶段缩放版。
只改 stage02；椰子树额外把 stage03 从 35.3% 放大到约 42%。不重绘。
"""
from PIL import Image
from pathlib import Path
from hashlib import sha256
from collections import defaultdict
import csv
import re

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
ROOT = PROJECT / "app" / "assets" / "plants"
OUT = PROJECT / "qa" / "plant-size-audit-20261207"
ALPHA_THRESHOLD = 16
CANVAS = 960
MAX_SUBJECT_W = 864  # 90% 画布


def stage_num(p: Path) -> int:
    m = re.search(r"stage(\d+)", p.stem)
    return int(m.group(1)) if m else 999


def load_rgba(p: Path) -> Image.Image:
    with Image.open(p) as im:
        return im.convert("RGBA")


def alpha_bbox(im: Image.Image):
    a = im.getchannel("A").point(lambda v: 255 if v >= ALPHA_THRESHOLD else 0)
    return a.getbbox() or (0, 0, im.width, im.height)


def measure_im(im: Image.Image):
    b = alpha_bbox(im)
    return {
        "bbox": b,
        "subject_h": (b[3] - b[1]) / im.height,
        "bottom": (im.height - b[3]) / im.height,
        "center_x": ((b[0] + b[2]) / 2) / im.width,
    }


def measure_file(p: Path):
    return measure_im(load_rgba(p))


def render_scaled(src: Image.Image, target_h_px: int, bottom_px: int):
    """裁到 alpha 主体，等比缩放到目标高度，水平居中、底部对齐。"""
    b = alpha_bbox(src)
    crop = src.crop(b)
    scale = target_h_px / crop.height
    if crop.width * scale > MAX_SUBJECT_W:
        scale = MAX_SUBJECT_W / crop.width
    nw, nh = max(1, round(crop.width * scale)), max(1, round(crop.height * scale))
    crop = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    x = round((CANVAS - nw) / 2)
    y = round(CANVAS - bottom_px - nh)
    if y < 0:
        y = 0
    canvas.alpha_composite(crop, (x, y))
    return canvas


def save_webp(im: Image.Image, p: Path):
    im.save(p, "WEBP", lossless=True, method=6)


# 先按当前文件计算共用组；后续改动不会影响这份快照
all_files = list(ROOT.rglob("stage*.webp"))
hash_plants = defaultdict(set)
file_hash = {}
for p in all_files:
    h = sha256(p.read_bytes()).hexdigest()
    file_hash[p] = h
    hash_plants[h].add(str(p.parent.relative_to(ROOT)).replace("\\", "/"))

shared = {h: v for h, v in hash_plants.items() if len(v) > 1}

# 找出 stage02 共用的植物
candidates = []
for d in sorted(p for p in ROOT.rglob("*") if p.is_dir()):
    stages = sorted(d.glob("stage*.webp"), key=stage_num)
    if not stages:
        continue
    p2 = next((p for p in stages if p.stem == "stage02"), None)
    if p2 is None:
        continue
    if len(hash_plants[file_hash[p2]]) < 2:
        continue
    candidates.append((d, stages, p2))

print(f"candidates: {len(candidates)}")
records = []
errors = []

for d, stages, p2 in candidates:
    rel = str(d.relative_to(ROOT)).replace("\\", "/")
    name = d.name
    p1 = next((p for p in stages if p.stem == "stage01"), None)
    # 替代阶段：>=03 的第一个“只属于这株”的真实阶段
    rep = None
    for p in stages:
        if stage_num(p) >= 3 and len(hash_plants[file_hash[p]]) == 1:
            rep = p
            break
    if rep is None:
        errors.append((rel, "找不到独有替代阶段"))
        continue

    h1 = measure_file(p1)["subject_h"] if p1 else 0.0
    m2 = measure_file(p2)
    h2 = m2["subject_h"]
    rep_im = load_rgba(rep)
    m3 = measure_im(rep_im)
    h3 = m3["subject_h"]

    rep_action = "keep"
    h3_target = h3
    if h3 < h1 + 0.03:
        h3_target = max(h3, h1 + 0.045)
        rep_action = "upscale"

    # 若替代阶段需要放大，先改它自己
    if rep_action == "upscale":
        rep_bottom_px = round((CANVAS - m3["bbox"][3]))
        # 用原图的底部留白，但最多 2%，避免放大后悬空
        rep_bottom_px = min(rep_bottom_px, round(CANVAS * 0.02))
        new_rep = render_scaled(rep_im, round(h3_target * CANVAS), rep_bottom_px)
        save_webp(new_rep, rep)
        m3_new = measure_im(new_rep)
        h3_eff = m3_new["subject_h"]
    else:
        h3_eff = h3

    target_h2 = max(h1 + 0.015, min(h2, h3_eff * 0.95))
    # stage02 沿用原来的底部留白，保持站位不变
    bottom_px = round(CANVAS - m2["bbox"][3])
    new2 = render_scaled(rep_im, round(target_h2 * CANVAS), bottom_px)
    save_webp(new2, p2)
    m2_new = measure_im(new2)

    records.append({
        "plant": rel,
        "name": name,
        "stage01_h": round(h1 * 100, 2),
        "stage02_before_h": round(h2 * 100, 2),
        "stage02_after_h": round(m2_new["subject_h"] * 100, 2),
        "stage02_bottom_before": round(m2["bottom"] * 100, 2),
        "stage02_bottom_after": round(m2_new["bottom"] * 100, 2),
        "stage02_center_after": round(m2_new["center_x"] * 100, 2),
        "replacement_stage": rep.stem,
        "replacement_before_h": round(h3 * 100, 2),
        "replacement_after_h": round((measure_file(rep)["subject_h"] if rep_action == "upscale" else h3) * 100, 2),
        "replacement_action": rep_action,
        "target_h2": round(target_h2 * 100, 2),
    })
    print(f"{name}: stage02 {h2*100:.1f}% -> {m2_new['subject_h']*100:.1f}% | {rep.stem} {h3*100:.1f}% -> {records[-1]['replacement_after_h']}% ({rep_action})")

# 写执行记录
OUT.mkdir(parents=True, exist_ok=True)
csv_path = OUT / "stage02-fix-applied.csv"
with csv_path.open("w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(records[0].keys()))
    w.writeheader()
    w.writerows(records)

print("records:", len(records))
print("errors:", errors)
print("csv:", csv_path)
