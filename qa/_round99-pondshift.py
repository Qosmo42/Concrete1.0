import numpy as np
from PIL import Image, ImageFilter

path = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus\scene_pond.webp"
im = Image.open(path).convert("RGB")
w, h = im.size
dx = int(round(0.075 * w))   # 内容右移，让水坑落到画面正中
dy = int(round(-0.035 * h))  # 内容上移，坑口贴着植物脚
pad = max(dx, abs(dy)) + 8

a = np.asarray(im)
p = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), mode="reflect")
# out(x,y) = in(x - dx, y - dy) → 起点 (pad - dx, pad + dy)
x0 = pad - dx
y0 = pad - dy
out = p[y0:y0 + h, x0:x0 + w]
img = Image.fromarray(out).filter(ImageFilter.GaussianBlur(0.4))
img.save(path, "WEBP", quality=88, method=6)
print("shifted", dx, dy, img.size)

# 复核：叠加中线与脚点
d = img.copy()
from PIL import ImageDraw
dr = ImageDraw.Draw(d)
dr.line([(w // 2, 0), (w // 2, h)], fill=(255, 0, 0), width=4)
dr.line([(0, int(h * 0.602)), (w, int(h * 0.602))], fill=(255, 0, 0), width=4)
d.resize((w // 2, h // 2), Image.LANCZOS).save(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\pond-grid2.jpg", quality=90)
