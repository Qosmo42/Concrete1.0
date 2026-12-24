# -*- coding: utf-8 -*-
"""只读盘点 v2：稳健解析 plants.js，按名称 + 相似度对齐素材文件夹。"""
from __future__ import annotations

import difflib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材")
PLANTS_JS = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\data\plants.js")
OUT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\r84-material-audit.json")

IMG = {".webp", ".png", ".jpg", ".jpeg"}
STAGE_RE = re.compile(r"^(\d{2})_阶段(\d+)(?:_(\d+))?(?:缩放)?$", re.I)
FOLDER_RE = re.compile(r"^(\d{3})_(.+)$")

plants = []
for line in PLANTS_JS.read_text(encoding="utf-8").splitlines():
    if not re.search(r"\{ id:", line):
        continue
    def g(field):
        m = re.search(rf"{field}: ['\"]([^'\"]*)['\"]", line)
        return m.group(1) if m else ""
    pid = g("id")
    name = g("name")
    if not pid or not name or pid in ("spring", "summer", "autumn", "winter", "special"):
        continue
    season = g("season")
    typ = g("type")
    dm = re.search(r"days: (\d+)", line)
    gm = re.search(r"growMin: (\d+)", line)
    plants.append({"id": pid, "name": name, "season": season, "type": typ,
                   "days": int(dm.group(1)) if dm else None,
                   "growMin": int(gm.group(1)) if gm else None})
print("plants.js 条目", len(plants))

folder_items = []   # 任何含阶段文件的编号目录（含挑战目录里的）
loose = []
challenge_dirs = []
other_dirs = []

def scan_plant_dir(path: Path, cat: str):
    fm = FOLDER_RE.match(path.name)
    files = [f for f in path.iterdir() if f.is_file() and f.suffix.lower() in IMG]
    stages, others = [], []
    for f in files:
        sm = STAGE_RE.match(f.stem)
        if sm:
            stages.append({"file": f.name, "idx": int(sm.group(2)), "pos": int(sm.group(1)), "hd": sm.group(3)})
        else:
            others.append(f.name)
    return {"cat": cat, "dir": path.name, "gid": fm.group(1), "name": fm.group(2),
            "rel": str(path.relative_to(ROOT)), "stages": sorted(stages, key=lambda s: (s["pos"], s["idx"])),
            "others": others}

for cat in [p for p in ROOT.iterdir() if p.is_dir()]:
    catname = cat.name
    for entry in cat.iterdir():
        if entry.is_file() and entry.suffix.lower() in IMG:
            loose.append({"cat": catname, "name": entry.stem, "path": str(entry.relative_to(ROOT))})
            continue
        if not entry.is_dir():
            continue
        if FOLDER_RE.match(entry.name):
            item = scan_plant_dir(entry, catname)
            folder_items.append(item)
            continue
        # 非编号目录：挑战名 / 分组目录
        subs = [d for d in entry.iterdir() if d.is_dir()]
        flat = [f.name for f in entry.iterdir() if f.is_file() and f.suffix.lower() in IMG]
        sub_items = []
        for d in subs:
            if FOLDER_RE.match(d.name):
                si = scan_plant_dir(d, catname)
                folder_items.append(si)
                sub_items.append({"dir": si["dir"], "stages": len(si["stages"])})
            else:
                nested_flat = [f.name for f in d.rglob("*") if f.is_file() and f.suffix.lower() in IMG]
                other_dirs.append({"cat": catname, "rel": str(d.relative_to(ROOT)), "files": len(nested_flat)})
        challenge_dirs.append({"cat": catname, "dir": entry.name, "plantFolders": sub_items, "loose": flat})
        if not subs and not flat:
            other_dirs.append({"cat": catname, "rel": str(entry.relative_to(ROOT)), "files": 0})

print("阶段目录", len(folder_items), "平铺图", len(loose), "挑战/分组目录", len(challenge_dirs), "其他", len(other_dirs))

# 对齐
js_by_name = defaultdict(list)
for p in plants:
    js_by_name[p["name"]].append(p)
folder_by_name = defaultdict(list)
for f in folder_items:
    folder_by_name[f["name"]].append(f)
loose_names = {x["name"] for x in loose}

matched, renamed, missing, ambiguous = [], [], [], []
used_folders = set()

for p in plants:
    if p["name"] in folder_by_name:
        for f in folder_by_name[p["name"]]:
            matched.append({"plant": p, "folder": f})
            used_folders.add(f["rel"])
        continue
    pool = [f for f in folder_items if f["rel"] not in used_folders]
    cand = difflib.get_close_matches(p["name"], [f["name"] for f in pool], n=3, cutoff=0.55)
    if cand:
        renamed.append({"plant": p, "candidates": [{"name": c, "rel": next(f["rel"] for f in pool if f["name"] == c)} for c in cand]})
    elif p["name"] in loose_names:
        missing.append({"plant": p, "note": "只有平铺旧图"})
    else:
        missing.append({"plant": p, "note": "无任何文件"})

unmatched_folders = [f for f in folder_items if f["rel"] not in used_folders]
extra = [f for f in unmatched_folders if all(m["plant"]["name"] != f["name"] for m in renamed)]

# 类别变化（按名字命中的）
cat_changes = []
SEASON_CN = {"spring": "春", "summer": "夏", "autumn": "秋", "winter": "冬", "special": "特殊"}
for m in matched:
    p, f = m["plant"], m["folder"]
    expected = f"{SEASON_CN[p['season']]}{'花草' if p['type'] == 'flower' else '树木'}"
    if f["cat"] != expected:
        cat_changes.append({"name": p["name"], "from": expected, "to": f["cat"]})

stage_profile = Counter(len(f["stages"]) for f in folder_items)
incomplete = []
for f in folder_items:
    idxs = sorted(s["idx"] for s in f["stages"])
    miss = [i for i in range(1, max(idxs) + 1) if i not in idxs] if idxs else []
    dup = [i for i, c in Counter(idxs).items() if c > 1]
    if miss or dup or (idxs and idxs[0] != 1):
        incomplete.append({"rel": f["rel"], "stages": idxs, "missing": miss, "dup": dup})

def simple(p):
    return {"name": p["name"], "season": p["season"], "type": p["type"]}

report = {
    "plantJsCount": len(plants),
    "folderCount": len(folder_items),
    "looseCount": len(loose),
    "perCategory": {
        c: {"folders": sum(1 for f in folder_items if f["cat"] == c),
            "loose": sum(1 for x in loose if x["cat"] == c),
            "challengeDirs": sum(1 for d in challenge_dirs if d["cat"] == c)}
        for c in sorted({f["cat"] for f in folder_items} | {x["cat"] for x in loose})
    },
    "matchedCount": len(matched),
    "renamed": renamed,
    "missing": missing,
    "extraFolders": [{"name": f["name"], "cat": f["cat"], "stages": len(f["stages"]), "gid": f["gid"]} for f in extra],
    "catChanges": cat_changes,
    "stageProfile": dict(sorted(stage_profile.items())),
    "incomplete": incomplete,
    "challengeDirs": challenge_dirs,
    "otherDirs": other_dirs,
    "folders": [{"gid": f["gid"], "name": f["name"], "cat": f["cat"], "stages": len(f["stages"]), "rel": f["rel"], "others": f["others"]} for f in folder_items],
    "loose": [{"cat": x["cat"], "name": x["name"]} for x in loose],
}
OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({k: report[k] for k in ("plantJsCount", "folderCount", "looseCount", "matchedCount", "stageProfile", "incomplete")}, ensure_ascii=False, indent=2)[:1200])
print("renamed", len(renamed), "missing", len(missing), "extra", len(extra), "catChanges", len(cat_changes))
