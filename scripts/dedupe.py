"""Group near-duplicate photos in raw/ and keep one per group.

Rule :
  two photos are duplicates if they were taken <= 3 s apart (same burst),
  OR their 64-bit dHash differs in <= 4 bits (visually near-identical).
  Photos are processed in capture order; a photo is dropped if it is a duplicate of a photo
  already kept (no chaining). The earliest photo wins.

Usage:
    python scripts/dedupe.py --raw raw            # dry run: prints groups, writes dup_groups.jpg
    python scripts/dedupe.py --raw raw --apply    # moves extras to raw_removed_duplicates/<class>/
Nothing is deleted; moved files can be put back by hand.
"""
import argparse
import shutil
from datetime import datetime
from pathlib import Path

from PIL import Image, ImageOps

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass

EXTS = {".jpg", ".jpeg", ".png", ".heic"}
MAX_SECONDS = 3
MAX_HAMMING = 4


def dhash(img, size=8):
    g = img.convert("L").resize((size + 1, size), Image.BILINEAR)
    px = list(g.tobytes())
    bits = 0
    for r in range(size):
        for c in range(size):
            bits = (bits << 1) | (px[r * (size + 1) + c] > px[r * (size + 1) + c + 1])
    return bits


def taken_at(img):
    exif = img.getexif()
    ts = exif.get_ifd(0x8769).get(36867) or exif.get(306)
    try:
        return datetime.strptime(ts, "%Y:%m:%d %H:%M:%S").timestamp()
    except (TypeError, ValueError):
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="raw")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--seconds", type=float, default=MAX_SECONDS,
                    help="burst window; 0 disables the time rule")
    ap.add_argument("--hamming", type=int, default=MAX_HAMMING)
    args = ap.parse_args()
    raw = Path(args.raw)

    items = []
    for p in sorted(raw.glob("*/*")):
        if p.suffix.lower() not in EXTS:
            continue
        img = Image.open(p)
        t = taken_at(img)
        img = ImageOps.exif_transpose(img)
        items.append({"path": p, "cls": p.parent.name, "t": t, "h": dhash(img)})

    # Greedy, in capture order: a photo is a duplicate if it is <= MAX_SECONDS from,
    # or <= MAX_HAMMING bits from, a photo ALREADY KEPT. No chaining: a long burst keeps
    # one photo per 3-second window instead of collapsing into one photo.
    order = sorted(items, key=lambda x: (x["t"] is None, x["t"] or 0, x["path"].name))
    kept, dup_of = [], {}
    for it in order:
        hit = None
        for k in kept:
            burst = it["t"] is not None and k["t"] is not None and abs(it["t"] - k["t"]) <= args.seconds
            if burst or bin(it["h"] ^ k["h"]).count("1") <= args.hamming:
                hit = k
                break
        if hit is None:
            kept.append(it)
        else:
            dup_of.setdefault(id(hit), [hit]).append(it)
    dup_groups = list(dup_of.values())   # first element = kept photo

    n_remove = sum(len(g) - 1 for g in dup_groups)
    cross = [g for g in dup_groups if len({x["cls"] for x in g}) > 1]
    print(f"photos: {len(items)} | duplicate groups: {len(dup_groups)} | "
          f"to remove: {n_remove} | would remain: {len(items) - n_remove}")
    if cross:
        print(f"{len(cross)} groups span DIFFERENT labels (same moment labeled differently):")
        for g in cross:
            print("   ", [f'{x["cls"]}/{x["path"].name}' for x in g])

    # contact sheet: one row per group, first image = the one kept
    th, rows = 160, dup_groups[:60]
    if rows:
        width = max(len(g) for g in rows) * th
        sheet = Image.new("RGB", (min(width, 12 * th), th * len(rows)), "white")
        for r, g in enumerate(rows):
            for c, x in enumerate(g[:12]):
                im = ImageOps.exif_transpose(Image.open(x["path"])).convert("RGB")
                im.thumbnail((th - 6, th - 6))
                sheet.paste(im, (c * th + 3, r * th + 3))
        sheet.save("dup_groups.jpg", quality=85)
        print("contact sheet: dup_groups.jpg (first photo in each row is kept)")

    after = {}
    for it in items:
        after[it["cls"]] = after.get(it["cls"], 0) + 1
    for g in dup_groups:
        for x in g[1:]:
            after[x["cls"]] -= 1
    print("per class after removal:", dict(sorted(after.items())))

    if args.apply:
        for g in dup_groups:
            for x in g[1:]:
                dst = Path("raw_removed_duplicates") / x["cls"]
                dst.mkdir(parents=True, exist_ok=True)
                shutil.move(str(x["path"]), dst / x["path"].name)
        print(f"moved {n_remove} files to raw_removed_duplicates/")


if __name__ == "__main__":
    main()
