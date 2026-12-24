import json

# plant fix payload
plant_title = "共 163 种｜已剔除柑桔树｜特殊植物 53 种｜灯花/月圆树/圣诞树可由挑战获得，仍在 1% 特殊池｜浅黄行 = 仅挑战限定，不进入随机池｜收集状态来自本地存档｜生长时间按累计专注分钟计算"
plant = [
    {"sheet_name": "植物图鉴", "range": "A1", "cells": [[{"value": None}]]},
    {"sheet_name": "植物图鉴", "range": "A2", "cells": [[{"value": plant_title}]]},
    {"sheet_name": "植物图鉴", "range": "A165:P165", "cells": [[
        {"value": "162"},
        {"value": "十二月蛋糕树"},
        {"value": "特殊"},
        {"value": "树木"},
        {"value": "1140"},
        {"value": "19"},
        {"value": "5"},
        {"value": "228"},
        {"value": "十二月岁末，蛋糕树为一整年的坚持加冕"},
        {"value": "special_十二月蛋糕树"},
        {"value": "assets/plants/special/十二月蛋糕树.webp"},
        {"value": "是"},
        {"value": "12 月"},
        {"value": "未收集"},
        {"value": "0"},
        {"value": None}
    ]]},
    {"sheet_name": "植物图鉴", "range": "A166:P166", "cells": [[
        {"value": "163"},
        {"value": "灯花"},
        {"value": "特殊"},
        {"value": "花草"},
        {"value": "360"},
        {"value": "6"},
        {"value": "3"},
        {"value": "120"},
        {"value": "提灯般的花瓣，夜里会亮起暖光"},
        {"value": "special_灯花"},
        {"value": "assets/plants/special/灯花.webp"},
        {"value": "否"},
        {"value": "10–11 月"},
        {"value": "未收集"},
        {"value": "0"},
        {"value": None}
    ]]}
]
with open("forest-focus-v2/qa/feishu-fix-plants.json", "w", encoding="utf-8") as f:
    json.dump(plant, f, ensure_ascii=False, indent=2)

# stats fix: remove old A1 title, add A2 title, shift ranges from data rows 3..165 to 4..166
stats_title = "统计口径：app/data/plants.js 已按要求剔除柑桔树，共 163 种（特殊 53 种）；收集数据：本地存档；完成时限按 growMin 原始分钟换算"
old = json.load(open("forest-focus-v2/qa/feishu-update-stats.json", encoding="utf-8"))
stats = [
    {"sheet_name": "统计与规则", "range": "A1", "cells": [[{"value": None}]]},
    {"sheet_name": "统计与规则", "range": "A2", "cells": [[{"value": stats_title}]]}
]
for item in old[1:]:
    item = json.loads(json.dumps(item))
    raw = json.dumps(item["cells"], ensure_ascii=False)
    raw = raw.replace("$3:", "$4:").replace("$165", "$166")
    item["cells"] = json.loads(raw)
    stats.append(item)
with open("forest-focus-v2/qa/feishu-fix-stats.json", "w", encoding="utf-8") as f:
    json.dump(stats, f, ensure_ascii=False, indent=2)
print("ok", len(stats))
