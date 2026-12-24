from pathlib import Path
from PIL import Image, ImageEnhance, ImageFilter

root = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2")
out = root / "app" / "assets" / "focus"
out.mkdir(parents=True, exist_ok=True)
for season in ("spring", "summer", "autumn", "winter"):
    src = root / "qa" / "gen-bg" / (season + ".png")
    img = Image.open(src).convert("RGB")
    # 目标画布 16:9；先按比例填满再居中裁切，避免拉变形
    w, h = img.size
    target_ratio = 1920 / 1080
    ratio = w / h
    if ratio > target_ratio:
        nw = int(round(h * target_ratio))
        left = (w - nw) // 2
        img = img.crop((left, 0, left + nw, h))
    else:
        nh = int(round(w / target_ratio))
        top = (h - nh) // 2
        img = img.crop((0, top, w, top + nh))
    img = img.resize((1920, 1080), Image.LANCZOS)
    # 预模糊：运行时不再对全屏图层做 blur()，画面更柔也省一次全屏滤镜
    img = img.filter(ImageFilter.GaussianBlur(1.6))
    img = ImageEnhance.Color(img).enhance(0.96)
    img = ImageEnhance.Contrast(img).enhance(0.98)
    dst = out / ("bg_" + season + ".webp")
    img.save(dst, "WEBP", quality=82, method=6)
    print(season, dst.name, dst.stat().st_size)
