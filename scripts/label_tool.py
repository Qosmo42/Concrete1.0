"""Keyboard labeling tool for the phone test set.

Step 1: shows photos one by one. Press a key, the next photo appears.
    1 sleeping   2 lying_awake   3 sitting   4 eating   5 grooming   6 playing
    0 EXCLUDE: eyes not visible / can't tell
    7 EXCLUDE: both cats in frame / two actions you can't rank
    8 EXCLUDE: privacy (faces, documents, address)
    9 EXCLUDE: near-duplicate of a photo already kept (burst)
    Left arrow / BackSpace = go back one photo and relabel it
    Esc = save and quit (you can resume later, labeled photos are skipped)
  Decisions are saved to labels.csv after every key press.

Step 2 (--apply): COPIES the kept originals into raw/<class>/ and writes raw/excluded.csv with the reason for every excluded photo.
Then run: python scripts/prepare_test_set.py --raw raw --out data/test
"""
import argparse
import csv
import shutil
from pathlib import Path

from PIL import Image, ImageOps

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass

KEYS = {
    "1": "sleeping", "2": "lying_awake", "3": "sitting",
    "4": "eating", "5": "grooming", "6": "playing",
    "0": "EXCLUDE_eyes_not_visible", "7": "EXCLUDE_two_cats_or_ambiguous",
    "8": "EXCLUDE_privacy", "9": "EXCLUDE_duplicate",
}
EXTS = {".jpg", ".jpeg", ".png", ".heic"}
HELP = ("1 sleeping  2 lying_awake  3 sitting  4 eating  5 grooming  6 playing   |   "
        "0 excl:eyes  7 excl:2 cats/ambig  8 excl:privacy  9 excl:duplicate   |   "
        "<- back   Esc quit\n"
        "Rules: sleeping = both eyes closed. Action beats posture "
        "(grooming > eating > playing > lying/sitting). Half-open eyes = awake.")


def load_labels(path):
    if not path.exists():
        return {}
    with open(path, newline="", encoding="utf-8") as f:
        return {r["file"]: r["label"] for r in csv.DictReader(f)}


def save_labels(path, labels):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["file", "label"])
        for k in sorted(labels):
            w.writerow([k, labels[k]])


def apply(src, labels, raw):
    excluded = []
    present = {p.name for p in src.iterdir()}
    skipped = [n for n in labels if n not in present]
    if skipped:
        print(f"skipping {len(skipped)} labeled files that are not in {src} "
              "(labeled from another folder)")
    labels = {n: l for n, l in labels.items() if n in present}
    for name, label in sorted(labels.items()):
        if label.startswith("EXCLUDE"):
            excluded.append((name, label.replace("EXCLUDE_", "")))
            continue
        dst = raw / label
        dst.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src / name, dst / name)   # copy2 keeps file timestamps; EXIF is inside the file
    raw.mkdir(exist_ok=True)
    # append to excluded.csv so a second batch does not erase the first batch's reasons
    log = raw / "excluded.csv"
    old = {}
    if log.exists():
        with open(log, newline="", encoding="utf-8") as f:
            old = {r["original_name"]: r["reason"] for r in csv.DictReader(f)}
    old.update(dict(excluded))
    with open(log, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["original_name", "reason"])
        w.writerows(sorted(old.items()))
    kept = {}
    for label in labels.values():
        kept[label] = kept.get(label, 0) + 1
    print("counts:", dict(sorted(kept.items())))
    print("kept:", sum(v for k, v in kept.items() if not k.startswith("EXCLUDE")),
          "| excluded:", len(excluded))


class App:
    def __init__(self, root, files, labels, labels_path):
        self.root, self.files, self.labels, self.labels_path = root, files, labels, labels_path
        # start at the first unlabeled photo (resume support)
        self.i = next((k for k, p in enumerate(files) if p.name not in labels), len(files))
        import tkinter as tk
        self.info = tk.Label(root, font=("Segoe UI", 13), justify="left")
        self.info.pack(anchor="w")
        tk.Label(root, text=HELP, font=("Segoe UI", 10), fg="#555", justify="left").pack(anchor="w")
        self.canvas = tk.Label(root)
        self.canvas.pack()
        root.bind("<Key>", self.on_key)
        self.show()

    def counts(self):
        c = {}
        for v in self.labels.values():
            if not v.startswith("EXCLUDE"):
                c[v] = c.get(v, 0) + 1
        return "  ".join(f"{k}:{c.get(k, 0)}" for k in list(KEYS.values())[:6])

    def show(self):
        if self.i >= len(self.files):
            self.info.config(text=f"DONE - all {len(self.files)} labeled.  {self.counts()}\n"
                                  "Press Esc, then run with --apply")
            self.canvas.config(image="")
            return
        p = self.files[self.i]
        img = ImageOps.exif_transpose(Image.open(p)).convert("RGB")
        h = self.root.winfo_screenheight() - 220
        img.thumbnail((int(h * 1.6), h))
        from PIL import ImageTk
        self.tkimg = ImageTk.PhotoImage(img)
        self.canvas.config(image=self.tkimg)
        prev = self.labels.get(p.name, "-")
        self.info.config(text=f"[{self.i + 1}/{len(self.files)}]  {p.name}   current label: {prev}"
                              f"\n{self.counts()}")

    def on_key(self, e):
        if e.keysym == "Escape":
            save_labels(self.labels_path, self.labels)
            self.root.destroy()
        elif e.keysym in ("Left", "BackSpace"):
            self.i = max(0, self.i - 1)
            self.show()
        elif e.char in KEYS and self.i < len(self.files):
            self.labels[self.files[self.i].name] = KEYS[e.char]
            save_labels(self.labels_path, self.labels)
            self.i += 1
            self.show()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True, help="folder with the original photos")
    ap.add_argument("--labels", default="labels.csv")
    ap.add_argument("--raw", default="raw")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    src, labels_path = Path(args.src), Path(args.labels)
    labels = load_labels(labels_path)
    if args.apply:
        apply(src, labels, Path(args.raw))
        return
    files = sorted(p for p in src.iterdir() if p.suffix.lower() in EXTS)
    import tkinter as tk
    root = tk.Tk()
    root.title("Cat activity labeling")
    root.state("zoomed") if root.tk.call("tk", "windowingsystem") == "win32" else None
    App(root, files, labels, labels_path)
    root.mainloop()


if __name__ == "__main__":
    main()
