"""
The training loop.

One optimisation step
---------------------
    1. sample a batch           x, y = random windows from the token stream
    2. forward pass             logits = model(x)
    3. loss                     L = cross_entropy(logits, y)
    4. backward pass            dL/dθ for every parameter θ  (backpropagation)
    5. clip gradients           keep ||∇|| <= grad_clip to avoid explosions
    6. optimiser step           θ <- θ - lr * AdamW_update(∇)
    7. zero the gradients       ready for the next step

Learning-rate schedule
----------------------
  * linear warmup from 0 to `learning_rate` during `warmup_steps`
    (Adam's statistics are noisy at the start; big steps would be harmful)
  * cosine decay down to `min_lr` until `max_steps`

Sanity check
------------
A randomly initialised model assigns roughly equal probability to every
token, so its first loss should be close to ln(vocab_size). For a vocabulary
of 2,600 tokens that is ln(2600) ≈ 7.86. If you see that at step 0, your
model is genuinely starting from scratch.
"""

from __future__ import annotations

import json
import math
import threading
import time
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

import torch

from ..config import ProjectConfig
from ..data import TokenStream
from ..device import get_device
from ..model import MiniGPT
from ..tokenizer import BPETokenizer

ProgressCallback = Callable[[dict], None]


class Trainer:
    def __init__(
        self,
        cfg: ProjectConfig,
        tokenizer: BPETokenizer,
        train_data: TokenStream,
        val_data: TokenStream,
        callback: ProgressCallback | None = None,
        stop_event: threading.Event | None = None,
    ) -> None:
        self.cfg = cfg
        self.tc = cfg.train
        self.tokenizer = tokenizer
        self.train_data = train_data
        self.val_data = val_data
        self.callback = callback or (lambda info: None)
        self.stop_event = stop_event or threading.Event()
        self.device = get_device(self.tc.device)

        torch.manual_seed(self.tc.seed)  # reproducible random initialisation
        cfg.model.vocab_size = tokenizer.vocab_size  # the model must know every token ID
        self.model = MiniGPT(cfg.model).to(self.device)
        self.optimizer = self.model.configure_optimizer(
            self.tc.learning_rate, self.tc.weight_decay, (self.tc.beta1, self.tc.beta2), self.device
        )
        self.ckpt_dir = cfg.paths.resolve("checkpoint_dir")
        self.ckpt_dir.mkdir(parents=True, exist_ok=True)
        self.train_gen = torch.Generator().manual_seed(self.tc.seed)
        self.history: list[dict] = []
        self.best_val = float("inf")
        self.saved_best = False

    # ---------------------------------------------------------------- helpers
    def lr_at(self, step: int) -> float:
        tc = self.tc
        if step < tc.warmup_steps:
            return tc.learning_rate * (step + 1) / tc.warmup_steps
        progress = (step - tc.warmup_steps) / max(1, tc.max_steps - tc.warmup_steps)
        progress = min(1.0, progress)
        return tc.min_lr + 0.5 * (1 + math.cos(math.pi * progress)) * (tc.learning_rate - tc.min_lr)

    @torch.no_grad()
    def estimate_loss(self) -> dict[str, float]:
        """Average loss over several batches. model.eval() disables dropout."""
        self.model.eval()
        out = {}
        for name, data in (("train", self.train_data), ("val", self.val_data)):
            g = torch.Generator().manual_seed(1234)  # same batches every eval -> comparable numbers
            losses = []
            for _ in range(self.tc.eval_batches):
                x, y = data.get_batch(self.tc.batch_size, self.cfg.model.block_size, self.device, g)
                _, loss = self.model(x, y)
                losses.append(loss.item())
            out[name] = sum(losses) / len(losses)
        self.model.train()
        return out

    def save_checkpoint(self, name: str, step: int, losses: dict[str, float]) -> Path:
        path = self.ckpt_dir / name
        torch.save(
            {
                "model_state": {k: v.detach().cpu() for k, v in self.model.state_dict().items()},
                "model_config": asdict(self.cfg.model),
                "train_config": asdict(self.tc),
                "step": step,
                "train_loss": losses.get("train"),
                "val_loss": losses.get("val"),
                "num_parameters": self.model.num_parameters(),
                "created_at": datetime.now(timezone.utc).isoformat(),
                "pretrained_weights_used": False,
            },
            path,
        )
        return path

    def _write_metrics(self, extra: dict | None = None) -> None:
        data = {"history": self.history, "best_val_loss": self.best_val, **(extra or {})}
        (self.ckpt_dir / "metrics.json").write_text(json.dumps(data, indent=2))

    # ------------------------------------------------------------- main loop
    def train(self) -> dict:
        tc, mc = self.tc, self.cfg.model
        self.tokenizer.save(self.ckpt_dir / "tokenizer.json")  # checkpoint dir is self-contained
        n_params = self.model.num_parameters()
        print(f"[train] device={self.device} params={n_params:,} vocab={mc.vocab_size} "
              f"train_tokens={len(self.train_data):,} val_tokens={len(self.val_data):,}")

        initial = self.estimate_loss()
        expected = math.log(mc.vocab_size)
        print(f"[train] step 0: loss {initial['train']:.3f} (random-guess baseline ln(V) = {expected:.3f})")
        self.history.append({"step": 0, "train_loss": initial["train"], "val_loss": initial["val"], "lr": 0.0})
        self.callback({"event": "start", "num_parameters": n_params, "device": str(self.device),
                       "initial_loss": initial, "expected_initial_loss": expected})

        self.model.train()
        t0 = time.time()
        last_log = t0
        tokens_since_log = 0
        step = 0
        status = "completed"
        for step in range(1, tc.max_steps + 1):
            if self.stop_event.is_set():
                status = "stopped"
                break
            lr = self.lr_at(step - 1)
            for group in self.optimizer.param_groups:
                group["lr"] = lr

            x, y = self.train_data.get_batch(tc.batch_size, mc.block_size, self.device, self.train_gen)
            _, loss = self.model(x, y)  # forward + loss
            self.optimizer.zero_grad(set_to_none=True)
            loss.backward()  # backpropagation
            grad_norm = (
                torch.nn.utils.clip_grad_norm_(self.model.parameters(), tc.grad_clip).item()
                if tc.grad_clip > 0 else float("nan")
            )
            self.optimizer.step()  # AdamW update
            tokens_since_log += x.numel()

            if step % tc.log_interval == 0 or step == 1:
                now = time.time()
                tps = tokens_since_log / max(now - last_log, 1e-9)
                last_log, tokens_since_log = now, 0
                info = {"event": "step", "step": step, "max_steps": tc.max_steps, "train_loss": loss.item(),
                        "lr": lr, "grad_norm": grad_norm, "tokens_per_sec": tps, "elapsed": now - t0}
                print(f"[train] step {step:5d}/{tc.max_steps} loss {loss.item():.4f} lr {lr:.2e} "
                      f"|g| {grad_norm:.2f} {tps:,.0f} tok/s")
                self.callback(info)

            if step % tc.eval_interval == 0 or step == tc.max_steps:
                losses = self.estimate_loss()
                rec = {"step": step, "train_loss": losses["train"], "val_loss": losses["val"], "lr": lr,
                       "elapsed": time.time() - t0}
                self.history.append(rec)
                improved = losses["val"] < self.best_val
                if improved:
                    self.best_val = losses["val"]
                    self.save_checkpoint("best.pt", step, losses)
                    self.saved_best = True
                self.save_checkpoint("last.pt", step, losses)
                self._write_metrics()
                print(f"[eval]  step {step:5d} train {losses['train']:.4f} val {losses['val']:.4f}"
                      f"{'  * new best, saved best.pt' if improved else ''}")
                self.callback({"event": "eval", **rec, "best_val_loss": self.best_val})

        if not self.saved_best:  # stopped before the first evaluation
            losses = self.estimate_loss()
            self.best_val = losses["val"]
            self.save_checkpoint("best.pt", step, losses)
            self.history.append({"step": step, "train_loss": losses["train"], "val_loss": losses["val"], "lr": 0.0})

        summary = {"status": status, "steps": step, "best_val_loss": self.best_val,
                   "seconds": time.time() - t0, "num_parameters": n_params, "device": str(self.device)}
        self._write_metrics({"summary": summary})
        try:
            from .plot import plot_history

            plot_history(self.history, self.ckpt_dir / "loss.png")
        except Exception as exc:  # plotting is optional
            print(f"[train] could not plot loss curve: {exc}")
        self.callback({"event": "done", **summary})
        print(f"[train] {status} in {summary['seconds']:.1f}s, best val loss {self.best_val:.4f}")
        return summary
