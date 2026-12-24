# -*- coding: utf-8 -*-
"""R89: 按「植物时间.xlsx」改种植时间 / 仙子归类，按新档位同步挑战数据。"""
import re
from pathlib import Path

ROOT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
P = ROOT / "app/data/plants.js"


def days_for(minutes: int) -> int:
    h = minutes / 60
    if h <= 2:
        return 1
    if h <= 5:
        return 2
    if h <= 9:
        return 3
    if h <= 14:
        return 4
    if h <= 20:
        return 5
    return 6


GROW = {
    "猫尾柳": 210,
    "灌木丛": 120,
    "柠檬树": 300,
    "树屋": 410,
    "花树": 300,
    "三胞胎": 360,
    "雪松": 360,
    "彩虹桉": 780,
    "中华竹": 660,
    "紫橡树": 720,
    "巧克力雪境": 720,
    "木制玩具国": 720,
    "姜饼乐园": 720,
    "仙树": 1080,
    "冬日香料": 720,
    "霜愿树": 720,
}
FAIRY = {
    "TinyTAN-RM·铁线莲", "TinyTAN-Jin·酸模", "TinyTAN-SUGA·落叶松",
    "TinyTAN-j-hope·毛茛", "TinyTAN-Jimin·绣线菊", "TinyTAN-V·腊梅",
    "TinyTAN-Jung Kook·虎皮花", "蓝花楹精灵", "天竺葵精灵",
}

src = P.read_text(encoding="utf-8")
lines = src.split("\n")
changed = []
for i, line in enumerate(lines):
    if "{ id:" not in line:
        continue
    nm = (re.search(r'name: "([^"]*)"', line) or [None, ""])[1]
    pid = (re.search(r'id: "([^"]*)"', line) or [None, ""])[1]
    if not nm:
        continue
    new = line
    if nm in FAIRY:
        new = re.sub(r'season: "fairy"', 'season: "special"', new)
        new = re.sub(r'type: "(flower|tree)"', 'type: "tree"', new)
        new = re.sub(r"days: \d+", f"days: {days_for(990)}", new)
        new = re.sub(r"growMin: \d+", "growMin: 990", new)
    elif nm in GROW:
        m = GROW[nm]
        new = re.sub(r"days: \d+", f"days: {days_for(m)}", new)
        new = re.sub(r"growMin: \d+", f"growMin: {m}", new)
    if new != line:
        lines[i] = new
        d = re.search(r"days: (\d+)", new).group(1)
        g = re.search(r"growMin: (\d+)", new).group(1)
        changed.append((pid, nm, d, g))

P.write_text("\n".join(lines), encoding="utf-8")
print("改动", len(changed), "株")
for row in changed:
    print("  ", row)
