"""One-command inference demo on new photos."""
import argparse
import json
from pathlib import Path

import torch
from PIL import Image, ImageOps

from common import CLASSES
from data import eval_tf
from models import build


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("paths", nargs="+")
    ap.add_argument("--weights", default="weights/weights/resnet18_best.pt")
    ap.add_argument("--threshold", type=float, default=None)
    ap.add_argument("--no-temperature", action="store_true")
    a = ap.parse_args()

    R = json.load(open("results/results.json"))
    T = 1.0 if a.no_temperature else R["finetuned"]["calibration_per_seed"][0]["T"]
    thr = a.threshold if a.threshold is not None else R["selective_finetuned"][0]["threshold"]

    model = build("resnet18", len(CLASSES))
    model.load_state_dict(torch.load(a.weights, map_location="cpu"))
    model.eval()
    tf = eval_tf()

    files = []
    for p in map(Path, a.paths):
        files += sorted(q for q in p.iterdir() if q.suffix.lower() in {".jpg", ".jpeg", ".png"}) if p.is_dir() else [p]
    print(f"temperature T={T:.3f}, abstain if confidence < {thr:.3f}")
    for f in files:
        x = tf(ImageOps.exif_transpose(Image.open(f)).convert("RGB")).unsqueeze(0)
        with torch.no_grad():
            p = torch.softmax(model(x)[0] / T, dim=0)
        conf, idx = p.max(0)
        top3 = ", ".join(f"{CLASSES[i]} {p[i]:.2f}" for i in p.argsort(descending=True)[:3])
        verdict = CLASSES[idx] if conf >= thr else "ABSTAIN (unsure)"
        print(f"{f.name}: {verdict:18s} | top-3: {top3}")


if __name__ == "__main__":
    main()
