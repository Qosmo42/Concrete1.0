import json
from pathlib import Path

p = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\plants-186.json")
data = json.loads(p.read_text(encoding="utf-8"))
n = 0
for r in data:
    src = r.get("source", "")
    if src.startswith("TNT\\"):
        r["source"] = "仙子\\" + src[4:]
        n += 1
p.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
print("fixed", n)
print([r["source"] for r in data if r["season"] == "fairy"][:3])
