"""
Tokenise every data source and write data/processed/{train,val}.pt.

    python -m scripts.prepare_data
"""
import argparse

from minillm.config import load_config
from minillm.data import prepare_dataset
from minillm.tokenizer import BPETokenizer


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--config", default=None)
    args = ap.parse_args()
    cfg = load_config(args.config)
    tok = BPETokenizer.load(cfg.paths.resolve("tokenizer_path"))
    prepare_dataset(cfg, tok)


if __name__ == "__main__":
    main()
