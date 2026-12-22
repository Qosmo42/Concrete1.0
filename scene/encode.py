"""Turns a folder of transparent PNG frames into a looping AVIF: encode.py <folder> <out.avif> <fps> <dark|light>
The page colour is painted in, since a transparent film is four times the size."""
import sys
from pathlib import Path
from PIL import Image

folder, out, fps, theme = Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]), sys.argv[4]
# GitHub's dark page is 13,17,23. One more red here comes out as 13,17,22 once a browser has decoded it.
page, quality = ((14, 17, 23), 42) if theme == "dark" else ((255, 255, 255), 36)


def frame(path):
    cut = Image.open(path).convert("RGBA")
    full = Image.new("RGB", cut.size, page)
    full.paste(cut, (0, 0), cut)
    return full


files = sorted(folder.glob("*.png"))
more = {"save_all": True, "append_images": (frame(f) for f in files[1:]), "duration": round(1000 / fps)} if len(files) > 1 else {}
frame(files[0]).save(out, "AVIF", quality=quality, speed=6, subsampling="4:2:0", range="limited", **more)
