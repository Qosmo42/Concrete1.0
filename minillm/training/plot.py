"""Loss-curve visualisation (matplotlib, headless)."""

from __future__ import annotations

import json
from pathlib import Path


def plot_history(history: list[dict], out_path: str | Path) -> Path:
    import matplotlib

    matplotlib.use("Agg")  # no window needed
    import matplotlib.pyplot as plt

    steps = [h["step"] for h in history]
    fig, ax = plt.subplots(figsize=(8, 4.5))
    ax.plot(steps, [h["train_loss"] for h in history], label="train loss", marker="o", ms=3)
    ax.plot(steps, [h["val_loss"] for h in history], label="validation loss", marker="o", ms=3)
    ax.set_xlabel("optimisation step")
    ax.set_ylabel("cross-entropy loss (nats)")
    ax.set_title("MiniLLM training")
    ax.grid(alpha=0.3)
    ax.legend()
    fig.tight_layout()
    out_path = Path(out_path)
    fig.savefig(out_path, dpi=120)
    plt.close(fig)
    return out_path


def plot_metrics_file(metrics_path: str | Path, out_path: str | Path | None = None) -> Path:
    metrics_path = Path(metrics_path)
    history = json.loads(metrics_path.read_text())["history"]
    return plot_history(history, out_path or metrics_path.with_name("loss.png"))
