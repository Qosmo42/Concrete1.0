"""
Re-draw the loss curve from checkpoints/metrics.json.

    python -m scripts.plot_loss
"""
from minillm.config import load_config
from minillm.training.plot import plot_metrics_file


def main() -> None:
    cfg = load_config()
    path = plot_metrics_file(cfg.paths.resolve("checkpoint_dir") / "metrics.json")
    print(f"Saved {path}")


if __name__ == "__main__":
    main()
