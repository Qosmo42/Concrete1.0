import json, collections
rows = [r for r in json.load(open(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\_plant_audit.json", encoding="utf-8")) if "error" not in r]
g = collections.defaultdict(list)
for r in rows:
    g[(r["w"], r["ext"])].append(r["bytes"])
for k, v in sorted(g.items()):
    print(k, "n=%d avg=%.0fKB max=%.0fKB total=%.1fMB" % (len(v), sum(v)/len(v)/1024, max(v)/1024, sum(v)/1048576))