"""
Generate synthetic tool-calling and QA conversations into data/generated/.

    python -m scripts.generate_data
"""
import argparse

from minillm.config import PROJECT_ROOT, load_config
from minillm.data.synthetic import generate_all


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--config", default=None)
    args = ap.parse_args()
    cfg = load_config(args.config)
    counts = generate_all(cfg, PROJECT_ROOT)
    print(f"Generated {counts} conversations in {cfg.paths.resolve('generated_dir')}")


if __name__ == "__main__":
    main()
