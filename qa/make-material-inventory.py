"""重建素材库清单：186 株 × (生长阶段 + 枯萎) 逐文件一行，含尺寸与对应应用资源路径。"""
import csv, json, re
from pathlib import Path
from PIL import Image

ROOT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
LIB = Path(r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材")
plants = json.loads((ROOT / "qa" / "plants-186.json").read_text(encoding="utf-8"))

SEASON_CN = {"spring": "春", "summer": "夏", "autumn": "秋", "winter": "冬", "special": "特殊", "tnt": "TNT"}
TYPE_CN = {"flower": "花草", "tree": "树木"}


def nat_key(name):
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", name)]


def stage_no(name):
    m = re.search(r"阶段\s*(\d+)", name)
    return int(m.group(1)) if m else 10 ** 6


rows = []
for p in plants:
    folder = LIB / p["source"]
    files = sorted([f for f in folder.iterdir() if f.is_file()], key=lambda f: (stage_no(f.name), -f.stat().st_size))
    # 同阶段号重复时只保留体积更大的那份（build-stage-assets 的同一规则）
    uniq, seen = [], set()
    for f in files:
        n = stage_no(f.name)
        if n in seen:
            continue
        seen.add(n)
        uniq.append(f)
    n_growth = len(uniq) - 1
    if n_growth != len(p["stages"]):
        print("段数不一致", p["name"], p["source"], "源文件", len(files), "去重后", len(uniq), "json", len(p["stages"]))
    for i, f in enumerate(uniq):
        is_withered = i == n_growth
        with Image.open(f) as im:
            w, h = im.size
            fmt = im.format or f.suffix.lstrip(".").upper()
        if is_withered:
            target = p["withered"]
        else:
            target = p["stages"][i] if i < len(p["stages"]) else ""
        rows.append({
            "植物名": p["name"],
            "gid": p["gid"],
            "季节": SEASON_CN.get(p["season"], p["season"]),
            "类别": TYPE_CN.get(p["type"], p["type"]),
            "挑战来源": p["challenge"] or "",
            "源文件夹": p["source"],
            "源文件名": f.name,
            "用途": "枯萎/失败立绘" if is_withered else f"生长阶段{i + 1}",
            "阶段序号": n_growth if is_withered else i + 1,
            "段数": n_growth,
            "宽": w,
            "高": h,
            "格式": fmt,
            "字节": f.stat().st_size,
            "应用资源路径": target,
        })

out = LIB / "素材清单.csv"
cols = ["序号", "植物名", "gid", "季节", "类别", "挑战来源", "源文件夹", "源文件名", "用途", "阶段序号", "段数", "宽", "高", "格式", "字节", "应用资源路径"]
with out.open("w", encoding="utf-8-sig", newline="") as fh:
    w = csv.DictWriter(fh, fieldnames=cols)
    w.writeheader()
    for i, r in enumerate(rows, 1):
        w.writerow({"序号": i, **r})
print("写入", out, "行数", len(rows))
print("株数", len(plants), "| 段数分布", {k: sum(1 for p in plants if p["growthStages"] == k) for k in sorted({p["growthStages"] for p in plants})})
