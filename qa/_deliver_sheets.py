from PIL import Image, ImageDraw, ImageFont
OUT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景"
F = ImageFont.truetype("msyh.ttc", 26)
F2 = ImageFont.truetype("msyh.ttc", 22)

# 1) 四套 2x2
src = Image.open(r"qa\r101-align.png").convert("RGB")
pad, cw, ch, lab = 18, 1780, 1033, 26
panels = []
for i in range(4):
    col, row = i % 2, i // 2
    x = pad + col * (cw + pad)
    y = pad + row * (ch + lab) + lab
    panels.append(src.crop((x, y, x + cw, y + ch)))

S = 0.7
pw, ph = int(cw * S), int(ch * S)
labels = ["草地 meadow", "草塘 pond", "海底 underwater", "雪原 snow"]
TOP, GAP = 40, 14
sheet = Image.new("RGB", (pw * 2 + GAP * 3, (ph + TOP) * 2 + GAP * 3), (246, 246, 242))
d = ImageDraw.Draw(sheet)
for i, im in enumerate(panels):
    col, row = i % 2, i // 2
    x = GAP + col * (pw + GAP)
    y = GAP + row * (ph + TOP + GAP)
    d.text((x + 2, y), labels[i], fill=(38, 52, 38), font=F)
    sheet.paste(im.resize((pw, ph), Image.LANCZOS), (x, y + TOP))
sheet.save(OUT + r"\04_四套坑位对齐_实装.png")
print("sheet4", sheet.size)

# 2) 空状态 2 行
src2 = Image.open(r"qa\r103.png").convert("RGB")
sh, sw = 915, 1559
pans = [src2.crop((16, 42, 16 + sw, 42 + sh)), src2.crop((16, 987, 16 + sw, 987 + sh))]
S2 = 0.72
pw2, ph2 = int(sw * S2), int(sh * S2)
s2 = Image.new("RGB", (pw2 + GAP * 2, (ph2 + TOP) * 2 + GAP * 3), (246, 246, 242))
d2 = ImageDraw.Draw(s2)
for i, (im, lb) in enumerate(zip(pans, ["空状态 · 草地", "空状态 · 海底"])):
    y = GAP + i * (ph2 + TOP + GAP)
    d2.text((GAP + 2, y), lb, fill=(38, 52, 38), font=F)
    s2.paste(im.resize((pw2, ph2), Image.LANCZOS), (GAP, y + TOP))
s2.save(OUT + r"\05_空状态_只有一行字.png")
print("sheet5", s2.size)
