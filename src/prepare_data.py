"""Reads data/<Script>/**/*.png|jpg, builds ONE fixed train/val/test split
and saves it to data.npz. SVM and CNN both use this file, so their
accuracy numbers are directly comparable."""
import random
import numpy as np
from sklearn.model_selection import train_test_split
from common import ROOT, DATA, CLASSES, load_image

MAX_PER_CLASS = 3000          # keeps classes balanced; lower it if training is slow
EXTS = {".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff"}

rng = random.Random(42)
X, y = [], []
for ci, name in enumerate(CLASSES):
    files = [p for p in (DATA / name).rglob("*") if p.suffix.lower() in EXTS]
    if not files:
        raise SystemExit(f"No images found in data/{name}/")
    rng.shuffle(files)
    files = files[:MAX_PER_CLASS]
    print(f"{name}: using {len(files)} images")
    for p in files:
        try:
            X.append(load_image(p)); y.append(ci)
        except Exception as e:
            print("skipped", p, e)

X = np.array(X, dtype="float32"); y = np.array(y)
Xtr, Xtmp, ytr, ytmp = train_test_split(X, y, test_size=0.3, stratify=y, random_state=42)
Xva, Xte, yva, yte = train_test_split(Xtmp, ytmp, test_size=0.5, stratify=ytmp, random_state=42)
np.savez_compressed(ROOT / "data.npz", Xtr=Xtr, ytr=ytr, Xva=Xva, yva=yva, Xte=Xte, yte=yte)
print("train/val/test:", len(Xtr), len(Xva), len(Xte))
