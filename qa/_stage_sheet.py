import os
from PIL import Image, ImageDraw, ImageFont
ROOT = r"app\assets\plants"
OUT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景\06_各阶段立绘对齐.png"
F = ImageFont.truetype("msyh.ttc", 20)
FT = ImageFont.truetype("msyh.ttc", 22)
picks = [("spring", "玫瑰"), ("winter", "草莓马卡龙"), ("spring", "蓝花")]
CELL, TITLE, NAME, PAD = 210, 36, 28, 14
rows = []
for season, name in picks:
    d = os.path.join(ROOT, season, name)
    fs = sorted([f for f in os.listdir(d) if f.startswith("stage")])
    if os.path.exists(os.path.join(d, "withered.webp")):
        fs.append("withered.webp")
    rows.append((f"{name}  ({season})", [os.path.join(d, f) for f in fs], [f.replace(".webp", "") for f in fs]))
maxn = max(len(r[1]) for r in rows)
W = PAD + maxn * (CELL + PAD)
H = PAD + len(rows) * (TITLE + CELL + NAME + PAD)
sheet = Image.new("RGB", (W, H), (250, 250, 247))
dr = ImageDraw.Draw(sheet)
for i, (title, files, names) in enumerate(rows):
    y = PAD + i * (TITLE + CELL + NAME + PAD)
    dr.text((PAD, y), title, fill=(30, 45, 30), font=FT)
    for j, (fp, nm) in enumerate(zip(files, names)):
        x = PAD + j * (CELL + PAD)
        top = y + TITLE
        im = Image.open(fp).convert("RGBA").resize((CELL, CELL), Image.LANCZOS)
        bg = Image.new("RGBA", (CELL, CELL), (255, 255, 255, 255))
        dd = ImageDraw.Draw(bg)
        for by in range(0, CELL, 24):
            for bx in range(0, CELL, 24):
                if (bx // 24 + by // 24) % 2:
                    dd.rectangle([bx, by, bx + 23, by + 23], fill=(238, 240, 234, 255))
        bg.alpha_composite(im)
        sheet.paste(bg.convert("RGB"), (x, top))
        yy = top + int(CELL * 0.995) - 1
        dr.line([(x, yy), (x + CELL, yy)], fill=(226, 40, 40), width=2)
        dr.text((x + 2, top + CELL + 4), nm, fill=(90, 100, 90), font=F)
sheet.save(OUT)
print(sheet.size)
