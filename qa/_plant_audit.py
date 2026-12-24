import os, json, collections
from PIL import Image
root = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\plants"
rows = []
for dirpath, dirnames, filenames in os.walk(root):
    for fn in filenames:
        if not fn.lower().endswith(('.png', '.webp', '.jpg', '.jpeg')):
            continue
        fp = os.path.join(dirpath, fn)
        try:
            with Image.open(fp) as im:
                rows.append({
                    "rel": os.path.relpath(fp, root).replace("\\", "/"),
                    "ext": os.path.splitext(fn)[1].lower(),
                    "fmt": im.format,
                    "mode": im.mode,
                    "w": im.size[0],
                    "h": im.size[1],
                    "bytes": os.path.getsize(fp),
                    "hasAlpha": (im.mode in ("RGBA", "LA", "P")) or ("transparency" in im.info),
                })
        except Exception as e:
            rows.append({"rel": os.path.relpath(fp, root).replace("\\", "/"), "error": str(e)})

print("files", len(rows))
errs = [r for r in rows if r.get("error")]
print("errors", len(errs), errs[:3])
sizes = collections.Counter((r["w"], r["h"]) for r in rows if not r.get("error"))
print("distinct sizes", len(sizes))
for k, v in sizes.most_common(30):
    print("  %sx%s : %d" % (k[0], k[1], v))
exts = collections.Counter(r["ext"] for r in rows)
print("ext", dict(exts))
modes = collections.Counter(r["mode"] for r in rows)
print("modes", dict(modes))
noalpha = [r["rel"] for r in rows if not r.get("error") and not r["hasAlpha"]]
print("no-alpha", len(noalpha), noalpha[:8])
total = sum(r["bytes"] for r in rows if not r.get("error"))
print("total MB", round(total/1048576, 2))
out = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\_plant_audit.json"
json.dump(rows, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print("json", out)