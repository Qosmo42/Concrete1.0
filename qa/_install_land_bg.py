import os, shutil
from PIL import Image

app = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
qa = os.path.join(app, "qa")
foc = os.path.join(app, "app", "assets", "focus")
ground = r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材\_专注模式\地面"

pairs = [
    ("meadow", "_gen_meadow.png", "草地晨光.webp"),
    ("pond", "_gen_pond.png", "草塘暖阳.webp"),
    ("underwater", "_gen_underwater.png", "海底静水.webp"),
    ("snow", "_gen_snow.png", "雪原初雪.webp"),
]

for key, gen, land in pairs:
    # 背景：保留旧文件，写入新图
    src = Image.open(os.path.join(qa, gen)).convert("RGB")
    w, h = 1920, 1080
    # 等比裁切到 16:9
    sr = src.width / src.height
    tr = w / h
    if sr > tr:
        nw = int(src.height * tr)
        src = src.crop(((src.width - nw) // 2, 0, (src.width + nw) // 2, src.height))
    else:
        nh = int(src.width / tr)
        src = src.crop((0, (src.height - nh) // 2, src.width, (src.height + nh) // 2))
    src = src.resize((w, h), Image.LANCZOS)
    dst = os.path.join(foc, "scene_%s.webp" % key)
    bak = os.path.join(foc, "scene_%s.pre-land-%s.webp" % (key, "20261205"))
    if os.path.exists(dst) and not os.path.exists(bak):
        shutil.copy2(dst, bak)
    src.save(dst, "WEBP", quality=88, method=6)
    print("bg", key, os.path.getsize(dst))

    # 土地层
    g = Image.open(os.path.join(ground, land)).convert("RGBA")
    out = os.path.join(foc, "land_%s.webp" % key)
    g.save(out, "WEBP", quality=92, method=6)
    print("land", key, g.size, os.path.getsize(out))
