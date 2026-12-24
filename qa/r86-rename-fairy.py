"""把第 6 类从 TNT 改为「仙子」：资源目录、id 前缀、季节字段、CSS 类名、清单与构建脚本一起改。

仙子仍属于特殊大类，只是图鉴里单独一栏；旧的 tnt_* id 全部写入别名，旧存档不丢株。
"""
import json
import shutil
from pathlib import Path

ROOT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
APP = ROOT / "app"

# 1) 资源目录 tnt -> fairy
old_dir = APP / "assets" / "plants" / "tnt"
new_dir = APP / "assets" / "plants" / "fairy"
if old_dir.exists():
    if new_dir.exists():
        shutil.rmtree(new_dir)
    old_dir.rename(new_dir)
print("资源目录:", new_dir.exists(), len(list(new_dir.iterdir())))

# 2) plants.js
js_path = APP / "data" / "plants.js"
js = js_path.read_text(encoding="utf-8")

assert "{ id: 'tnt', name: 'TNT' }," in js
js = js.replace("{ id: 'tnt', name: 'TNT' },", "{ id: 'fairy', name: '仙子' },")
assert "assets/plants/tnt/" in js
js = js.replace("assets/plants/tnt/", "assets/plants/fairy/")
assert 'season: "tnt"' in js
js = js.replace('season: "tnt"', 'season: "fairy"')
js = js.replace('id: "tnt_', 'id: "fairy_')

# 旧 id 别名：从改好的条目里扫出 fairy_*，补一条 tnt_* -> fairy_*
import re

fairy_ids = re.findall(r'id: "(fairy_[^"]+)"', js)
assert len(fairy_ids) == 9, fairy_ids
alias_lines = "".join(f'  "{i.replace("fairy_", "tnt_", 1)}": "{i}",\n' for i in fairy_ids)
anchor = 'export const PLANT_ID_ALIASES = Object.freeze({\n'
assert anchor in js
js = js.replace(anchor, anchor + alias_lines, 1)

# 随机种子：仙子不参与四季/特殊随机池（保持原来 TNT 的定位）
js = js.replace("PLANTS.filter(p => !p.challengeOnly && p.season !== 'tnt')",
                "PLANTS.filter(p => !p.challengeOnly && p.season !== 'fairy')")
# 跨季随机不要抽到仙子
js = js.replace("normalPlants.filter(p => p.season !== season && p.season !== 'special' && p.type === 'flower')",
                "normalPlants.filter(p => p.season !== season && p.season !== 'special' && p.season !== 'fairy' && p.type === 'flower')")
js = js.replace("normalPlants.filter(p => p.season !== season && p.season !== 'special' && p.type === 'tree')",
                "normalPlants.filter(p => p.season !== season && p.season !== 'special' && p.season !== 'fairy' && p.type === 'tree')")

# 特殊大类判定：特殊 + 仙子
marker = "export const PLANTS = ["
helper = """// 「特殊类」= 特殊 + 仙子（仙子单独成栏，但仍算特殊植物）
export const SPECIAL_SEASONS = Object.freeze(['special', 'fairy']);
export function isSpecialSeason(seasonId) {
  return SPECIAL_SEASONS.includes(seasonId);
}
export function isSpecialPlant(plant) {
  return !!plant && isSpecialSeason(plant.season);
}

"""
assert marker in js
js = js.replace(marker, helper + marker, 1)
js_path.write_text(js, encoding="utf-8")
print("plants.js 已改；仙子 id:", len(fairy_ids))

# 3) CSS 类名
for rel in ["modules/forest/view.css", "modules/catalog/view.css", "css/dark.css"]:
    p = APP / rel
    s = p.read_text(encoding="utf-8")
    n = s.count("is-tnt")
    if n:
        p.write_text(s.replace("is-tnt", "is-fairy"), encoding="utf-8")
    print(rel, "替换", n)

# 4) 清单 json
mp = ROOT / "qa" / "plants-186.json"
data = json.loads(mp.read_text(encoding="utf-8"))
for p in data:
    if p["season"] == "tnt":
        p["season"] = "fairy"
        p["seasonCn"] = "仙子"
    if "assets/plants/tnt/" in p.get("withered", ""):
        p["withered"] = p["withered"].replace("assets/plants/tnt/", "assets/plants/fairy/")
    p["stages"] = [s.replace("assets/plants/tnt/", "assets/plants/fairy/") for s in p["stages"]]
mp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
print("清单 json 已改")

# 5) 构建脚本
bs = ROOT / "qa" / "build-stage-assets.py"
s = bs.read_text(encoding="utf-8")
s = s.replace('"tnt": "tnt"', '"tnt": "fairy"')
s = s.replace('SEASON_ID = {"春天": "spring", "夏天": "summer", "秋天": "autumn", "冬天": "winter", "特殊": "special", "TNT": "tnt"}',
              'SEASON_ID = {"春天": "spring", "夏天": "summer", "秋天": "autumn", "冬天": "winter", "特殊": "special", "TNT": "fairy"}')
bs.write_text(s, encoding="utf-8")
print("build-stage-assets.py:", "fairy" in s)
