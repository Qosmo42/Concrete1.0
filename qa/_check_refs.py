import re, os
p = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\data\plants.js"
base = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app"
s = open(p, encoding="utf-8").read()
paths = set(re.findall(r'"(assets/plants/[^"]+)"', s))
missing = [x for x in paths if not os.path.exists(os.path.join(base, x))]
print("refs", len(paths), "missing", len(missing))
for m in missing[:8]: print("MISS", m)
