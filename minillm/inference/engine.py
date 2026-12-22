"""
Inference: load a trained checkpoint and generate text, one token at a time.

Autoregressive generation
-------------------------
    ids = encode(prompt)
    repeat up to max_new_tokens:
        logits  = model(ids[-block_size:])[:, -1]      score for every possible next token
        logits /= temperature                          sharpen (<1) or flatten (>1)
        keep only the top_k highest scores             cut off the unlikely tail
        probs   = softmax(logits)
        next_id = sample(probs)                        (or argmax when temperature == 0)
        ids.append(next_id)
        stop if next_id is a stop token (<|end|>, <|eos|>)

Training is NOT needed here: we only load the weights from disk.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Iterator

import torch
import torch.nn.functional as F

from ..config import ModelConfig, PROJECT_ROOT
from ..device import describe_device, get_device
from ..model import MiniGPT
from ..tokenizer import BPETokenizer

DEFAULT_CHECKPOINT_DIR = PROJECT_ROOT / "checkpoints"


@dataclass
class GenerationSettings:
    max_new_tokens: int = 160
    temperature: float = 0.3
    top_k: int | None = 20
    seed: int | None = None


@dataclass
class GeneratedToken:
    id: int
    text: str
    prob: float  # probability the model gave to the token it picked


class InferenceEngine:
    def __init__(self, model: MiniGPT, tokenizer: BPETokenizer, device: torch.device, meta: dict | None = None):
        self.model = model.eval()
        self.tokenizer = tokenizer
        self.device = device
        self.meta = meta or {}
        # tokens the model must never generate (they only make sense at the start)
        self.banned_ids = [tokenizer.pad_id, tokenizer.bos_id]

    @classmethod
    def from_checkpoint(
        cls, checkpoint: str | Path | None = None, device: str = "cpu"
    ) -> "InferenceEngine":
        """
        Load weights for generation. Default device is CPU on purpose: generation
        runs ONE token per forward pass, and for a 5M-parameter model the cost of
        launching GPU kernels outweighs the maths (on an M1: ~380 tok/s on CPU vs
        ~60 tok/s on MPS). Training uses big batches, where the GPU wins easily.
        """
        ckpt_path = Path(checkpoint) if checkpoint else DEFAULT_CHECKPOINT_DIR / "best.pt"
        if ckpt_path.is_dir():
            ckpt_path = ckpt_path / "best.pt"
        if not ckpt_path.exists():
            raise FileNotFoundError(
                f"No checkpoint at {ckpt_path}. Train a model first: python -m scripts.train"
            )
        tok_path = ckpt_path.parent / "tokenizer.json"
        if not tok_path.exists():
            raise FileNotFoundError(f"Tokenizer not found next to checkpoint: {tok_path}")

        dev = get_device(device)
        ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=False)
        model = MiniGPT(ModelConfig(**ckpt["model_config"]))
        model.load_state_dict(ckpt["model_state"])  # OUR trained weights, from OUR training run
        model.to(dev)
        tokenizer = BPETokenizer.load(tok_path)
        if tokenizer.vocab_size != model.config.vocab_size:
            raise ValueError("Tokenizer and checkpoint vocab sizes differ; retrain or use matching files.")
        meta = {k: ckpt.get(k) for k in ("step", "train_loss", "val_loss", "created_at", "train_config")}
        meta["checkpoint_path"] = str(ckpt_path)
        return cls(model, tokenizer, dev, meta)

    # ------------------------------------------------------------- sampling
    @torch.no_grad()
    def next_token_distribution(self, ids: list[int], temperature: float, top_k: int | None) -> torch.Tensor:
        block = self.model.config.block_size
        idx = torch.tensor([ids[-block:]], dtype=torch.long, device=self.device)
        logits, _ = self.model(idx)
        logits = logits[0, -1, :].float().cpu()
        logits[self.banned_ids] = float("-inf")
        if temperature <= 0:
            return logits  # raw logits; caller takes argmax
        logits = logits / temperature
        if top_k is not None and 0 < top_k < logits.numel():
            kth = torch.topk(logits, top_k).values[-1]
            logits[logits < kth] = float("-inf")
        return logits

    def stream(
        self, prompt_ids: list[int], settings: GenerationSettings, stop_ids: set[int] | None = None
    ) -> Iterator[GeneratedToken]:
        """Yield generated tokens one by one (stop token included as the last item)."""
        stop_ids = stop_ids if stop_ids is not None else {self.tokenizer.end_id, self.tokenizer.eos_id}
        gen = torch.Generator()
        if settings.seed is not None:
            gen.manual_seed(settings.seed)
        else:
            gen.seed()
        ids = list(prompt_ids)
        for _ in range(settings.max_new_tokens):
            logits = self.next_token_distribution(ids, settings.temperature, settings.top_k)
            if settings.temperature <= 0:
                probs = F.softmax(logits, dim=-1)
                next_id = int(torch.argmax(logits))
            else:
                probs = F.softmax(logits, dim=-1)
                next_id = int(torch.multinomial(probs, 1, generator=gen))
            ids.append(next_id)
            yield GeneratedToken(next_id, self.tokenizer.token_to_str(next_id), float(probs[next_id]))
            if next_id in stop_ids:
                return

    def complete(self, prompt: str, settings: GenerationSettings | None = None) -> str:
        """Plain text completion (no chat template). Stops at <|eos|>."""
        settings = settings or GenerationSettings()
        ids = [self.tokenizer.bos_id] + self.tokenizer.encode(prompt, allow_special=True)
        out = [t.id for t in self.stream(ids, settings, stop_ids={self.tokenizer.eos_id})]
        return prompt + self.tokenizer.decode(out, skip_special=True)

    # -------------------------------------------------------------- info
    def info(self) -> dict:
        m = self.model
        return {
            "architecture": "decoder-only Transformer (GPT-style)",
            "config": m.config_dict(),
            "num_parameters": m.num_parameters(),
            "parameter_breakdown": m.parameter_breakdown(),
            "vocab_size": self.tokenizer.vocab_size,
            "num_merges": len(self.tokenizer.merges),
            "special_tokens": self.tokenizer.special_tokens,
            "device": str(self.device),
            "device_description": describe_device(self.device),
            "checkpoint": self.meta,
            "pretrained_weights_used": False,
        }
