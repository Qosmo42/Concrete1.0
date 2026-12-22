"""
Dataset preparation: documents -> token IDs + loss mask -> train.pt / val.pt

Steps
-----
1. Load every source listed in the config (repeating sources with weight > 1).
2. Shuffle documents and split them into train / validation sets.
   We split by DOCUMENT, not by token, so the same paragraph never appears
   in both sets (otherwise validation loss would look better than it is).
3. Tokenise each document:
      text  -> <|bos|> text <|eos|>         (every token is a target)
      chat  -> chat template (see chat_format.py) with a loss mask
4. Concatenate all documents of a split into one long stream and save it.

Why one long stream? The model is trained on random windows of
`block_size` tokens. Packing documents end-to-end wastes no space on
padding; the <|bos|>/<|eos|> markers tell the model where documents start/end.
"""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Iterator

import torch

from ..chat_format import encode_segments, render_conversation
from ..config import PROJECT_ROOT, ProjectConfig
from .formats import Document, document_texts, load_source


def collect_documents(cfg: ProjectConfig, with_weights: bool = True) -> list[Document]:
    docs: list[Document] = []
    for src in cfg.data.sources:
        path = Path(src.path)
        path = path if path.is_absolute() else PROJECT_ROOT / path
        loaded = load_source(path, src.format)
        docs.extend(loaded * (max(1, src.weight) if with_weights else 1))
    return docs


def iter_tokenizer_texts(cfg: ProjectConfig) -> Iterator[str]:
    for doc in collect_documents(cfg, with_weights=True):
        yield from document_texts(doc)


def tokenize_document(tokenizer, doc: Document, mask_prompt: bool) -> tuple[list[int], list[int]]:
    if doc["kind"] == "text":
        ids = [tokenizer.bos_id] + tokenizer.encode(doc["text"], allow_special=False) + [tokenizer.eos_id]
        return ids, [0] + [1] * (len(ids) - 1)
    return encode_segments(tokenizer, render_conversation(doc["messages"]), mask_prompt=mask_prompt)


def prepare_dataset(cfg: ProjectConfig, tokenizer, verbose: bool = True) -> dict:
    docs = collect_documents(cfg)
    if not docs:
        raise ValueError("No training documents found. Check data.sources in the config.")

    # Split unique documents first so duplicates (from weights) stay on one side.
    unique: dict[str, Document] = {}
    counts: dict[str, int] = {}
    for d in docs:
        key = json.dumps(d, sort_keys=True)
        unique.setdefault(key, d)
        counts[key] = counts.get(key, 0) + 1
    keys = list(unique)
    rng = random.Random(cfg.data.seed)
    rng.shuffle(keys)
    n_val = max(1, int(len(keys) * cfg.data.val_fraction))
    split = {"val": keys[:n_val], "train": keys[n_val:]}

    out_dir = cfg.paths.resolve("processed_dir")
    out_dir.mkdir(parents=True, exist_ok=True)
    stats: dict = {"documents": len(docs), "unique_documents": len(keys), "vocab_size": tokenizer.vocab_size}

    for name, split_keys in split.items():
        order = [k for k in split_keys for _ in range(counts[k] if name == "train" else 1)]
        rng.shuffle(order)
        all_ids: list[int] = []
        all_mask: list[int] = []
        longest = 0
        for k in order:
            ids, mask = tokenize_document(tokenizer, unique[k], cfg.data.mask_prompt_tokens)
            longest = max(longest, len(ids))
            all_ids.extend(ids)
            all_mask.extend(mask)
        ids_t = torch.tensor(all_ids, dtype=torch.int32)
        mask_t = torch.tensor(all_mask, dtype=torch.bool)
        torch.save({"ids": ids_t, "mask": mask_t}, out_dir / f"{name}.pt")
        stats[name] = {
            "documents": len(order),
            "tokens": len(all_ids),
            "target_tokens": int(mask_t.sum()),
            "longest_document_tokens": longest,
        }

    (out_dir / "meta.json").write_text(json.dumps(stats, indent=2))
    if verbose:
        print(json.dumps(stats, indent=2))
    return stats
