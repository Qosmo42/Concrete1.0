import json, os, re
from pathlib import Path

ROOT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
LIB = Path(r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材")
plants = json.loads((ROOT / "qa" / "plants-186.json").read_text(encoding="utf-8"))

mismatch = []
for p in plants:
    folder = LIB / p["source"]
    files = [f for f in folder.iterdir() if f.is_file()] if folder.exists() else []
    expect = p["growthStages"] + 1
    if len(files) != expect:
        mismatch.append((p["name"], p["source"], len(files), expect, sorted(f.name for f in files)))

print("株数", len(plants), "| 文件数不符的文件夹", len(mismatch))
for m in mismatch:
    print(m)
