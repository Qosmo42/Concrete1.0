"""把 Theme 拆件里的「地面」贴到专注页截图里，看土地效果（仅预览，不改应用）"""
from PIL import Image
import os

BASE_DIR = r"C:\Users\divin\OneDrive\Desktop\TomaPlan植物原始素材\_专注模式\Theme\拆件"
QA = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"

ground = Image.open(os.path.join(BASE_DIR, r"theme_6\01_地面_3072x748.webp")).convert("RGBA")
glow = Image.open(os.path.join(BASE_DIR, r"theme_6\05_光晕_520x232.webp")).convert("RGBA")

# 用 alpha>16 的紧致包围盒，算出真实的「可见块」尺寸
def tight(im, thr=16):
    a = im.split()[-1].point(lambda v: 255 if v > thr else 0)
    return a.getbbox()

gb = tight(ground)
ground_c = ground.crop(gb)
glow_c = glow.crop(tight(glow, 8))

def place(base_path, out_path, plant_x, plant_base_y, width, glow_scale=1.0, glow_alpha=1.0, ground_alpha=1.0):
    base = Image.open(base_path).convert("RGBA")
    # 地面：目标宽度，等比
    gw = width
    gh = round(gw * ground_c.height / ground_c.width)
    g = ground_c.resize((gw, gh), Image.LANCZOS)
    if ground_alpha < 1.0:
        a = g.split()[-1].point(lambda v: int(v * ground_alpha))
        g.putalpha(a)
    gx = round(plant_x - gw / 2)
    gy = round(plant_base_y - gh * 0.02)  # 顶边几乎贴住根部

    layer = base.copy()
    if glow_scale:
        lw = round(gw * glow_scale)
        lh = round(lw * glow_c.height / glow_c.width)
        gl = glow_c.resize((lw, lh), Image.LANCZOS)
        if glow_alpha < 1.0:
            a = gl.split()[-1].point(lambda v: int(v * glow_alpha))
            gl.putalpha(a)
        layer.alpha_composite(gl, (round(plant_x - lw / 2), round(plant_base_y - lh / 2)))
    layer.alpha_composite(g, (gx, gy))
    layer.convert("RGB").save(out_path, quality=95)
    print("saved", out_path, "ground", gw, gh, "at", gx, gy)

A = os.path.join(QA, "bg114-a.png")
B = os.path.join(QA, "bg114-b.png")

# 樱花：根部约 (818, 620)；猫尾柳：约 (838, 617)
place(A, os.path.join(QA, "land-a1.png"), 818, 620, 420, glow_scale=0.72, glow_alpha=0.55)
place(B, os.path.join(QA, "land-b1.png"), 838, 617, 420, glow_scale=0.72, glow_alpha=0.55)
# 备选：只用地面、不加光晕；地面再收小一点
place(A, os.path.join(QA, "land-a2.png"), 818, 620, 330, glow_scale=0, ground_alpha=0.95)
