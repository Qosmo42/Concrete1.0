# -*- coding: utf-8 -*-
"""只读审计：检查 TomaPlan 186 株植物的阶段立绘主体占比、底部基线与水平中心。
不修改任何 app 资源，只输出 CSV / Markdown / 对照图。
"""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import csv
import re
import json
from hashlib import sha256
from collections import defaultdict

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
ROOT = PROJECT / "app" / "assets" / "plants"
OUT = PROJECT / "qa" / "plant-size-audit-20261207"
OUT.mkdir(parents=True, exist_ok=True)

ALPHA_THRESHOLD = 16
FONT_CN = r"C:\Windows\Fonts\msyh.ttc"
FONT_EN = r"C:\Windows\Fonts\arial.ttf"


def stage_num(p: Path) -> int:
    m = re.search(r"stage(\d+)", p.stem)
    return int(m.group(1)) if m else 999


def pct(v):
    return round(v * 100, 2)


def measure(p: Path):
    with Image.open(p) as im:
        im = im.convert("RGBA")
        w, h = im.size
        alpha = im.getchannel("A").point(lambda v: 255 if v >= ALPHA_THRESHOLD else 0)
        bbox = alpha.getbbox() or (0, 0, w, h)
        left, top, right, bottom = bbox
        return {
            "width": w,
            "height": h,
            "bbox": bbox,
            "subject_w": (right - left) / w,
            "subject_h": (bottom - top) / h,
            "bottom_margin": (h - bottom) / h,
            "center_x": ((left + right) / 2) / w,
            "bytes": p.stat().st_size,
            "sha": sha256(p.read_bytes()).hexdigest(),
        }


plants = []
for d in sorted(p for p in ROOT.rglob("*") if p.is_dir()):
    files = sorted(d.glob("stage*.webp"), key=stage_num)
    if not files:
        continue
    rel = d.relative_to(ROOT)
    parts = rel.parts
    season = parts[0] if len(parts) > 1 else ""
    name = parts[-1]
    rows = []
    for p in files:
        m = measure(p)
        rows.append({
            "plant": str(rel).replace("\\", "/"),
            "season": season,
            "name": name,
            "stage": p.stem,
            "stage_num": stage_num(p),
            "path": str(p),
            **m,
        })

    hr = [r["subject_h"] for r in rows]
    bot = [r["bottom_margin"] for r in rows]
    cx = [r["center_x"] for r in rows]

    max_drop = 0.0
    drop_i = 1
    for i in range(1, len(rows)):
        drop = rows[i - 1]["subject_h"] - rows[i]["subject_h"]
        if drop > max_drop:
            max_drop = drop
            drop_i = i

    prev, cur = rows[drop_i - 1], rows[drop_i]
    final_shrink = rows[-1]["subject_h"] - rows[-2]["subject_h"] if len(rows) > 1 else 0.0
    flags = []
    if max_drop > 0.05:
        flags.append("高度骤降")
    if max(bot) - min(bot) > 0.03:
        flags.append("底部跳动")
    if max(cx) - min(cx) > 0.04:
        flags.append("中心偏移")
    if min(hr) < 0.20:
        flags.append("主体过小")

    plants.append({
        "plant": str(rel).replace("\\", "/"),
        "season": season,
        "name": name,
        "n_stages": len(rows),
        "hr_min": min(hr),
        "hr_max": max(hr),
        "hr_range": max(hr) - min(hr),
        "max_drop": max_drop,
        "drop_from": prev["stage"],
        "drop_to": cur["stage"],
        "drop_from_hr": prev["subject_h"],
        "drop_to_hr": cur["subject_h"],
        "drop_from_bottom": prev["bottom_margin"],
        "drop_to_bottom": cur["bottom_margin"],
        "drop_from_cx": prev["center_x"],
        "drop_to_cx": cur["center_x"],
        "bottom_range": max(bot) - min(bot),
        "cx_range": max(cx) - min(cx),
        "final_shrink": final_shrink,
        "flags": " / ".join(flags),
        "rows": rows,
    })

# 跨植物重复：同一张阶段图被多株共用（通常意味着通用占位苗/树）
hash_groups = defaultdict(list)
for p in plants:
    for r in p["rows"]:
        hash_groups[r["sha"]].append((p, r))

shared_groups = []
for digest, items in hash_groups.items():
    plant_names = sorted({p["plant"] for p, _ in items})
    if len(plant_names) < 2:
        continue
    stages = sorted({r["stage"] for _, r in items}, key=lambda s: int(re.search(r"\d+", s).group()))
    shared_groups.append({
        "sha": digest,
        "count": len(plant_names),
        "stages": stages,
        "plants": plant_names,
        "sample": items[0][1]["path"],
    })
shared_groups.sort(key=lambda x: (-x["count"], x["stages"]))

for p in plants:
    p["shared_stages"] = set()
    p["shared_plant_count"] = 0
for g in shared_groups:
    for p in plants:
        if p["plant"] in g["plants"]:
            p["shared_stages"].update(g["stages"])
            p["shared_plant_count"] = max(p["shared_plant_count"], g["count"])
for p in plants:
    p["shared_stages"] = sorted(p["shared_stages"], key=lambda s: int(re.search(r"\d+", s).group()))

# 逐图 CSV
with (OUT / "plant-art-size-audit.csv").open("w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f)
    w.writerow([
        "植物", "季节", "名称", "阶段", "阶段序号", "宽", "高",
        "主体左", "主体上", "主体右", "主体下",
        "主体宽%", "主体高%", "底部留白%", "中心X%", "字节", "文件路径",
    ])
    for p in plants:
        for r in p["rows"]:
            b = r["bbox"]
            w.writerow([
                p["plant"], p["season"], p["name"], r["stage"], r["stage_num"],
                r["width"], r["height"], *b,
                pct(r["subject_w"]), pct(r["subject_h"]), pct(r["bottom_margin"]),
                pct(r["center_x"]), r["bytes"], r["path"],
            ])

# 每株汇总 CSV
summary_cols = [
    "植物", "季节", "名称", "阶段数", "主体高最小%", "主体高最大%", "主体高跨度%",
    "最大骤降%", "骤降前阶段", "骤降后阶段", "骤降前主体高%", "骤降后主体高%",
    "骤降前底部%", "骤降后底部%", "骤降前中心%", "骤降后中心%",
    "底部跨度%", "中心跨度%", "最后阶段缩小%", "共享阶段", "共享植物数", "标记",
]
with (OUT / "plant-art-size-summary.csv").open("w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f)
    w.writerow(summary_cols)
    for p in sorted(plants, key=lambda x: (-x["max_drop"], -x["hr_range"])):
        w.writerow([
            p["plant"], p["season"], p["name"], p["n_stages"],
            pct(p["hr_min"]), pct(p["hr_max"]), pct(p["hr_range"]),
            pct(p["max_drop"]), p["drop_from"], p["drop_to"],
            pct(p["drop_from_hr"]), pct(p["drop_to_hr"]),
            pct(p["drop_from_bottom"]), pct(p["drop_to_bottom"]),
            pct(p["drop_from_cx"]), pct(p["drop_to_cx"]),
            pct(p["bottom_range"]), pct(p["cx_range"]), pct(p["final_shrink"]),
            "/".join(p["shared_stages"]), p["shared_plant_count"],
            p["flags"],
        ])

# 统计
all_rows = [r for p in plants for r in p["rows"]]
dims = sorted({(r["width"], r["height"]) for r in all_rows})
top_drops = sorted(plants, key=lambda x: -x["max_drop"])[:12]
shared_plants = [p for p in plants if p["shared_stages"]]
shared_stage02 = [p for p in plants if "stage02" in p["shared_stages"]]
top_shared_stage02 = [p for p in top_drops if "stage02" in p["shared_stages"]]

# 对照图
def load_font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()

font_title = load_font(FONT_CN, 26)
font_name = load_font(FONT_CN, 18)
font_metric = load_font(FONT_CN, 14)
font_small = load_font(FONT_CN, 12)

cell_w, cell_h = 380, 360
cols, rows_n = 3, 4
margin = 20
header_h = 70
canvas = Image.new("RGB", (cols * cell_w + margin * 2, rows_n * cell_h + margin * 2 + header_h), "#eef2f6")
draw = ImageDraw.Draw(canvas)
draw.text((margin, 18), "TomaPlan 阶段立绘尺寸骤降 Top 12（同一 960×960 画布、同一缩放显示）", font=font_title, fill="#1f2d3d")
draw.text((margin, 48), "所有图均为 960×960；差异主要来自早期阶段共用占位图与主体占比/留白，不是分辨率。", font=font_small, fill="#5b6b7c")

for idx, p in enumerate(top_drops):
    col, row = idx % cols, idx // cols
    x0 = margin + col * cell_w
    y0 = margin + header_h + row * cell_h
    draw.rounded_rectangle([x0 + 4, y0 + 4, x0 + cell_w - 8, y0 + cell_h - 8], radius=12, fill="#ffffff", outline="#d8e0e8", width=1)
    draw.text((x0 + 16, y0 + 12), f"{p['name']}  {p['drop_from']} → {p['drop_to']}", font=font_name, fill="#1f2d3d")
    draw.text((x0 + 16, y0 + 36), f"主体高度 {p['drop_from_hr']*100:.1f}% → {p['drop_to_hr']*100:.1f}%（-{p['max_drop']*100:.1f}%）", font=font_metric, fill="#c0392b")

    prev = next(r for r in p["rows"] if r["stage"] == p["drop_from"])
    cur = next(r for r in p["rows"] if r["stage"] == p["drop_to"])
    thumb = 160
    for j, (r, label) in enumerate([(prev, "前"), (cur, "后")]):
        with Image.open(r["path"]) as im:
            im = im.convert("RGBA").resize((thumb, thumb), Image.Resampling.LANCZOS)
        bg = Image.new("RGBA", (thumb, thumb), "#f7f9fb")
        bg.alpha_composite(im)
        canvas.paste(bg.convert("RGB"), (x0 + 18 + j * 188, y0 + 64))
        draw.text((x0 + 18 + j * 188, y0 + 228), label, font=font_metric, fill="#5b6b7c")
    draw.text((x0 + 176, y0 + 132), "→", font=font_title, fill="#7f8c8d")
    draw.text((x0 + 18, y0 + 254), f"底部留白 {prev['bottom_margin']*100:.1f}% → {cur['bottom_margin']*100:.1f}%", font=font_metric, fill="#34495e")
    draw.text((x0 + 18, y0 + 276), f"中心X {prev['center_x']*100:.1f}% → {cur['center_x']*100:.1f}%", font=font_metric, fill="#34495e")
    draw.text((x0 + 18, y0 + 300), f"整株高跨度 {p['hr_range']*100:.1f}% / 底部跨度 {p['bottom_range']*100:.1f}%", font=font_small, fill="#7f8c8d")
    draw.text((x0 + 18, y0 + 320), f"{p['plant']}  ({p['n_stages']} 段)", font=font_small, fill="#95a5a6")
    if p["shared_stages"]:
        draw.text((x0 + 18, y0 + 338), f"共用阶段：{'/'.join(p['shared_stages'])}（最多 {p['shared_plant_count']} 株）", font=font_small, fill="#c0392b")

canvas.save(OUT / "plant-art-size-top12.jpg", quality=92)

# Markdown 报告
def row_md(p):
    shared_txt = ("/".join(p["shared_stages"]) + f"（{p['shared_plant_count']}株）") if p["shared_stages"] else "-"
    return (
        f"| {p['name']} | {p['plant']} | {p['drop_from']}→{p['drop_to']} | "
        f"{p['drop_from_hr']*100:.1f}% → {p['drop_to_hr']*100:.1f}% | **-{p['max_drop']*100:.1f}%** | "
        f"{p['drop_from_bottom']*100:.1f}% → {p['drop_to_bottom']*100:.1f}% | "
        f"{p['drop_from_cx']*100:.1f}% → {p['drop_to_cx']*100:.1f}% | "
        f"{shared_txt} |"
    )

bottom_sorted = sorted(plants, key=lambda x: -x["bottom_range"])[:8]
cx_sorted = sorted(plants, key=lambda x: -x["cx_range"])[:8]

md = []
md.append("# TomaPlan 阶段立绘尺寸审计（2026-12-07）")
md.append("")
md.append("## 结论")
md.append("")
md.append(f"- 审计范围：**{len(plants)} 株 / {len(all_rows)} 张阶段立绘**。")
md.append(f"- 所有阶段立绘的尺寸都是：**{', '.join(f'{w}×{h}' for w, h in dims)}**。")
md.append("- 因此**不是分辨率不一致**。同一显示框下，960 图和 960 图不会因为像素多少改变大小；视觉差异来自透明留白和主体在画布中的占比。")
md.append(f"- 主体高度在相邻阶段**骤降超过 5%** 的有 **{sum(1 for p in plants if p['max_drop']>0.05)} 株**；超过 8% 的有 **{sum(1 for p in plants if p['max_drop']>0.08)} 株**；超过 15% 的有 **{sum(1 for p in plants if p['max_drop']>0.15)} 株**。")
md.append("- 骤降主要集中在树木类，尤其是 `stage02 → stage03`；这更像阶段图留白/构图不统一，不像正常的“长大”。")
md.append(f"- **更关键的发现：{len(shared_plants)} 株植物至少有 1 个阶段图与其他植物完全同文件；其中 {len(shared_stage02)} 株的 `stage02` 是共用的通用小树占位图。** 也就是说，前一阶段展示的可能不是这株植物，而是别的树的通用苗，切到真实阶段图时自然显得“变小”。")
md.append(f"- 骤降 Top 12 中，有 **{len(top_shared_stage02)} 株**的骤降点正好落在共用的 `stage02` 上；`繁茂草` 的 `stage02` 甚至是一棵小树，`stage03` 才变成草。")
md.append("")
md.append("## 跨植物共用阶段图")
md.append("")
md.append("| 共用阶段 | 植物数 | 植物 |")
md.append("|---|---|---|")
for g in shared_groups:
    md.append(f"| {'/'.join(g['stages'])} | {g['count']} | {'、'.join(x.split('/')[-1] for x in g['plants'])} |")
md.append("")
md.append("## 骤降最明显的 12 株")
md.append("")
md.append("| 植物 | 路径 | 阶段 | 主体高 | 降幅 | 底部留白 | 中心X | 共用阶段 |")
md.append("|---|---|---|---|---|---|---|---|")
for p in top_drops:
    md.append(row_md(p))
md.append("")
md.append("![Top 12 对照图](plant-art-size-top12.jpg)")
md.append("")
md.append("## 底部基线跳动最大的 8 株")
md.append("")
md.append("| 植物 | 阶段 | 底部留白跨度 | 主体高跨度 |")
md.append("|---|---|---|---|")
for p in bottom_sorted:
    md.append(f"| {p['name']} | {p['plant']} | {p['bottom_range']*100:.1f}% | {p['hr_range']*100:.1f}% |")
md.append("")
md.append("## 水平中心偏移最大的 8 株")
md.append("")
md.append("| 植物 | 阶段 | 中心X跨度 | 主体高跨度 |")
md.append("|---|---|---|---|")
for p in cx_sorted:
    md.append(f"| {p['name']} | {p['plant']} | {p['cx_range']*100:.1f}% | {p['hr_range']*100:.1f}% |")
md.append("")
md.append("## 建议的修法（本次未改任何图）")
md.append("")
md.append("1. **不要只靠 960 化**。960 已经统一，问题在 alpha 主体占比；继续放大像素不会让视觉尺寸一致。")
md.append("2. 以每株为单位，保留 `stage01` 的小苗比例，从 `stage02` 到最后一个生长阶段做**非递减**检查：后一阶段主体高度不应比前一阶段低超过 3%。")
md.append("3. 对发生骤降的阶段，按主体 alpha 包围盒裁切后，统一贴回 **960×960** 画布：水平中心 50%，底部基线约 96%，主体最大高度不超过画布 90%。")
md.append("4. 不要把所有阶段强行拉成同一高度，否则会抹掉“从小长到大”的生长感；只修正那些“后一阶段反而更小”的异常。")
md.append("5. 修完后用同一套脚本复跑，目标：186 株中 `max_drop > 5%` 的数量降到 0，底部跨度控制在 3% 以内。")
md.append("")
md.append("## 文件")
md.append("")
md.append("- `plant-art-size-audit.csv`：1008 张阶段图的逐图数据（主体包围盒、占比、底部、中心）。")
md.append("- `plant-art-size-summary.csv`：186 株逐株汇总，按最大骤降排序。")
md.append("- `plant-art-size-top12.jpg`：骤降最明显的 12 株前后阶段对照图。")
md.append("")
md.append("> 说明：主体包围盒按 alpha ≥ 16 计算，会包含可见阴影/底座；这更接近玩家实际看到的视觉边界。")

(OUT / "plant-art-size-report.md").write_text("\n".join(md), encoding="utf-8")

# 控制台摘要
print(json.dumps({
    "plants": len(plants),
    "stages": len(all_rows),
    "dims": dims,
    "max_drop_gt_5": sum(1 for p in plants if p["max_drop"] > 0.05),
    "max_drop_gt_8": sum(1 for p in plants if p["max_drop"] > 0.08),
    "max_drop_gt_15": sum(1 for p in plants if p["max_drop"] > 0.15),
    "shared_plants": len(shared_plants),
    "shared_stage02": len(shared_stage02),
    "shared_groups": [
        {"stages": g["stages"], "count": g["count"], "plants": g["plants"]}
        for g in shared_groups
    ],
    "top12": [
        {
            "name": p["name"],
            "plant": p["plant"],
            "pair": f"{p['drop_from']}->{p['drop_to']}",
            "drop_pct": round(p["max_drop"] * 100, 1),
            "from_pct": round(p["drop_from_hr"] * 100, 1),
            "to_pct": round(p["drop_to_hr"] * 100, 1),
            "bottom_range_pct": round(p["bottom_range"] * 100, 1),
            "cx_range_pct": round(p["cx_range"] * 100, 1),
            "shared_stages": p["shared_stages"],
            "shared_plant_count": p["shared_plant_count"],
        }
        for p in top_drops
    ],
    "out": str(OUT),
}, ensure_ascii=False, indent=2))
