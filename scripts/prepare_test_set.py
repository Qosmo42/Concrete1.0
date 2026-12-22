import argparse
import csv
import hashlib
import shutil
from pathlib import Path

from PIL import Image, ImageOps

try:  # iPhone HEIC support, optional: pip install pillow-heif
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass

CLASSES = ["sleeping", "eating", "grooming", "sitting", "lying_awake", "playing"]
EXTS = {".jpg", ".jpeg", ".png", ".heic"}
MAX_SIDE = 1024          # long side of the repo copy, in pixels
DUP_HAMMING = 6          # dHash distance at or below this = near-duplicate candidate
DUP_SECONDS = 10         # photos taken this close in time = burst candidate
BURST_GAP = 10           # a new burst starts after a gap of more than this many seconds


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def dhash(img, size=8):
    """Difference hash: 64 bits that barely change for near-identical photos."""
    g = img.convert("L").resize((size + 1, size), Image.BILINEAR)
    px = list(g.tobytes())  # one byte per pixel in mode "L"
    bits = 0
    for row in range(size):
        for col in range(size):
            left = px[row * (size + 1) + col]
            right = px[row * (size + 1) + col + 1]
            bits = (bits << 1) | (left > right)
    return bits


def taken_at(img):
    """EXIF DateTimeOriginal as 'YYYY:MM:DD HH:MM:SS', or '' if missing."""
    exif = img.getexif()
    sub = exif.get_ifd(0x8769)  # Exif sub-IFD
    return sub.get(36867) or exif.get(306) or ""


def to_seconds(ts):
    from datetime import datetime
    try:
        return datetime.strptime(ts, "%Y:%m:%d %H:%M:%S").timestamp()
    except (ValueError, TypeError):
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="raw")
    ap.add_argument("--out", default="data/test")
    args = ap.parse_args()
    raw, out = Path(args.raw), Path(args.out)

    for cls in CLASSES:  # start clean, so photos removed from raw/ disappear here too
        shutil.rmtree(out / cls, ignore_errors=True)
    rows = []
    for cls in CLASSES:
        files = sorted(p for p in (raw / cls).glob("*") if p.suffix.lower() in EXTS)
        (out / cls).mkdir(parents=True, exist_ok=True)
        for i, src in enumerate(files):
            img = Image.open(src)
            ts = taken_at(img)
            make = img.getexif().get(271, "")      # camera make, e.g. Apple
            model = img.getexif().get(272, "")     # camera model
            img = ImageOps.exif_transpose(img).convert("RGB")  # apply rotation, then drop EXIF
            img.thumbnail((MAX_SIDE, MAX_SIDE))
            name = f"{cls}_{i:03d}.jpg"
            img.save(out / cls / name, "JPEG", quality=92)   # saved without exif => no GPS
            rows.append({
                "file": f"{cls}/{name}",
                "label": cls,
                "original_name": src.name,
                "original_sha256": sha256(src),
                "taken_at": ts,
                "camera": f"{make} {model}".strip(),
                "dhash": f"{dhash(img):016x}",
            })

    # burst_id: photos taken <= BURST_GAP s after the previous photo share a burst.
    # Used for the cluster (burst-level) bootstrap, because burst photos are correlated.
    timed = sorted((r for r in rows if to_seconds(r["taken_at"]) is not None),
                   key=lambda r: to_seconds(r["taken_at"]))
    burst, prev = -1, None
    for r in timed:
        t = to_seconds(r["taken_at"])
        if prev is None or t - prev > BURST_GAP:
            burst += 1
        r["burst_id"] = burst
        prev = t
    for r in rows:
        if "burst_id" not in r:
            burst += 1
            r["burst_id"] = burst

    with open(out / "manifest.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    # Near-duplicate candidates across the WHOLE test set (also across classes,
    # which would mean a labeling inconsistency).
    pairs = []
    for a in range(len(rows)):
        for b in range(a + 1, len(rows)):
            ra, rb = rows[a], rows[b]
            ham = bin(int(ra["dhash"], 16) ^ int(rb["dhash"], 16)).count("1")
            ta, tb = to_seconds(ra["taken_at"]), to_seconds(rb["taken_at"])
            close = ta is not None and tb is not None and abs(ta - tb) <= DUP_SECONDS
            if ham <= DUP_HAMMING or close:
                pairs.append({"a": ra["file"], "b": rb["file"], "hamming": ham,
                              "seconds_apart": "" if not close else abs(ta - tb)})
    with open(out / "near_duplicates.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["a", "b", "hamming", "seconds_apart"])
        w.writeheader()
        w.writerows(pairs)

    counts = {c: sum(r["label"] == c for r in rows) for c in CLASSES}
    no_date = sum(not r["taken_at"] for r in rows)
    print("photos per class:", counts, "| total:", len(rows))
    print("near-duplicate pairs to review:", len(pairs))
    print("bursts (clusters for the burst-level bootstrap):", burst + 1)
    if no_date:
        print(f"WARNING: {no_date} photos have no EXIF date - not originals. Remove them from raw/:")
        for r in rows:
            if not r["taken_at"]:
                print("   ", r["label"] + "/" + r["original_name"])


if __name__ == "__main__":
    main()
