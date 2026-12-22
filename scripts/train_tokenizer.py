"""
Train the byte-level BPE tokenizer on all configured data sources.

    python -m scripts.train_tokenizer [--vocab-size 4096]
"""
import argparse
import time

from minillm.config import load_config
from minillm.data import iter_tokenizer_texts
from minillm.tokenizer import BPETokenizer


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--config", default=None)
    ap.add_argument("--vocab-size", type=int, default=None)
    args = ap.parse_args()
    cfg = load_config(args.config)
    vocab_size = args.vocab_size or cfg.tokenizer.vocab_size

    t0 = time.time()
    tok = BPETokenizer.train(iter_tokenizer_texts(cfg), vocab_size, cfg.tokenizer.min_frequency, verbose=True)
    path = cfg.paths.resolve("tokenizer_path")
    tok.save(path)
    print(f"Learned {len(tok.merges)} merges -> vocab size {tok.vocab_size} in {time.time() - t0:.1f}s")
    print(f"Saved tokenizer to {path}")

    sample = 'What is 20% off $150? <|tool_call|>{"name":"calculate_price"}'
    ids = tok.encode(sample)
    print("\nExample:", sample)
    print("Token IDs:", ids)
    print("Tokens:   ", [tok.token_to_str(i) for i in ids])
    print("Decoded:  ", tok.decode(ids))


if __name__ == "__main__":
    main()
