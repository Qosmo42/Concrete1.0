import json
import shutil
import time
from datetime import datetime, timedelta
from pathlib import Path

root = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
demo = root / "qa" / "demo-data" / "data" / "store.json"
backup = root / "qa" / "demo-data-store-before-dots.json"
fixture = root / "qa" / "demo-dark-dots-store.json"

if not backup.exists():
    shutil.copy2(demo, backup)

with demo.open(encoding="utf-8") as f:
    data = json.load(f)

data.setdefault("settings", {}).setdefault("app", {})["theme"] = "dark"
data.setdefault("ui", {})["lastPage"] = "tasks"
data["ui"]["taskFilter"] = "all"
data["ui"]["taskTag"] = ""
data["settings"]["app"]["guideSeen"] = True

today = datetime(2026, 11, 15, 12, 0, 0)
days = [(today - timedelta(days=6 - i)).strftime("%Y-%m-%d") for i in range(7)]
done_days = {days[1], days[3], days[5]}
open_days = {days[2], days[6]}

data["taskTemplates"] = [{
    "id": "qa-dark-dots-tpl",
    "title": "背单词",
    "tag": "IELTS",
    "estPomodoros": 1,
    "repeat": "daily",
    "weekday": 1,
    "enabled": True,
    "createdAt": int(datetime(2026, 11, 1).timestamp() * 1000),
    "lastSpawnKey": days[-1],
    "skipKey": "",
}]

tasks = []
for key in days:
    if key not in done_days and key not in open_days:
        continue
    dt = datetime.strptime(key, "%Y-%m-%d").replace(hour=18)
    done = key in done_days
    tasks.append({
        "id": "qa_dot_" + key.replace("-", ""),
        "title": "背单词",
        "tag": "IELTS",
        "estPomodoros": 1,
        "focusMin": 0,
        "roundsPerLong": 0,
        "done": done,
        "createdAt": int(dt.timestamp() * 1000),
        "doneAt": int((dt + timedelta(minutes=25)).timestamp() * 1000) if done else None,
        "note": "",
        "templateId": "qa-dark-dots-tpl",
        "templateDate": key,
    })

data["tasks"] = tasks

with fixture.open("w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

shutil.copy2(fixture, demo)
print("fixture", fixture)
print("store", demo)
print("days", days)
print("done", sorted(done_days))
print("open", sorted(open_days))
