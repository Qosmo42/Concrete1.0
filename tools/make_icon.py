"""Rebuilds the icon from the original mark (tools/icon_source.jpg): SVG (potracer), PNG and multi-size ICO. Needs: pip install potracer pillow numpy"""
import numpy as np, potrace
from PIL import Image, ImageDraw
src = Image.open("tools/icon_source.jpg").convert("L")
a = np.array(src) < 128
bm = potrace.Bitmap(a)
pl = bm.trace(turdsize=20, alphamax=1.0, opttolerance=0.4)
d = []
for c in pl:
    s = c.start_point; d.append(f"M{s.x:.1f},{s.y:.1f}")
    for seg in c.segments:
        if seg.is_corner:
            d.append(f"L{seg.c.x:.1f},{seg.c.y:.1f}L{seg.end_point.x:.1f},{seg.end_point.y:.1f}")
        else:
            d.append(f"C{seg.c1.x:.1f},{seg.c1.y:.1f} {seg.c2.x:.1f},{seg.c2.y:.1f} {seg.end_point.x:.1f},{seg.end_point.y:.1f}")
    d.append("Z")
path = "".join(d)
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#50B4F5"/><stop offset="1" stop-color="#0067C0"/></linearGradient></defs>
<path fill="url(#g)" fill-rule="evenodd" d="{path}"/></svg>
'''
open("src/wmcp/assets/icon.svg","w").write(svg)
# raster from the same mask, supersampled
S = 1024
mask = src.point(lambda v: 255 - v)  # alpha
def grad(size, c0, c1):
    t = (np.add.outer(np.arange(size), np.arange(size)) / (2.0 * (size - 1)))[..., None]
    arr = (np.array(c0) * (1 - t) + np.array(c1) * t).astype("uint8")
    return Image.fromarray(arr, "RGB")
def make(kind):
    if kind == "blue":
        im = grad(S, (0x50,0xB4,0xF5), (0x00,0x67,0xC0))
    else:  # four Windows-style colours in quadrants, soft
        im = Image.new("RGB", (S,S)); dr = ImageDraw.Draw(im)
        dr.rectangle((0,0,S//2,S//2), fill="#F25022"); dr.rectangle((S//2,0,S,S//2), fill="#7FBA00")
        dr.rectangle((0,S//2,S//2,S), fill="#00A4EF"); dr.rectangle((S//2,S//2,S,S), fill="#FFB900")
    im = im.convert("RGBA"); im.putalpha(mask)
    # pad to square with margin
    pad = Image.new("RGBA", (S, S), (0,0,0,0)); k = int(S*0.86); r = im.resize((k,k), Image.LANCZOS)
    pad.paste(r, ((S-k)//2, (S-k)//2), r); return pad
for kind in ("blue", "quad"):
    im = make(kind); im.resize((512,512), Image.LANCZOS).save(f"/tmp/icon_{kind}.png")
im = make("blue")
im.resize((256,256), Image.LANCZOS).save("src/wmcp/assets/star.ico", sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
print(len(path))
