import json, collections, os
rows = json.load(open(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\_plant_audit.json", encoding="utf-8"))
rows = [r for r in rows if "error" not in r]
c = collections.Counter((r["w"], r["h"], r["ext"]) for r in rows)
for k, v in c.most_common():
    print(k, v)
print("---- 640 样本")
for r in rows:
    if r["w"] == 640:
        print(r["rel"], r["ext"], r["bytes"])
print("---- 483 样本")
for r in rows:
    if r["w"] == 483:
        print(r["rel"], r["ext"], r["w"], r["h"], r["bytes"])
# 每株植物内部的尺寸集合
per = collections.Counter()
for r in rows:
    plant = "/".join(r["rel"].split("/")[:2])
    per[(plant, r["w"], r["h"])] += 1
mixed = collections.defaultdict(set)
for (plant, w, h), n in per.items():
    mixed[plant].add((w, h))
bad = {k: sorted(v) for k, v in mixed.items() if len(v) > 1}
print("---- 同株内尺寸不一致的株数:", len(bad), "/", len(mixed))
for k, v in list(bad.items())[:15]:
    print("   ", k, v)