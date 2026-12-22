"""Train one model on the web train split; select the best epoch by web-validation macro-F1.
    python src/train.py --model resnet18 --lr 3e-4 --epochs 12 --seed 0
    python src/train.py --model scratch  --lr 1e-3 --epochs 30 --seed 0
"""
import argparse
import csv
import platform
import sys
import time
import traceback
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from sklearn.metrics import f1_score
from torch.utils.data import DataLoader

from common import CLASSES, set_seed
from data import eval_tf, train_tf, web_split
from models import build, n_params


def run_logits(model, loader, device):
    model.eval()
    out, ys, files = [], [], []
    with torch.no_grad():
        for x, y, f in loader:
            with torch.autocast(device.type, enabled=device.type == "cuda"):
                out.append(model(x.to(device)).float().cpu())
            ys.append(y)
            files += list(f)
    return torch.cat(out).numpy(), torch.cat(ys).numpy(), files


def save_logits(path, files, y, logits):
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["file", "y"] + [f"logit_{c}" for c in CLASSES])
        for fi, yi, li in zip(files, y, logits):
            w.writerow([fi, int(yi)] + [f"{v:.6f}" for v in li])


def log_experiment(row):
    path = Path("experiments.csv")
    new = not path.exists()
    with open(path, "a", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(row.keys()))
        if new:
            w.writeheader()
        w.writerow(row)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", choices=["scratch", "resnet18"], required=True)
    ap.add_argument("--lr", type=float, required=True)
    ap.add_argument("--epochs", type=int, required=True)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--bs", type=int, default=64)
    ap.add_argument("--note", default="")
    a = ap.parse_args()

    run_id = f"{a.model}_lr{a.lr:g}_s{a.seed}"
    out = Path("runs") / run_id
    out.mkdir(parents=True, exist_ok=True)
    row = {"run_id": run_id, "model": a.model, "lr": a.lr, "epochs": a.epochs, "seed": a.seed,
           "batch_size": a.bs, "status": "failed", "best_epoch": "", "val_macro_f1": "",
           "val_acc": "", "params": "", "train_time_s": "",
           "gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu",
           "torch": torch.__version__, "python": platform.python_version(),
           "command": "python " + " ".join(sys.argv), "note": a.note}
    t0 = time.time()
    try:
        set_seed(a.seed)
        torch.backends.cudnn.benchmark = False
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        g = torch.Generator().manual_seed(a.seed)  # fixes the shuffling order
        train_dl = DataLoader(web_split("train", train_tf()), batch_size=a.bs, shuffle=True,
                              num_workers=2, generator=g, drop_last=True)
        val_dl = DataLoader(web_split("val", eval_tf()), batch_size=128, num_workers=2)

        model = build(a.model, len(CLASSES)).to(device)
        row["params"] = n_params(model)
        loss_fn = nn.CrossEntropyLoss()  # softmax + negative log-likelihood of the true class
        opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=1e-4)
        sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=a.epochs * len(train_dl))
        scaler = torch.amp.GradScaler(enabled=device.type == "cuda")

        best, hist = -1.0, []
        for ep in range(1, a.epochs + 1):
            model.train()
            tot, n = 0.0, 0
            for x, y, _ in train_dl:
                x, y = x.to(device), y.to(device)
                opt.zero_grad()
                with torch.autocast(device.type, enabled=device.type == "cuda"):
                    loss = loss_fn(model(x), y)
                scaler.scale(loss).backward()   # backprop: gradients of the loss w.r.t. weights
                scaler.step(opt)
                scaler.update()
                sched.step()
                tot += loss.item() * len(y)
                n += len(y)
            logits, y_val, files = run_logits(model, val_dl, device)
            pred = logits.argmax(1)
            f1 = f1_score(y_val, pred, average="macro", labels=range(len(CLASSES)), zero_division=0)
            acc = float((pred == y_val).mean())
            hist.append({"epoch": ep, "train_loss": tot / n, "val_macro_f1": f1, "val_acc": acc})
            print(f"[{run_id}] epoch {ep:2d} loss {tot / n:.4f} val macro-F1 {f1:.4f} acc {acc:.4f}")
            if f1 > best:  # model selection on validation only
                best = f1
                torch.save(model.state_dict(), out / "best.pt")
                save_logits(out / "val_logits.csv", files, y_val, logits)
                row.update(best_epoch=ep, val_macro_f1=round(f1, 4), val_acc=round(acc, 4))

        with open(out / "history.csv", "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(hist[0].keys()))
            w.writeheader()
            w.writerows(hist)
        row["status"] = "ok"
    except Exception:
        traceback.print_exc()
        row["note"] = (row["note"] + " | " + traceback.format_exc().splitlines()[-1]).strip(" |")
    finally:
        row["train_time_s"] = round(time.time() - t0, 1)
        log_experiment(row)
    if row["status"] != "ok":
        sys.exit(1)


if __name__ == "__main__":
    main()
