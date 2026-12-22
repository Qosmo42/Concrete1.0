"""
Train MiniLLM from randomly initialised weights.

    python -m scripts.train                      # full default run
    python -m scripts.train --max-steps 300      # quick experiment
    python -m scripts.train --n-layer 6 --n-embd 384 --lr 6e-4
    python -m scripts.train --regenerate-data --retrain-tokenizer

The whole pipeline runs: synthetic data -> tokenizer -> dataset -> training.
Checkpoints, metrics.json and loss.png are written to checkpoints/.
"""
import argparse

from minillm.config import load_config
from minillm.training import run_pipeline


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", default=None, help="JSON config file (default: config/default.json)")
    ap.add_argument("--max-steps", type=int)
    ap.add_argument("--batch-size", type=int)
    ap.add_argument("--lr", type=float, dest="learning_rate")
    ap.add_argument("--eval-interval", type=int)
    ap.add_argument("--device", choices=["auto", "mps", "cuda", "cpu"])
    ap.add_argument("--n-layer", type=int)
    ap.add_argument("--n-head", type=int)
    ap.add_argument("--n-embd", type=int)
    ap.add_argument("--block-size", type=int)
    ap.add_argument("--dropout", type=float)
    ap.add_argument("--regenerate-data", action="store_true")
    ap.add_argument("--retrain-tokenizer", action="store_true")
    a = ap.parse_args()

    train = {k: v for k, v in {"max_steps": a.max_steps, "batch_size": a.batch_size,
             "learning_rate": a.learning_rate, "eval_interval": a.eval_interval, "device": a.device}.items()
             if v is not None}
    model = {k: v for k, v in {"n_layer": a.n_layer, "n_head": a.n_head, "n_embd": a.n_embd,
             "block_size": a.block_size, "dropout": a.dropout}.items() if v is not None}
    if a.max_steps is not None:  # keep warmup short for quick experiments
        train.setdefault("warmup_steps", min(100, a.max_steps // 10))
    cfg = load_config(a.config, {"train": train, "model": model})
    run_pipeline(cfg, regenerate_data=a.regenerate_data, retrain_tokenizer=a.retrain_tokenizer)


if __name__ == "__main__":
    main()
