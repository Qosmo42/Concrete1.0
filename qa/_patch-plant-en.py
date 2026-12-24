import json, re, pathlib

root = pathlib.Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
plants_path = root / "app/data/plants.js"
en = {p["id"]: p["en"] for p in json.loads((root / "qa/plant-en.json").read_text(encoding="utf-8"))}

text = plants_path.read_text(encoding="utf-8")
pattern = re.compile(r'(\{ id: "([^"]+)", name: "([^"]+)")')
count = 0
missing = []


def repl(m):
    global count
    pid = m.group(2)
    if pid not in en:
        missing.append(pid)
        return m.group(1)
    count += 1
    return m.group(1) + ', en: "' + en[pid] + '"'


text = pattern.sub(repl, text)
plants_path.write_text(text, encoding="utf-8")
print("patched", count, "missing", missing[:5])
