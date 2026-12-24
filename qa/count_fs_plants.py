import json
from collections import Counter
o = json.load(open("forest-focus-v2/qa/fs-plants-full-after.json", encoding="utf-8"))
r = o["ranges"][0]
rows = []
for row in r["cells"]:
    rows.append([c.get("value") for c in row])
print("rows", len(rows))
print("seasons", Counter(str(x[2]) for x in rows))
print("types", Counter(str(x[3]) for x in rows))
print("season-type", Counter((str(x[2]), str(x[3])) for x in rows))
mins = []
for x in rows:
    try:
        mins.append(int(float(str(x[4]).strip())))
    except Exception:
        print("bad min", x[:5])
b = Counter()
for m in mins:
    if m <= 120: b["<=120"] += 1
    elif m <= 300: b["121-300"] += 1
    elif m <= 540: b["301-540"] += 1
    elif m <= 840: b["541-840"] += 1
    elif m <= 1200: b["841-1200"] += 1
    else: b[">1200"] += 1
print("buckets", b, sum(b.values()))
print("unique ids", len(set(str(x[9]) for x in rows)))
print("unique names", len(set(str(x[1]) for x in rows)))
print("challenge-limited", sum(1 for x in rows if str(x[11]) == "是"))
