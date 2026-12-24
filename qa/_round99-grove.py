import io, os, shutil, urllib.request
from PIL import Image, ImageFilter

ROOT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
GARD = os.path.join(ROOT, "app", "assets", "gardens")
BACKUP = os.path.join(ROOT, "qa", "backup", "gardens-98")
os.makedirs(BACKUP, exist_ok=True)

dst = os.path.join(GARD, "grove-garden.png")
bak = os.path.join(BACKUP, "grove-garden.png")
if not os.path.exists(bak):
    shutil.copy2(dst, bak)

raw = urllib.request.urlopen("https://aka.doubaocdn.com/s/l3Ty2Jun8M", timeout=90).read()
im = Image.open(io.BytesIO(raw)).convert("RGB")
print("src", im.size)

W = 2080
H = round(W * 800 / 2080)
im = im.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.6))
im.save(dst, "PNG", optimize=True)
size = os.path.getsize(dst)
print("truecolor", im.size, size, "B")

if size > 1_100_000:
    q = im.quantize(colors=200, method=Image.MEDIANCUT, dither=Image.NONE)
    q.save(dst, "PNG", optimize=True)
    print("palette200", os.path.getsize(dst), "B")
print("final", os.path.getsize(dst), "B")
