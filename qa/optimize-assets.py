from pathlib import Path
from PIL import Image
import shutil

ROOT = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
ASSETS = ROOT / "app" / "assets"
BACKUP = ROOT / "qa" / "asset-backup-20261116"
BACKUP.mkdir(parents=True, exist_ok=True)

# 1) 花园背景：显示高度约 420px，按 1.5 倍屏也只需要 630px；保留 1280x720 足够。
for name in ("flower-garden.png", "tree-garden.png"):
    src = ASSETS / "gardens" / name
    dst = BACKUP / "gardens" / name
    dst.parent.mkdir(parents=True, exist_ok=True)
    if not dst.exists():
        shutil.copy2(src, dst)
    im = Image.open(src).convert("RGB")
    im = im.resize((1280, 720), Image.Resampling.LANCZOS)
    im.save(src, "PNG", optimize=True)
    print(f"{name}: {src.stat().st_size} bytes  {im.size}")

# 2) 植物贴图：实际显示 69 / 104px，1.5 倍屏最多 156px；统一缩到最长边 256px。
total_before = 0
total_after = 0
count = 0
for src in sorted((ASSETS / "plants").rglob("*.webp")):
    rel = src.relative_to(ASSETS / "plants")
    dst = BACKUP / "plants" / rel
    dst.parent.mkdir(parents=True, exist_ok=True)
    if not dst.exists():
        shutil.copy2(src, dst)
    before = src.stat().st_size
    total_before += before
    im = Image.open(src).convert("RGBA")
    im.thumbnail((256, 256), Image.Resampling.LANCZOS)
    im.save(src, "WEBP", quality=92, method=6)
    after = src.stat().st_size
    total_after += after
    count += 1
print(f"plants: {count} files, {total_before} -> {total_after} bytes")
print(f"backup: {BACKUP}")
