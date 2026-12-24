# -*- coding: utf-8 -*-
"""把特殊花草/树木移动到以挑战名命名的子文件夹，并同步清单与说明。"""
from __future__ import annotations

import csv
import json
import shutil
from collections import Counter, defaultdict
from pathlib import Path

PROJECT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
ROOT = Path(r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材")
MAP_PATH = PROJECT / "qa" / "r83-special-challenge-map.json"
REPORT_PATH = PROJECT / "qa" / "r83-special-challenge-organize.json"
CSV_PATH = ROOT / "素材清单.csv"

rows = json.loads(MAP_PATH.read_text(encoding="utf-8"))
assert len(rows) == 53, f"特殊植物应为 53 种，实际 {len(rows)}"
assert all(len(r["challenges"]) == 1 for r in rows), "存在多种挑战来源，不能唯一归组"

type_dir = {"flower": "特殊花草", "tree": "特殊树木"}
moved = []
for item in rows:
    base = ROOT / type_dir[item["type"]]
    matches = [p for p in base.glob(f"{item['name']}.*") if p.is_file() and p.parent == base]
    if len(matches) != 1:
        raise RuntimeError(f"{item['name']} 在 {base} 下找到 {len(matches)} 个文件，不能唯一移动")
    source = matches[0]
    challenge = item["challenges"][0]
    target_dir = base / challenge
    target_dir.mkdir(exist_ok=True)
    target = target_dir / source.name
    if target.exists():
        raise RuntimeError(f"目标已存在，拒绝覆盖：{target}")
    shutil.move(str(source), str(target))
    moved.append(
        {
            "name": item["name"],
            "type": item["type"],
            "challenge": challenge,
            "source": str(source.relative_to(ROOT)),
            "target": str(target.relative_to(ROOT)),
        }
    )

# 更新清单：补挑战来源，并把分类文件夹改成实际路径。
with CSV_PATH.open(encoding="utf-8-sig", newline="") as f:
    csv_rows = list(csv.DictReader(f))
    old_fields = list(csv_rows[0].keys())

by_id = {r["id"]: r["challenges"][0] for r in rows}
new_fields = list(old_fields)
new_fields.insert(new_fields.index("类别") + 1, "挑战来源")
new_fields.insert(new_fields.index("文件名") + 1, "目标相对路径")
for row in csv_rows:
    challenge = by_id.get(row["id"], "")
    row["挑战来源"] = challenge
    if challenge:
        row["分类文件夹"] = f"{row['分类文件夹']}\\{challenge}"
    row["目标相对路径"] = f"{row['分类文件夹']}\\{row['文件名']}"
with CSV_PATH.open("w", encoding="utf-8-sig", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=new_fields)
    writer.writeheader()
    writer.writerows(csv_rows)

counts = defaultdict(lambda: {"花": 0, "树": 0})
for item in rows:
    counts[item["challenges"][0]]["花" if item["type"] == "flower" else "树"] += 1

challenge_order = [
    "段位赛",
    "集齐七色花瓣",
    "图鉴收集家",
    "夜猫子学习",
    "钱多多",
    "累计专注",
    "早起之鸟",
    "万圣节",
    "地球日",
    "中秋节",
    "圣诞节",
    "月专注，月幸运",
    "朝朝暮暮 周而复始",
]
assert set(challenge_order) == set(counts.keys())

lines = [
    "# TomaPlan 植物原始素材总库",
    "",
    "整理时间：2026-12-02",
    "植物总数：**163 种**（与 `app/data/plants.js` 的图鉴数量一致）",
    "",
    "## 目录结构",
    "",
    "- `春天花草`、`春天树木`",
    "- `夏天花草`、`夏天树木`",
    "- `秋天花草`、`秋天树木`",
    "- `冬天花草`、`冬天树木`",
    "- `特殊花草`、`特殊树木`（各自再按挑战来源分文件夹）",
    "",
    "## 特殊植物的挑战文件夹",
    "",
    "特殊花草共 16 种、特殊树木共 37 种，全部按挑战奖励来源归入 13 个挑战名：",
    "",
    "| 挑战 | 花草 | 树木 | 合计 |",
    "|---|---:|---:|---:|",
]
for name in challenge_order:
    c = counts[name]
    total = c["花"] + c["树"]
    lines.append(f"| {name} | {c['花']} | {c['树']} | {total} |")
lines += [
    "",
    "## 说明",
    "",
    "- 全部文件都是从 `OneDrive\\Desktop\\植物库` 复制的**原始字节**，未缩放、未转码、未裁切、未重新压缩。",
    "- 文件名统一使用图鉴中的植物名；极少数旧库文件名有空格或历史命名差异，已在 `素材清单.csv` 中保留原始来源。",
    "- 特殊类先按挑战来源，再按花草/树木存放；同一挑战跨花草和树木时，会分别出现在 `特殊花草/<挑战名>` 与 `特殊树木/<挑战名>` 下。",
    "- `素材清单.csv` 新增「挑战来源」「目标相对路径」两列。",
    "",
]
(ROOT / "README.md").write_text("\n".join(lines), encoding="utf-8")

report = {
    "ok": len(moved) == 53,
    "moved": len(moved),
    "challengeCounts": {name: counts[name] for name in challenge_order},
    "specialFlowerDirs": sorted(p.name for p in (ROOT / "特殊花草").iterdir() if p.is_dir()),
    "specialTreeDirs": sorted(p.name for p in (ROOT / "特殊树木").iterdir() if p.is_dir()),
    "items": moved,
}
REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({k: report[k] for k in ("ok", "moved", "challengeCounts", "specialFlowerDirs", "specialTreeDirs")}, ensure_ascii=False, indent=2))
