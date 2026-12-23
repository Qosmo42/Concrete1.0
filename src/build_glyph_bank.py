"""Builds a lightweight per-character visual matching bank (CNN 128-d + HOG stroke shape).

Extracts up to SAMPLES_PER_CHAR preprocessed images per character label from:
  - Brahmi:     data/Brahmi/<char_label>/*
  - Devanagari: data/Devanagari/Train/<char_label>/*
  - Tamil:      data/Tamil/usr_*/*.tiff (grouped by leading 3-digit HP Labs class ID)

No model retraining is performed — this reuses the existing trained CNN's `embedding` layer
and the existing `common.hog_features()` descriptor.
Saves models/glyph_bank.npz with:
  - cnn_embeddings: (N, 128) float32 L2-normalized mean CNN embeddings per character
  - hog_embeddings: (N, 1764) float32 L2-normalized mean HOG descriptors per character
  - scripts:        (N,) unicode array ("Brahmi", "Devanagari", "Tamil")
  - labels:         (N,) unicode display labels
  - thumbs:         (N, 64, 64) uint8 representative preprocessed glyph thumbnails
"""
import random
import re
from collections import defaultdict

import numpy as np
import tensorflow as tf
from common import ROOT, DATA, load_image, hog_features

VALID_EXTS = {".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff"}
SAMPLES_PER_CHAR = 15
SEED = 42


def collect_char_files():
    groups = []  # list of (script, label, [Path, ...])

    # 1. Brahmi: 23 character subfolders
    b_dir = DATA / "Brahmi"
    for sub in sorted(p for p in b_dir.iterdir() if p.is_dir()):
        files = [p for p in sub.rglob("*") if p.suffix.lower() in VALID_EXTS]
        if files:
            groups.append(("Brahmi", sub.name, files))

    # 2. Devanagari: 49 Unicode character subfolders inside Train/
    d_dir = DATA / "Devanagari" / "Train"
    if not d_dir.exists():
        d_dir = DATA / "Devanagari"
    for sub in sorted(p for p in d_dir.iterdir() if p.is_dir()):
        files = [p for p in sub.rglob("*") if p.suffix.lower() in VALID_EXTS]
        if files:
            groups.append(("Devanagari", sub.name, files))

    # 3. Tamil: 156 HP Labs IWFHR-06 classes grouped by filename numeric prefix (e.g., 000t01.tiff)
    t_dir = DATA / "Tamil"
    by_id = defaultdict(list)
    for p in t_dir.rglob("*"):
        if p.suffix.lower() in VALID_EXTS:
            m = re.match(r"^(\d+)", p.stem)
            if m:
                by_id[m.group(1)].append(p)
    for cid in sorted(by_id):
        groups.append(("Tamil", f"Tamil #{cid}", by_id[cid]))

    return groups


def l2_norm(v, axis=-1):
    n = np.linalg.norm(v, axis=axis, keepdims=True)
    return v / np.clip(n, 1e-12, None)


def main():
    rng = random.Random(SEED)
    cnn = tf.keras.models.load_model(ROOT / "models" / "cnn_model.keras")
    emb_model = tf.keras.Model(cnn.inputs, cnn.get_layer("embedding").output)

    groups = collect_char_files()
    print(f"Found {len(groups)} character classes across all 3 scripts.")

    all_cnn, all_hog, all_scripts, all_labels, all_thumbs = [], [], [], [], []
    counts = defaultdict(int)

    for script, label, files in groups:
        chosen = list(files)
        rng.shuffle(chosen)
        imgs = []
        for p in chosen:
            if len(imgs) >= SAMPLES_PER_CHAR:
                break
            try:
                imgs.append(load_image(p))
            except Exception:
                continue
        if not imgs:
            continue
        arr = np.array(imgs, dtype="float32")

        # CNN 128-d centroid
        c_vecs = l2_norm(emb_model.predict(arr[..., None], verbose=0))
        c_cent = l2_norm(c_vecs.mean(axis=0))

        # HOG 1764-d stroke-shape centroid (great for matching exact letter shape!)
        h_vecs = l2_norm(hog_features(arr))
        h_cent = l2_norm(h_vecs.mean(axis=0))

        # Pick the single cleanest representative glyph closest to the HOG shape centroid
        rep_idx = int(np.argmax(h_vecs @ h_cent))
        thumb = (arr[rep_idx] * 255).clip(0, 255).astype("uint8")

        all_cnn.append(c_cent.astype("float32"))
        all_hog.append(h_cent.astype("float32"))
        all_scripts.append(script)
        all_labels.append(label)
        all_thumbs.append(thumb)
        counts[script] += 1

    out_path = ROOT / "models" / "glyph_bank.npz"
    np.savez_compressed(
        out_path,
        cnn_embeddings=np.array(all_cnn, dtype="float32"),
        hog_embeddings=np.array(all_hog, dtype="float32"),
        scripts=np.array(all_scripts),
        labels=np.array(all_labels),
        thumbs=np.array(all_thumbs, dtype="uint8"),
    )
    size_kb = out_path.stat().st_size / 1024
    print(f"Saved {out_path} ({size_kb:.1f} KB) | Total classes: {len(all_cnn)} | Breakdown: {dict(counts)}")


if __name__ == "__main__":
    main()
