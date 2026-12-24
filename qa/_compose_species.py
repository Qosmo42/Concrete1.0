# 用 PIL 离线合成：新草塘背景 + 指定立绘 + 土地层，四张拼一张对比图
import json
import os
import re

from PIL import Image, ImageDraw

ROOT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
QA = os.path.join(ROOT, "qa")
APP = os.path.join(ROOT, "app")

# ---- 读 gap 表 ----
txt = open(os.path.join(APP, "data", "plant-art-gap.js"), encoding="utf-8").read()
GAP = {}
for m in re.finditer(r'"([^"]+)":\s*([0-9.]+)', txt):
    GAP[m.group(1)] = float(m.group(2))

# ---- 画布几何（1626×949 窗口实测）----
WIN_W, WIN_H = 1626, 949
STACK_W, STACK_H = 417, 570
STACK_BOTTOM = 572          # 距窗口顶端
CX = WIN_W // 2
LAND_W_RATIO = 0.84
LAND_DOWN = 0.50            # translateY(50%)

def background(crop=True):
    bg = Image.open(os.path.join(APP, "assets", "focus", "scene_pond.webp")).convert("RGB")
    s = max(WIN_W / bg.width, WIN_H / bg.height)
    nw, nh = round(bg.width * s), round(bg.height * s)
    bg = bg.resize((nw, nh), Image.LANCZOS)
    left = (nw - WIN_W) // 2
    top = round((nh - WIN_H) * 0.58)
    return bg.crop((left, top, left + WIN_W, top + WIN_H)).convert("RGBA")

def compose(species, stage):
    rel = "assets/plants/%s/%s/stage%02d.webp" % (species.split("_")[0], species.split("_")[1], stage)
    art = Image.open(os.path.join(APP, rel)).convert("RGBA")
    # object-fit: contain, object-position: center bottom, 放进 STACK_W×STACK_H
    k = min(STACK_W / art.width, STACK_H / art.height)
    aw, ah = round(art.width * k), round(art.height * k)
    art = art.resize((aw, ah), Image.LANCZOS)

    canvas = background()
    # 土地层
    land = Image.open(os.path.join(APP, "assets", "focus", "land_pond.webp")).convert("RGBA")
    lw = round(STACK_W * LAND_W_RATIO)
    lh = round(land.height * lw / land.width)
    land = land.resize((lw, lh), Image.LANCZOS)
    lx = CX - lw // 2
    ly = STACK_BOTTOM - lh + round(lh * LAND_DOWN)
    canvas.alpha_composite(land, (lx, ly))
    # 立绘：底边贴 STACK_BOTTOM，再按留白往下补
    gap = GAP.get(rel, 0.0)
    shift = round(gap * min(STACK_W, STACK_H))
    ax = CX - aw // 2
    ay = STACK_BOTTOM - ah + shift
    canvas.alpha_composite(art, (ax, ay))
    return canvas.convert("RGB"), (ax, ay, aw, ah), (lx, ly, lw, lh)

SPECIES = [
    ("spring_樱花", 7),
    ("spring_郁金香", 4),
    ("spring_竹子", 4),
    ("spring_四叶草", 4),
]

tiles = []
for sp, st in SPECIES:
    try:
        img, artbox, landbox = compose(sp, st)
    except Exception as e:
        print("skip", sp, st, e)
        continue
    tiles.append((sp + " stage%02d" % st, img, artbox, landbox))
    print(sp, st, "art", artbox, "land", landbox)

# 只取中间 620×720 区域做对比
CW, CH = 620, 720
sheet = Image.new("RGB", (CW * 2, CH * 2), (245, 245, 245))
d = ImageDraw.Draw(sheet)
for i, (name, img, *_rest) in enumerate(tiles):
    crop = img.crop((CX - CW // 2, STACK_BOTTOM - 620, CX + CW // 2, STACK_BOTTOM + 100))
    crop = crop.resize((CW, CH), Image.LANCZOS)
    x, y = (i % 2) * CW, (i // 2) * CH
    sheet.paste(crop, (x, y))
    d.rectangle([x, y, x + CW - 1, y + 30], fill=(20, 20, 20))
    d.text((x + 10, y + 9), name, fill=(255, 255, 255))
out = os.path.join(QA, "land_species_sheet.png")
sheet.save(out)
print("saved", out, sheet.size)
