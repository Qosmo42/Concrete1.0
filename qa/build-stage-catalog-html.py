import json, re, pathlib

ROOT = pathlib.Path(r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材")
HTML = ROOT / "分阶段图鉴.html"
TOP_ORDER = ["春天花草", "春天树木", "夏天花草", "夏天树木", "秋天花草", "秋天树木",
             "冬天花草", "冬天树木", "特殊花草", "特殊树木", "仙子"]

try:
    from PIL import Image
except Exception:
    Image = None


def size_of(p: pathlib.Path):
    if Image is None:
        return 0, 0
    try:
        with Image.open(p) as im:
            return im.width, im.height
    except Exception:
        return 0, 0


plants = []
loose = []
counts = {}
seen = set()
for top in TOP_ORDER:
    top_dir = ROOT / top
    if not top_dir.is_dir():
        continue
    if top in ("特殊花草", "特殊树木"):
        # 特殊类按挑战分子目录，但个别单株（如 047_星珊瑚）会直接躺在分类根下
        folders = []
        for sub in sorted(top_dir.iterdir()):
            if not sub.is_dir():
                continue
            if re.match(r"^\d+_", sub.name):
                folders.append(sub)
            else:
                folders.extend(p for p in sorted(sub.iterdir()) if p.is_dir())
    else:
        folders = [p for p in sorted(top_dir.iterdir()) if p.is_dir()]
    for folder in folders:
        m = re.match(r"^(\d+)_(.+)$", folder.name)
        if not m:
            continue
        gid, name = int(m.group(1)), m.group(2)
        if folder in seen:
            continue
        files = sorted([p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in (".png", ".webp", ".jpg", ".jpeg")])
        stages = []
        for p in files:
            sm = re.search(r"阶段\s*(\d+)", p.stem)
            if sm:
                w, h = size_of(p)
                stages.append({"n": int(sm.group(1)), "path": str(p.relative_to(ROOT)), "w": w, "h": h})
        stages.sort(key=lambda s: s["n"])
        singles = [p for p in files if not re.search(r"阶段\s*(\d+)", p.stem)]
        seen.add(folder)
        plants.append({
            "gid": gid,
            "no": gid,
            "name": name,
            "folder": str(folder.relative_to(ROOT)),
            "top": top,
            "stages": stages,
            "single": str(singles[0].relative_to(ROOT)) if (singles and not stages) else None,
        })
        counts[top] = counts.get(top, 0) + 1

plants.sort(key=lambda p: p["gid"])
# 仙子目录的编号和四季目录会撞号（如 090），卡片的 gid 必须唯一，另用 no 记原始编号
for i, p in enumerate(plants, 1):
    p["gid"] = i
data = {"plants": plants, "loose": loose, "cats": [t for t in TOP_ORDER if counts.get(t)]}

html = HTML.read_text(encoding="utf-8")
lines = html.split("\n")
out = []
stage_total = sum(len(p["stages"]) for p in plants)
for line in lines:
    if line.startswith("const DATA = "):
        out.append("const DATA = " + json.dumps(data, ensure_ascii=False) + ";")
    elif '<div class="tabs" id="tabs">' in line:
        tabs = ['<button class="tab on" data-tab="全部">全部<span class="c">%d</span></button>' % len(plants)]
        for t in data["cats"]:
            tabs.append('<button class="tab" data-tab="%s">%s<span class="c">%d</span></button>' % (t, t, counts[t]))
        out.append('  <div class="tabs" id="tabs">' + "".join(tabs) + "</div>")
    elif 'class="meta">' in line and "个树种" in line:
        out.append('    <div class="meta">%d 个树种 · %d 张阶段图</div>' % (len(plants), stage_total))
    elif "String(p.gid).padStart(3,'0').includes(k)||p.gid===Number(k)" in line:
        out.append(line.replace("String(p.gid).padStart(3,'0').includes(k)||p.gid===Number(k)",
                                "String(p.no).padStart(3,'0').includes(k)||p.no===Number(k)"))
    elif '${String(p.gid).padStart(3,\'0\')}</span>' in line:
        out.append(line.replace('${String(p.gid).padStart(3,\'0\')}', '${String(p.no).padStart(3,\'0\')}'))
    else:
        out.append(line)

HTML.write_text("\n".join(out), encoding="utf-8")
print("plants", len(plants), "stages", stage_total, "cats", {k: counts[k] for k in data["cats"]})
