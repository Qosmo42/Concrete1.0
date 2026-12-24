import re
from collections import defaultdict

t = open(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\data\plants.js", encoding="utf-8").read()
items = re.findall(r'\{ id: "([^"]+)".*?type: "([^"]+)"', t)
d = defaultdict(list)
for i, ty in items:
    d[ty].append(i)
for k, v in d.items():
    print(k, len(v), v[:14])
