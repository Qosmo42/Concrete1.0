"""
End-to-end pipeline used by both the CLI (scripts/train.py) and the API (/train):

    synthetic data -> tokenizer -> tokenised dataset -> training
"""

from __future__ import annotations

import threading

from ..config import PROJECT_ROOT, ProjectConfig
from ..data import TokenStream, iter_tokenizer_texts, prepare_dataset
from ..data.synthetic import generate_all
from ..tokenizer import BPETokenizer
from .trainer import ProgressCallback, Trainer


def run_pipeline(
    cfg: ProjectConfig,
    regenerate_data: bool = False,
    retrain_tokenizer: bool = False,
    callback: ProgressCallback | None = None,
    stop_event: threading.Event | None = None,
) -> dict:
    cb = callback or (lambda info: None)
    gen_dir = cfg.paths.resolve("generated_dir")
    if regenerate_data or not (gen_dir / "tool_calls.jsonl").exists():
        cb({"event": "stage", "stage": "generating synthetic data"})
        generate_all(cfg, PROJECT_ROOT)

    tok_path = cfg.paths.resolve("tokenizer_path")
    if retrain_tokenizer or not tok_path.exists():
        cb({"event": "stage", "stage": "training tokenizer"})
        tok = BPETokenizer.train(iter_tokenizer_texts(cfg), cfg.tokenizer.vocab_size, cfg.tokenizer.min_frequency)
        tok.save(tok_path)
    else:
        tok = BPETokenizer.load(tok_path)

    cb({"event": "stage", "stage": "tokenising dataset"})
    prepare_dataset(cfg, tok, verbose=False)  # always re-run: cheap and keeps data in sync with the tokenizer
    proc = cfg.paths.resolve("processed_dir")
    train_data = TokenStream.load(proc / "train.pt")
    val_data = TokenStream.load(proc / "val.pt")

    cb({"event": "stage", "stage": "training model"})
    trainer = Trainer(cfg, tok, train_data, val_data, callback=callback, stop_event=stop_event)
    return trainer.train()
