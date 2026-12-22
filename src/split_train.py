"""Clean the web images and split them into train / validation."""
import csv
import random
from pathlib import Path

from PIL import Image

from common import CLASSES, dhash, hamming

WEB, TEST = Path("data/web_raw"), Path("data/test")


def main():
    web = []
    for cls in CLASSES:
        for p in sorted((WEB / cls).glob("*.jpg")):
            web.append({"file": f"{cls}/{p.name}", "label": cls, "h": dhash(Image.open(p))})
    test_h = [dhash(Image.open(TEST / r["file"]))
              for r in csv.DictReader(open(TEST / "manifest.csv", encoding="utf-8"))]

    # 1) near-identical duplicates inside the web set (also across classes)
    kept = []
    for w in web:
        if all(hamming(w["h"], k["h"]) > 4 for k in kept):
            kept.append(w)
    print(f"web images: {len(web)} | after removing duplicates: {len(kept)}")

    # 2) leakage check against the test set
    leak = [w for w in kept if any(hamming(w["h"], t) <= 6 for t in test_h)]
    kept = [w for w in kept if w not in leak]
    print("web images too similar to a test photo (removed):", len(leak))

    # 3) group near-duplicates (union-find, distance <= 10)
    parent = list(range(len(kept)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a in range(len(kept)):
        for b in range(a + 1, len(kept)):
            if hamming(kept[a]["h"], kept[b]["h"]) <= 10:
                parent[find(a)] = find(b)
    for i, w in enumerate(kept):
        w["group"] = find(i)

    # 4) stratified group split: shuffle groups of each class, fill validation to ~20%
    rng = random.Random(0)
    for cls in CLASSES:
        items = [w for w in kept if w["label"] == cls]
        groups = sorted({w["group"] for w in items})
        rng.shuffle(groups)
        n_val, val_groups = 0, set()
        for g in groups:
            if n_val >= 0.2 * len(items):
                break
            val_groups.add(g)
            n_val += sum(w["group"] == g for w in items)
        for w in items:
            w["split"] = "val" if w["group"] in val_groups else "train"
    # a group spanning two classes goes wholly to the split of its first member
    first = {}
    for w in kept:
        first.setdefault(w["group"], w["split"])
        w["split"] = first[w["group"]]

    with open("data/splits.csv", "w", newline="", encoding="utf-8") as f:
        wr = csv.DictWriter(f, fieldnames=["file", "label", "split", "group"])
        wr.writeheader()
        for w in kept:
            wr.writerow({k: w[k] for k in ["file", "label", "split", "group"]})
    for s in ("train", "val"):
        counts = {c: sum(w["split"] == s and w["label"] == c for w in kept) for c in CLASSES}
        print(s, counts, "total", sum(counts.values()))


if __name__ == "__main__":
    main()
