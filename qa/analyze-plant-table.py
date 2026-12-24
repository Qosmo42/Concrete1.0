# -*- coding: utf-8 -*-
"""对比植物总表与应用 plants.js，只读输出，不改任何文件。"""
import csv
import io
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TABLE_JSON = ROOT / "qa" / "plant-table.json"
PLANTS_JS = ROOT / "app" / "data" / "plants.js"

payload = json.loads(TABLE_JSON.read_text(encoding="utf-8"))
rows = []
for r in csv.reader(io.StringIO(payload["data"]["csv"])):
    if len(r) < 7 or not r[1].strip():
        continue
    try:
        minutes = float(r[5])
        hours = float(r[6])
    except (TypeError, ValueError):
        continue
    rows.append({
        "name": r[1].strip(),
        "type": r[2].strip(),
        "season": r[3].strip(),
        "price": r[4],
        "minutes": minutes,
        "hours": hours,
    })

text = PLANTS_JS.read_text(encoding="utf-8")
apps = []
for m in re.finditer(r'\{ id: "([^"]+)", name: "([^"]+)", season: "([^"]+)", type: "([^"]+)", days: (\d+), growMin: (\d+),', text):
    apps.append({
        "id": m.group(1),
        "name": m.group(2),
        "season": m.group(3),
        "type": m.group(4),
        "days": int(m.group(5)),
        "growMin": int(m.group(6)),
    })

by_name = {}
for a in apps:
    by_name.setdefault(a["name"], []).append(a)

missing = [t for t in rows if not by_name.get(t["name"])]
matched = [(t, a) for t in rows for a in by_name.get(t["name"], [])]
extra = [a for a in apps if not any(t["name"] == a["name"] for t in rows)]
print(json.dumps({
    "table_count": len(rows),
    "app_count": len(apps),
    "missing_in_app": missing,
    "extra_in_app": extra,
    "matched_count": len(matched),
    "mismatched_meta": [
        {**t, "app": {k: a[k] for k in ("id", "season", "type", "days", "growMin")}}
        for t, a in matched
        if t["type"] != ("花草" if a["type"] == "flower" else "树木")
        or {"春": "spring", "夏": "summer", "秋": "autumn", "冬": "winter", "特殊": "special"}.get(t["season"]) != a["season"]
    ],
}, ensure_ascii=False, indent=2))
