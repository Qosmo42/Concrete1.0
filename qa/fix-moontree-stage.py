"""修正 037 月亮树：090_阶段8 因 3 位前缀未被 STAGE_RE 匹配而被丢弃，导致 stage07 缺失、
枯萎图误用了第 7 阶段的 960 放大图。这里补齐 stage07 并纠正 withered。"""
import json
import shutil
from pathlib import Path

ROOT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
LIB = Path(r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材")
src_dir = LIB / "秋天树木" / "037_月亮树"
dst_dir = ROOT / "app" / "assets" / "plants" / "autumn" / "月亮树"

stage7_src = src_dir / "07_阶段7_960缩放.png"
wither_src = src_dir / "090_阶段8.webp"
assert stage7_src.exists() and wither_src.exists()

shutil.copy2(stage7_src, dst_dir / "stage07.png")
shutil.copy2(wither_src, dst_dir / "withered.webp")
old = dst_dir / "withered.png"
if old.exists():
    old.unlink()

# 1) 清单 json
manifest_path = ROOT / "qa" / "plants-186.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
for p in manifest:
    if p["name"] == "月亮树":
        p["stages"].append("assets/plants/autumn/月亮树/stage07.png")
        p["withered"] = "assets/plants/autumn/月亮树/withered.webp"
        p["growthStages"] = 7
        print("json ->", p["growthStages"], p["stages"][-1], p["withered"])
manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

# 2) plants.js 条目
js_path = ROOT / "app" / "data" / "plants.js"
js = js_path.read_text(encoding="utf-8")
needle = 'art: "assets/plants/autumn/月亮树/stage06.webp"'
assert needle in js, "没找到月亮树 art 行"
start = js.index('{ id: "autumn_月亮树"')
end = js.index('},', start) + 1
block = js[start:end]
new_block = block.replace(
    'art: "assets/plants/autumn/月亮树/stage06.webp"',
    'art: "assets/plants/autumn/月亮树/stage07.png"',
).replace(
    '"assets/plants/autumn/月亮树/stage06.webp"],',
    '"assets/plants/autumn/月亮树/stage06.webp", "assets/plants/autumn/月亮树/stage07.png"],',
).replace(
    'withered: "assets/plants/autumn/月亮树/withered.png"',
    'withered: "assets/plants/autumn/月亮树/withered.webp"',
)
assert new_block != block and "stage07.png" in new_block, "替换未生效"
js = js[:start] + new_block + js[end:]
js_path.write_text(js, encoding="utf-8")
print("plants.js 已更新")

# 3) 构建脚本正则：允许任意位数的序号前缀
script = ROOT / "qa" / "build-stage-assets.py"
s = script.read_text(encoding="utf-8")
s2 = s.replace(r'^(\d{2})_阶段(\d+)(?:_(\d+))?(?:缩放)?$', r'^(\d+)_阶段(\d+)(?:_(\d+))?(?:缩放)?$')
script.write_text(s2, encoding="utf-8")
print("STAGE_RE 修正:", s != s2)
