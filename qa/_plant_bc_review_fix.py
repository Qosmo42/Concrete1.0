# -*- coding: utf-8 -*-
"""B/C 复核：高度下降是否等于视觉变小？
结论以“宽度 + alpha 覆盖面积”为准；形状变宽/变扁的不改。
只对大王花 stage03 做轻度放大。
"""
from PIL import Image
from pathlib import Path
import csv

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
ROOT = PROJECT / "app" / "assets" / "plants"
BEFORE = PROJECT / "qa" / "plant-size-backup-20261207-bc"
OUT = PROJECT / "qa" / "plant-size-audit-20261207"
ALPHA = 16
CANVAS = 960
MAX_W = 864


def load(p):
    with Image.open(p) as im:
        return im.convert("RGBA")


def bbox_of(im):
    a = im.getchannel("A").point(lambda v: 255 if v >= ALPHA else 0)
    return a.getbbox() or (0, 0, im.width, im.height), a


def measure(p):
    im = load(p)
    b, a = bbox_of(im)
    alpha_area = sum(1 for v in a.getdata() if v) / (im.width * im.height)
    return {
        "h": (b[3] - b[1]) / im.height,
        "w": (b[2] - b[0]) / im.width,
        "bottom": (im.height - b[3]) / im.height,
        "cx": ((b[0] + b[2]) / 2) / im.width,
        "alpha": alpha_area,
        "bbox": b,
    }


def render_scaled(src, target_h, bottom_px):
    b, _ = bbox_of(src)
    crop = src.crop(b)
    scale = target_h / crop.height
    if crop.width * scale > MAX_W:
        scale = MAX_W / crop.width
    nw, nh = max(1, round(crop.width * scale)), max(1, round(crop.height * scale))
    crop = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.alpha_composite(crop, (round((CANVAS - nw) / 2), round(CANVAS - bottom_px - nh)))
    return canvas


configs = [
    {
        "name": "槲寄生花环", "rel": "winter/槲寄生花环", "from": "stage03", "to": "stage04",
        "verdict": "变宽变扁，非缩小",
        "reason": "宽度 +19.9%，alpha 覆盖面积仅 -3.6%；高度下降是圆环变成扁环",
        "action": "不改",
    },
    {
        "name": "太空树", "rel": "special/太空树", "from": "stage03", "to": "stage04",
        "verdict": "变宽、覆盖面积翻倍",
        "reason": "宽度 +35.6%，alpha 覆盖面积 +123.1%；高度下降是星球裂成两半",
        "action": "不改",
    },
    {
        "name": "台湾扶桑", "rel": "spring/台湾扶桑", "from": "stage06", "to": "stage07",
        "verdict": "花瓣更满，非缩小",
        "reason": "宽度 +1.7%，alpha 覆盖面积 +4.4%；只是花朵形态变化",
        "action": "不改",
    },
    {
        "name": "大王花", "rel": "summer/大王花", "from": "stage02", "to": "stage03",
        "verdict": "花冠变窄，轻度放大",
        "reason": "高度 -13.8%、宽度 -15.0%，但 alpha 覆盖面积 +10.8%；为保持花冠不小于前阶段，放大到约 39.8%",
        "action": "已修",
    },
]

rows = []
fix_rows = []
for c in configs:
    rel, s_from, s_to = c["rel"], c["from"], c["to"]
    # 复核用 B/C 前的备份，保证可复跑
    p_from = BEFORE / rel / f"{s_from}.webp"
    p_to = BEFORE / rel / f"{s_to}.webp"
    a, b = measure(p_from), measure(p_to)
    dh = (b["h"] - a["h"]) / a["h"] * 100
    dw = (b["w"] - a["w"]) / a["w"] * 100
    da = (b["alpha"] - a["alpha"]) / a["alpha"] * 100
    row = {
        "plant": rel, "name": c["name"], "pair": f"{s_from}->{s_to}",
        "from_h": round(a["h"] * 100, 1), "to_h": round(b["h"] * 100, 1),
        "h_change": round(dh, 1),
        "from_w": round(a["w"] * 100, 1), "to_w": round(b["w"] * 100, 1),
        "w_change": round(dw, 1),
        "from_alpha": round(a["alpha"] * 100, 1), "to_alpha": round(b["alpha"] * 100, 1),
        "alpha_change": round(da, 1),
        "verdict": c["verdict"], "reason": c["reason"], "action": c["action"],
        "after_fix_h": "", "after_fix_alpha": "",
    }

    if c["name"] == "大王花":
        p2 = ROOT / rel / "stage02.webp"
        p3 = ROOT / rel / "stage03.webp"
        # 每次都从备份恢复后再跑，保证幂等
        p3.write_bytes((BEFORE / rel / "stage03.webp").read_bytes())
        m2, m3 = measure(p2), measure(p3)
        target = max(m2["h"] + 0.015, m3["h"])
        bottom_px = round(CANVAS - m2["bbox"][3])
        new = render_scaled(load(p3), round(target * CANVAS), bottom_px)
        new.save(p3, "WEBP", lossless=True, method=6)
        m_new = measure(p3)
        row["after_fix_h"] = round(m_new["h"] * 100, 2)
        row["after_fix_alpha"] = round(m_new["alpha"] * 100, 2)
        fix_rows.append({
            "plant": rel, "name": c["name"], "stage": "stage03",
            "before_h": round(m3["h"] * 100, 2), "after_h": round(m_new["h"] * 100, 2),
            "before_w": round(m3["w"] * 100, 2), "after_w": round(m_new["w"] * 100, 2),
            "before_alpha": round(m3["alpha"] * 100, 2), "after_alpha": round(m_new["alpha"] * 100, 2),
            "before_bottom": round(m3["bottom"] * 100, 2), "after_bottom": round(m_new["bottom"] * 100, 2),
            "target_h": round(target * 100, 2),
        })

    rows.append(row)

with (OUT / "bc-visual-review.csv").open("w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
with (OUT / "bc-fix-applied.csv").open("w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(fix_rows[0].keys()))
    w.writeheader()
    w.writerows(fix_rows)

for r in rows:
    print(r)
print("fixed:", fix_rows)
