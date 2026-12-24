import csv, json, collections, pathlib, re

csv_path = pathlib.Path(r"C:\Users\divin\Doubao\chats\2026-09-02\new-chat\apk_unpack\Forest-5.36.0_cn\植物图鉴\960图-树种对照.csv")
rows = list(csv.DictReader(csv_path.open("r", encoding="utf-8-sig")))
by = collections.defaultdict(collections.Counter)
for r in rows:
    cn = (r.get("中文名") or "").strip()
    en = (r.get("英文名") or "").strip()
    if cn and en:
        by[cn][en] += 1
enmap = {cn: c.most_common(1)[0][0] for cn, c in by.items()}

names = []
for line in pathlib.Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\plant-names.txt").read_text(encoding="utf-8").splitlines():
    pid, name, season = line.split("|")
    names.append((pid, name, season))

hit, miss = [], []
for pid, name, season in names:
    if name in enmap:
        hit.append((pid, name, enmap[name]))
    else:
        miss.append((pid, name, season))

print("命中", len(hit), "缺失", len(miss))
for m in miss:
    print(m[1])
