# -*- coding: utf-8 -*-
"""把 TomaPlan 当前图鉴中的 163 种植物原始素材，按季节和花草/树木归类。"""
from __future__ import annotations

import csv
import hashlib
import json
import re
import shutil
from datetime import datetime
from pathlib import Path

from PIL import Image

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
DATA = PROJECT / "app" / "data" / "plants.js"
SOURCE_ROOT = Path(r"C:\Users\divin\OneDrive\Desktop\植物库")
TARGET_ROOT = Path(r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材")
IMAGE_EXTS = {".webp", ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".tif", ".tiff"}

SEASON_CN = {"spring": "春", "summer": "夏", "autumn": "秋", "winter": "冬", "special": "特殊"}
TYPE_CN = {"flower": "花草", "tree": "树木"}
# 图鉴名字与旧素材文件名不一致的已知别名。
ALIASES = {"樱桃蛋糕花": "樱桃蛋糕树"}


def norm_stem(stem: str) -> str:
    return stem.replace("\u3000", "").strip()


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def image_info(path: Path) -> dict:
    with Image.open(path) as im:
        return {"width": im.width, "height": im.height, "mode": im.mode, "format": im.format}


text = DATA.read_text(encoding="utf-8")
plants = []
for m in re.finditer(
    r'\{ id: "([^"]+)", name: "([^"]+)", season: "([^"]+)", type: "([^"]+)".*?art: "([^"]+)" \}',
    text,
):
    plants.append(
        {
            "id": m.group(1),
            "name": m.group(2),
            "season": m.group(3),
            "type": m.group(4),
            "art": m.group(5),
        }
    )

index: dict[str, list[Path]] = {}
for p in SOURCE_ROOT.rglob("*"):
    if p.is_file() and p.suffix.lower() in IMAGE_EXTS:
        index.setdefault(norm_stem(p.stem), []).append(p)

assert len(plants) == 163, f"图鉴应为 163 种，实际 {len(plants)}"
assert not TARGET_ROOT.exists(), f"目标目录已存在，拒绝覆盖：{TARGET_ROOT}"
TARGET_ROOT.mkdir(parents=True)

rows = []
missing = []
duplicate_sources = []
used_names = set()
for order, plant in enumerate(plants, 1):
    season_cn = SEASON_CN[plant["season"]]
    type_cn = TYPE_CN[plant["type"]]
    category = f"特殊{type_cn}" if season_cn == "特殊" else f"{season_cn}天{type_cn}"
    art_stem = norm_stem(Path(plant["art"]).stem)
    lookup = art_stem
    candidates = index.get(lookup, [])
    if not candidates and lookup in ALIASES:
        lookup = ALIASES[lookup]
        candidates = index.get(lookup, [])
    if not candidates:
        missing.append(plant)
        continue

    # 旧库同名图优先取已经按季节/类别分好的目录；否则取像素面积最大的版本。
    preferred = [p for p in candidates if p.parent.name == category]
    pool = preferred or candidates
    if len(pool) > 1:
        pool = sorted(
            pool,
            key=lambda p: (lambda info: info["width"] * info["height"])(image_info(p)),
            reverse=True,
        )
    source = pool[0]
    if len(candidates) > 1:
        duplicate_sources.append(
            {
                "name": plant["name"],
                "chosen": str(source),
                "candidates": [str(p) for p in candidates],
            }
        )

    dims = image_info(source)
    out_name = f"{plant['name']}{source.suffix.lower()}"
    out_path = TARGET_ROOT / category / out_name
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if out_name in used_names:
        raise RuntimeError(f"输出同名冲突：{out_name}")
    used_names.add(out_name)
    shutil.copy2(source, out_path)
    target_hash = sha256(out_path)
    assert target_hash == sha256(source), f"复制后哈希不一致：{source}"

    rows.append(
        {
            "序号": order,
            "id": plant["id"],
            "植物名": plant["name"],
            "季节": season_cn,
            "类别": type_cn,
            "分类文件夹": category,
            "文件名": out_name,
            "宽": dims["width"],
            "高": dims["height"],
            "模式": dims["mode"],
            "格式": dims["format"],
            "字节": out_path.stat().st_size,
            "来源": str(source.relative_to(SOURCE_ROOT)),
            "SHA256": target_hash,
        }
    )

if missing:
    raise RuntimeError(f"有 {len(missing)} 种植物找不到原始素材：{missing}")

# 清单按图鉴顺序，便于直接对照 app/data/plants.js。
with (TARGET_ROOT / "素材清单.csv").open("w", encoding="utf-8-sig", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    writer.writeheader()
    writer.writerows(rows)

counts: dict[str, int] = {}
for category in sorted({r["分类文件夹"] for r in rows}):
    counts[category] = sum(1 for r in rows if r["分类文件夹"] == category)

widths = sorted({(r["宽"], r["高"]) for r in rows})
min_side = min(min(r["宽"], r["高"]) for r in rows)
max_side = max(max(r["宽"], r["高"]) for r in rows)

readme = f"""# TomaPlan 植物原始素材总库

整理时间：{datetime.now().strftime('%Y-%m-%d %H:%M')}
植物总数：**{len(rows)} 种**（与 `app/data/plants.js` 的图鉴数量一致）

## 目录结构

- `春天花草`、`春天树木`
- `夏天花草`、`夏天树木`
- `秋天花草`、`秋天树木`
- `冬天花草`、`冬天树木`
- `特殊花草`、`特殊树木`（游戏中的节庆 / 挑战植物，原数据没有春夏季属性，单独归类）

## 说明

- 全部文件都是从 `OneDrive\\Desktop\\植物库` 复制的**原始字节**，未缩放、未转码、未裁切、未重新压缩。
- 文件名统一使用图鉴中的植物名；极少数旧库文件名有空格或历史命名差异，已在 `素材清单.csv` 中保留原始来源。
- 特殊类没有硬塞进四季，避免把节庆植物错标成某个季节。
- `素材清单.csv` 包含每张图的图鉴 id、季节、类别、尺寸、字节数、原始来源和 SHA-256。
"""

(TARGET_ROOT / "README.md").write_text(readme, encoding="utf-8")

summary = {
    "ok": len(rows) == 163 and not missing,
    "generatedAt": datetime.now().isoformat(timespec="seconds"),
    "sourceRoot": str(SOURCE_ROOT),
    "targetRoot": str(TARGET_ROOT),
    "total": len(rows),
    "counts": counts,
    "sizeBytes": sum(r["字节"] for r in rows),
    "minSide": min_side,
    "maxSide": max_side,
    "distinctDimensions": len(widths),
    "dimensions": [f"{w}x{h}" for w, h in widths],
    "duplicateSources": duplicate_sources,
    "missing": missing,
}
(PROJECT / "qa" / "r83-plant-original-organize.json").write_text(
    json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
)
print(json.dumps(summary, ensure_ascii=False, indent=2))
