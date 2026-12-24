import io, urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
path = ROOT + r"\app\assets\focus\scene_pond.webp"

raw = urllib.request.urlopen("https://aka.doubaocdn.com/s/FT0pSldoTz", timeout=90).read()
im = Image.open(io.BytesIO(raw)).convert("RGB")
w, h = im.size

dx = int(round(0.075 * w))    # 内容右移，让水坑落到画面正中
dy = int(round(-0.035 * h))   # 内容上移，坑口贴着植物脚
pad = max(dx, abs(dy)) + 8

a = np.asarray(im)
p = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), mode="reflect")
out = p[pad - dy:pad - dy + h, pad - dx:pad - dx + w]
img = Image.fromarray(out)

# 平移后四周是镜像出来的边：左侧和下方本来就是虚化前景，用大半径模糊 + 渐变盖住接缝
blur = img.filter(ImageFilter.GaussianBlur(14))
mask = Image.new("L", (w, h), 0)
d = ImageDraw.Draw(mask)
band = 200
for i in range(band):
    d.line([(i, 0), (i, h)], fill=int(255 * (1 - i / band)))
band2 = 110
for i in range(band2):
    y = h - 1 - i
    d.line([(0, y), (w, y)], fill=max(int(255 * (1 - i / band2)), 0))
img = Image.composite(blur, img, mask)
img = img.filter(ImageFilter.GaussianBlur(0.4))
img.save(path, "WEBP", quality=88, method=6)
print("shifted", dx, dy, img.size)

chk = img.copy()
dr = ImageDraw.Draw(chk)
dr.line([(w // 2, 0), (w // 2, h)], fill=(255, 0, 0), width=4)
dr.line([(0, int(h * 0.602)), (w, int(h * 0.602))], fill=(255, 0, 0), width=4)
chk.resize((w // 2, h // 2), Image.LANCZOS).save(ROOT + r"\qa\pond-grid3.jpg", quality=90)
