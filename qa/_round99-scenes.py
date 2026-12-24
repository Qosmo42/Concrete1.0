import io, os, shutil, urllib.request
from PIL import Image

ROOT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
FOCUS = os.path.join(ROOT, "app", "assets", "focus")
BACKUP = os.path.join(ROOT, "qa", "backup", "focus-98")
os.makedirs(BACKUP, exist_ok=True)

JOBS = [
    ("scene_snow.webp", "https://aka.doubaocdn.com/s/1zmVvGFY0e"),
    ("scene_pond.webp", "https://aka.doubaocdn.com/s/FT0pSldoTz"),
]

for name, url in JOBS:
    dst = os.path.join(FOCUS, name)
    bak = os.path.join(BACKUP, name)
    if not os.path.exists(bak):
        shutil.copy2(dst, bak)
    raw = urllib.request.urlopen(url, timeout=90).read()
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    print(name, "src", im.size)
    im.save(dst, "WEBP", quality=86, method=6)
    print(" ->", os.path.getsize(dst), "B", Image.open(dst).size)
