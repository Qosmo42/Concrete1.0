"""FINAL evaluation step: run saved models on the phone test set, once, and save logits."""
import argparse
from pathlib import Path

import torch
from torch.utils.data import DataLoader

from common import CLASSES
from data import eval_tf, test_set
from models import build
from train import run_logits, save_logits


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", nargs="+", required=True)
    a = ap.parse_args()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    dl = DataLoader(test_set(eval_tf()), batch_size=128, num_workers=2)
    for run in a.runs:
        run = Path(run)
        name = run.name.split("_")[0]
        model = build(name, len(CLASSES)).to(device)
        model.load_state_dict(torch.load(run / "best.pt", map_location=device))
        logits, y, files = run_logits(model, dl, device)
        save_logits(run / "test_logits.csv", files, y, logits)
        print(run, "test accuracy (argmax):", round(float((logits.argmax(1) == y).mean()), 4))


if __name__ == "__main__":
    main()
