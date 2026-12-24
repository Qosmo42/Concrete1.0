import os, json, collections
from PIL import Image
root = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\plants"
data = []
for dirpath, dirnames, filenames in os.walk(root):
    season = os.path.relpath(dirpath, root).split(os.sep)[0]
    for fn in sorted(filenames):
        if not fn.lower().endswith((".webp", ".png")):
            continue
        fp = os.path.join(dirpath, fn)
        im = Image.open(fp).convert("RGBA")
        a = im.split()[-1]
        bbox = a.getbbox()
        w, h = im.size
        if bbox:
            bw = bbox[2]-bbox[0]; bh = bbox[3]-bbox[1]
        else:
            bw = bh = 0
        data.append({
            "plant": os.path.relpath(dirpath, root).replace("\\", "/"),
            "file": fn,
            "w": w, "h": h,
            "bot": round(bbox[3]/h, 4) if bbox else 0,
            "top": round(bbox[1]/h, 4) if bbox else 0,
            "bh": round(bh/h, 4),
            "bw": round(bw/w, 4),
            "cx": round((bbox[0]+bbox[2])/2/w, 4) if bbox else 0,
        })
json.dump(data, open(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\_plant_bbox.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
# 汇总：按阶段文件名分组看主体高度占比分布
g = collections.defaultdict(list)
for d in data:
    g[d["file"].replace(".webp", "").replace(".png", "")].append(d["bh"])
for k in sorted(g):
    v = sorted(g[k])
    n = len(v)
    if n < 5: continue
    print("%-8s n=%3d  p05=%.3f  中位=%.3f  p95=%.3f" % (k, n, v[int(n*0.05)], v[n//2], v[int(n*0.95)]))
bottoms = [d["bot"] for d in data]
print("底边对齐 p05/中位/p95: %.3f / %.3f / %.3f" % (sorted(bottoms)[int(len(bottoms)*0.05)], sorted(bottoms)[len(bottoms)//2], sorted(bottoms)[int(len(bottoms)*0.95)]))
cxs = [d["cx"] for d in data]
print("水平居中 p05/中位/p95: %.3f / %.3f / %.3f" % (sorted(cxs)[int(len(cxs)*0.05)], sorted(cxs)[len(cxs)//2], sorted(cxs)[int(len(cxs)*0.95)]))