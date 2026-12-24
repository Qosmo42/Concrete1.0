# -*- coding: utf-8 -*-
"""r88 审计：挑战奖励清单 / 无标签特殊植物 / 未人工设定种植时间的植物。"""
import json, re
from pathlib import Path

ROOT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
QA = ROOT / "qa"


def parse_plants():
    js = (ROOT / "app/data/plants.js").read_text(encoding="utf-8")
    out = {}
    for line in js.splitlines():
        if "{ id:" not in line:
            continue
        g = lambda f: (re.search(rf'{f}: "([^"]*)"', line) or [None, ""])[1]
        pid = g("id")
        if not pid:
            continue
        dm, gm = re.search(r"days: (\d+)", line), re.search(r"growMin: (\d+)", line)
        cm = re.search(r'challenge: "([^"]*)"', line)
        out[pid] = {
            "id": pid, "name": g("name"), "en": g("en"), "season": g("season"),
            "type": g("type"), "days": int(dm.group(1)) if dm else 0,
            "growMin": int(gm.group(1)) if gm else 0,
            "challenge": cm.group(1) if cm else "",
        }
    return out


def parse_challenges():
    js = (ROOT / "app/data/challenges.js").read_text(encoding="utf-8")
    # 每个 challenge 块 + tier(... plantReward('id'))
    blocks = re.split(r"\n  Object\.freeze\(\{\n    id: '", js)
    res = []
    for b in blocks[1:]:
        cid = b.split("'", 1)[0]
        name = (re.search(r"name: '([^']*)'", b) or [None, ""])[1]
        tiers = []
        for m in re.finditer(r"tier\('([^']*)', '([^']*)', ([^,]*), '([^']*)', (plantReward|giftReward)\('?([^')]*)'?\)", b):
            tiers.append({"id": m.group(1), "label": m.group(2), "threshold": m.group(3),
                          "unit": m.group(4), "kind": m.group(5), "val": m.group(6)})
        # 段位赛单独解析
        if cid == "rank":
            rk = re.search(r"const RANK_REWARDS = Object\.freeze\(\{(.*?)\n\}\);", js, re.S).group(1)
            for sm in re.finditer(r"([A-D]): Object\.freeze\(\{([^}]*)\}\)", rk):
                season, body = sm.group(1), sm.group(2)
                for tm in re.finditer(r"(\w+): (giftReward\((\d+)\)|plantReward\('([^']+)'\))", body):
                    tiers.append({"id": tm.group(1), "label": f"赛季{season}·{tm.group(1)}",
                                  "threshold": "", "unit": "minutes",
                                  "kind": "plantReward" if tm.group(4) else "giftReward",
                                  "val": tm.group(4) or tm.group(3), "season": season})
        res.append({"id": cid, "name": name, "tiers": tiers})
    return res


plants = parse_plants()
chals = parse_challenges()

rewarded = set()
print("=== 各挑战奖励植物 ===")
for c in chals:
    pl = [(t, plants.get(t["val"])) for t in c["tiers"] if t["kind"] == "plantReward"]
    if not pl:
        print(f"\n[{c['name']}] —— 仅礼物")
        continue
    print(f"\n[{c['name']}] —— {len(pl)} 档植物")
    for t, p in pl:
        rewarded.add(t["val"])
        nm = p["name"] if p else "!! 缺失 " + t["val"]
        season = p["season"] if p else "?"
        print(f"  {t['label']:<14} {t['threshold']:>6}{t['unit']:<9} {t['val']:<28} {nm} ({season})")

print("\n=== 奖励条目统计 ===")
entries = sum(1 for c in chals for t in c["tiers"] if t["kind"] == "plantReward")
print("plantReward 条目", entries, "唯一", len(rewarded))

print("\n=== 特殊 / 仙子 但从未作为奖励发放 ===")
for p in sorted(plants.values(), key=lambda x: (x["season"], x["name"])):
    if p["season"] in ("special", "fairy") and p["id"] not in rewarded:
        print(f"  {p['id']:<30} {p['season']:<8} challenge={p['challenge'] or '（空）'}")

print("\n=== 植物总数 / 季节分布 ===")
from collections import Counter
print(Counter(p["season"] for p in plants.values()), len(plants))

# 未人工设定：NEW 表 + DEFAULT
NEW = {
    "郁金香": (2, 195), "抹茶纸杯蛋糕": (2, 300), "杏花": (3, 420), "天堂鸟": (2, 240),
    "灌木丛": (2, 165), "猫尾柳": (2, 180), "雪松": (4, 720), "花树": (4, 600),
    "树屋": (3, 480), "柠檬树": (3, 450), "三胞胎": (4, 660), "彩虹桉": (4, 780),
    "月亮树": (4, 600), "紫橡树": (4, 720), "仙树": (6, 1080), "中华竹": (4, 600),
    "巧克力雪境": (5, 900), "木制玩具国": (5, 960), "姜饼乐园": (5, 1020),
    "冬日香料": (5, 1080), "霜愿树": (5, 1140),
    "TinyTAN-RM·铁线莲": (3, 360), "TinyTAN-Jin·酸模": (3, 360), "TinyTAN-SUGA·落叶松": (3, 360),
    "TinyTAN-j-hope·毛茛": (3, 360), "TinyTAN-Jimin·绣线菊": (3, 360), "TinyTAN-V·腊梅": (3, 360),
    "TinyTAN-Jung Kook·虎皮花": (3, 360), "蓝花楹精灵": (3, 360), "天竺葵精灵": (3, 360),
}
# 旧数据 = 旧 plants.js 里存在的名字（重建时 inherit）；这里用 qa/plants-186.json 对照旧图鉴
print("\n=== 疑似脚本默认种植时间（需人工确认）===")
rows = []
for nm, (d, g) in NEW.items():
    p = next((x for x in plants.values() if x["name"] == nm), None)
    if p:
        rows.append((p["season"], p["type"], nm, p["days"], p["growMin"], "NEW 表默认"))
for p in plants.values():
    if p["name"] in NEW:
        continue
for r in sorted(rows, key=lambda x: (x[0], x[1], x[2])):
    print(f"  {r[0]:<8}{r[1]:<7}{r[2]:<26} days={r[3]} growMin={r[4]}  ({r[5]})")
print("共", len(rows), "株")

json.dump({"rewarded": sorted(rewarded),
           "defaults": [{"id": None, "name": r[2], "season": r[0], "type": r[1], "days": r[3], "growMin": r[4]} for r in rows]},
          (QA / "r88-audit.json").open("w", encoding="utf-8"), ensure_ascii=False, indent=1)
