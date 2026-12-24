# -*- coding: utf-8 -*-
"""阶段 1：整理 186 株的规范化素材 + 生成图鉴清单（不改原图，只复制）。

输出：
  app/assets/plants/<season>/<name>/stage01.webp..stageNN.webp + withered.webp
  qa/plants-186.json
  qa/r84-asset-build.json
"""
from __future__ import annotations

import json
import re
import shutil
from collections import Counter, defaultdict
from pathlib import Path

LIB = Path(r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材")
APP = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app")
OUT_ASSETS = APP / "assets" / "plants"
QA = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa")

from PIL import Image

IMG = {".webp", ".png", ".jpg", ".jpeg"}
STAGE_RE = re.compile(r"^(\d+)_阶段(\d+)(?:_(\d+))?(?:缩放)?$", re.I)
FOLDER_RE = re.compile(r"^(\d{3})_(.+)$")

SEASON_ID = {"春天": "spring", "夏天": "summer", "秋天": "autumn", "冬天": "winter", "特殊": "special",
             "仙子": "fairy", "TNT": "fairy"}
SEASON_CN = {"spring": "春天", "summer": "夏天", "autumn": "秋天", "winter": "冬天", "special": "特殊", "fairy": "仙子"}

# ---------- 1. 扫描 ----------
records = []
challenge_flat = []

for cat in sorted([p for p in LIB.iterdir() if p.is_dir()]):
    if cat.name.startswith("_归档"):
        continue
    season_cn = cat.name[:2] if cat.name[:2] in ("春天", "夏天", "秋天", "冬天", "特殊") else None
    if cat.name in ("仙子", "TNT"):
        season_cn = "仙子"
        typ = "flower"
    elif season_cn:
        typ = "flower" if cat.name.endswith("花草") else "tree"
    else:
        continue

    def add_folder(path: Path, challenge: str = ""):
        fm = FOLDER_RE.match(path.name)
        if not fm:
            return
        files = [f for f in path.iterdir() if f.is_file() and f.suffix.lower() in IMG]
        stage_map = defaultdict(list)
        for f in files:
            sm = STAGE_RE.match(f.stem)
            if not sm:
                continue
            stage_map[int(sm.group(2))].append(f)
        if not stage_map:
            return
        chosen = []
        for idx in sorted(stage_map):
            cands = stage_map[idx]
            cands.sort(key=lambda p: (-Image.open(p).size[0], 0 if p.suffix.lower() == ".webp" else 1))
            chosen.append(cands[0])
        records.append({
            "gid": int(fm.group(1)),
            "name": fm.group(2),
            "seasonCn": season_cn,
            "type": typ,
            "challenge": challenge,
            "dir": path,
            "stages": chosen,
        })

    for entry in cat.iterdir():
        if entry.is_dir() and FOLDER_RE.match(entry.name):
            add_folder(entry)
        elif entry.is_dir():
            for sub in entry.iterdir():
                if sub.is_dir() and FOLDER_RE.match(sub.name):
                    add_folder(sub, entry.name)
                elif sub.is_file() and sub.suffix.lower() in IMG:
                    challenge_flat.append(sub)
        elif entry.is_file() and entry.suffix.lower() in IMG:
            challenge_flat.append(entry)

print("folders", len(records))
# 去重（gid 唯一）
assert len({r["gid"] for r in records}) == len(records), "gid 重复"

# ---------- 2. 复制 ----------
if OUT_ASSETS.exists():
    shutil.rmtree(OUT_ASSETS)

built = []
for r in records:
    sid = SEASON_ID[r["seasonCn"]]
    dest = OUT_ASSETS / sid / r["name"]
    dest.mkdir(parents=True, exist_ok=True)
    growth = r["stages"][:-1]
    wither = r["stages"][-1]
    stage_files = []
    for i, src in enumerate(growth, 1):
        ext = ".webp" if src.suffix.lower() == ".webp" else src.suffix.lower()
        target = dest / f"stage{i:02d}{ext}"
        shutil.copy2(src, target)
        stage_files.append(str(target.relative_to(APP)).replace("\\", "/"))
    wext = ".webp" if wither.suffix.lower() == ".webp" else wither.suffix.lower()
    wtarget = dest / f"withered{wext}"
    shutil.copy2(wither, wtarget)
    built.append({
        "gid": r["gid"],
        "name": r["name"],
        "season": sid,
        "seasonCn": r["seasonCn"],
        "type": r["type"],
        "challenge": r["challenge"],
        "growthStages": len(growth),
        "stages": stage_files,
        "withered": str(wtarget.relative_to(APP)).replace("\\", "/"),
        "source": str(r["dir"].relative_to(LIB)),
    })

print("built", len(built), "images", sum(len(b['stages']) + 1 for b in built))
print("stage profile", dict(sorted(Counter(b["growthStages"] for b in built).items())))

(QA / "plants-186.json").write_text(json.dumps(built, ensure_ascii=False, indent=2), encoding="utf-8")

# ---------- 3. 归档旧单图 ----------
ARCHIVE = LIB / "_归档" / "旧单图"
moved = []
for p in challenge_flat:
    rel = p.relative_to(LIB)
    target = ARCHIVE / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        raise RuntimeError(f"归档目标已存在：{target}")
    shutil.move(str(p), str(target))
    moved.append(str(rel))

report = {
    "ok": True,
    "folders": len(built),
    "imagesCopied": sum(len(b["stages"]) + 1 for b in built),
    "stageProfile": dict(sorted(Counter(b["growthStages"] for b in built).items())),
    "archivedSingles": len(moved),
    "items": built,
}
(QA / "r84-asset-build.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print("archived", len(moved))
