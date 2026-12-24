# -*- coding: utf-8 -*-
"""植物阶段立绘体检：同一株里有没有「两段是同一张图」，以及各段内容对不对得上原始素材。

由来：2.5.21「阶段立绘 A/B/C 收尾」那次批量改动把 20 株的第 2 段换成了下一段的图，
结果第 2 段与第 3 段（或最后一段）长得一模一样，专注模式里阶段推进时看着像「贴图不变」。

用法：
  python qa/plant-stage-art-audit.py              # 只查株内重复
  python qa/plant-stage-art-audit.py --origin     # 再和桌面原始素材逐段比对，输出错位清单

判读标准（裁掉透明边后缩到 64×64 的灰度平均绝对差）：
  < 2.0   基本是同一张图（回填前的坏图典型值 0.0 ~ 1.4）
 2 ~ 5    同株相邻段的细微生长差异，正常
  > 15    明显不是同一张图
"""
from __future__ import annotations

import json
import os
import re
import sys
from itertools import combinations

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, "app")
SRC = r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材"
DUP_MIN = 2.0
MATCH_MAX = 4.0
S = 64

_cache = {}


def sig(path):
    if path not in _cache:
        im = Image.open(path).convert("RGBA")
        bbox = im.split()[-1].point(lambda v: 255 if v > 24 else 0).getbbox()
        if bbox:
            im = im.crop(bbox)
        w, h = im.size
        side = max(w, h)
        canvas = Image.new("RGBA", (side, side), (255, 255, 255, 0))
        canvas.paste(im, ((side - w) // 2, (side - h) // 2))
        bg = Image.new("RGBA", (side, side), (255, 255, 255, 255))
        flat = Image.alpha_composite(bg, canvas).convert("L").resize((S, S), Image.LANCZOS)
        _cache[path] = list(flat.get_flattened_data()) if hasattr(flat, "get_flattened_data") else list(flat.getdata())
    return _cache[path]


def diff(a, b):
    return sum(abs(x - y) for x, y in zip(a, b)) / len(a)


def plants():
    text = open(os.path.join(APP, "data", "plants.js"), encoding="utf-8").read()
    for line in text.splitlines():
        if ' id: "' not in line or "stages: [" not in line:
            continue
        yield {
            "name": re.search(r'name: "([^"]+)"', line).group(1),
            "season": re.search(r'season: "([^"]+)"', line).group(1),
            "stages": re.findall(r'"(assets/plants/[^"]+)"', line.split("stages: [")[1].split("]")[0]),
        }


def main():
    want_origin = "--origin" in sys.argv
    orig = {}
    if want_origin:
        html = open(os.path.join(SRC, "分阶段图鉴.html"), encoding="utf-8").read()
        marker = "const DATA = "
        i = html.index(marker) + len(marker)
        data = json.loads(html[i:html.index("\n", i)].strip().rstrip(";"))
        orig = {p["name"].strip(): p for p in data["plants"]}

    dups, misplaced, checked = [], [], 0
    for p in plants():
        files = [os.path.join(APP, s.replace("/", os.sep)) for s in p["stages"]]
        files = [f for f in files if os.path.exists(f)]
        if len(files) != len(p["stages"]):
            print("缺图：%s" % p["name"])
        sigs = [sig(f) for f in files]
        checked += 1
        for a, b in combinations(range(len(files)), 2):
            v = diff(sigs[a], sigs[b])
            if v < DUP_MIN:
                dups.append((p["season"], p["name"], a + 1, b + 1, round(v, 1)))

        if not want_origin:
            continue
        o = orig.get(p["name"])
        if not o:
            continue
        ostages = {s["n"]: os.path.join(SRC, s["path"]) for s in o["stages"]}
        ostages = {n: f for n, f in ostages.items() if os.path.exists(f)}
        for k, s in enumerate(sigs):
            best, bestv = None, 1e9
            for n, f in ostages.items():
                v = diff(s, sig(f))
                if v < bestv:
                    best, bestv = n, v
            # 素材库里后段本身就有近似重复（如迎客松第 5/6 段几乎同图），
            # 只有「和本源段也对不上、且最佳匹配明显更近」才算真的放错。
            own = ostages.get(k + 1)
            ownv = diff(s, sig(own)) if own else 1e9
            if bestv < MATCH_MAX and best != k + 1 and bestv < ownv - 0.5:
                misplaced.append((p["season"], p["name"], k + 1, best, round(bestv, 1), round(ownv, 1)))

    print("核对 %d 株" % checked)
    print("株内重复（差 < %.1f）：%d 处" % (DUP_MIN, len(dups)))
    for season, name, a, b, v in dups:
        print("  %-4s %-14s 第%d段 ≈ 第%d段（%.1f）" % (season, name, a, b, v))
    if want_origin:
        print("与原始素材错位：%d 处" % len(misplaced))
        for season, name, k, n, v, ownv in misplaced:
            print("  %-4s %-14s 第%d段 实为原始第%d段（%.1f；本源段 %.1f）" % (season, name, k, n, v, ownv))
    return 0 if not misplaced else 1


if __name__ == "__main__":
    raise SystemExit(main())
