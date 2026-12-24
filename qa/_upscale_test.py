import os, io
from PIL import Image, ImageFilter
base = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\plants"
samples = ["spring/玫瑰/stage04.webp", "spring/樱花/stage07.webp", "autumn/枫树/stage01.webp", "spring/蓝花/stage04.png"]
def up(im, target=960):
    w,h = im.size
    s = target / max(w,h)
    nw, nh = round(w*s), round(h*s)
    r = im.resize((nw,nh), Image.LANCZOS)
    r = r.filter(ImageFilter.UnsharpMask(radius=1.1, percent=55, threshold=2))
    canvas = Image.new("RGBA", (target,target), (0,0,0,0))
    canvas.paste(r, ((target-nw)//2, target-nh))
    return canvas
for rel in samples:
    fp = os.path.join(base, rel.replace("/", os.sep))
    im = Image.open(fp).convert("RGBA")
    big = up(im)
    for q in (86, 90, 94):
        buf = io.BytesIO()
        big.save(buf, "WEBP", quality=q, method=6, alpha_quality=100)
        print("%-24s %sx%s %6.1fKB -> 960 q%d %6.1fKB" % (rel, im.size[0], im.size[1], os.path.getsize(fp)/1024, q, buf.tell()/1024))