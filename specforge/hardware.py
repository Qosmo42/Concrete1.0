"""Detect local hardware and pick a training plan that fits it."""

from __future__ import annotations

import importlib.util
import platform
from dataclasses import dataclass
from typing import Any, Dict


@dataclass
class Hardware:
    device: str            # cuda | mps | cpu
    name: str
    vram_gb: float         # 0 for cpu/mps (unknown / shared)
    bf16: bool
    fp16: bool
    bitsandbytes: bool
    n_gpus: int

    def pretty(self) -> str:
        mem = f", {self.vram_gb:.1f} GB VRAM" if self.vram_gb else ""
        q = "available" if self.bitsandbytes else "not installed"
        return f"{self.device.upper()} — {self.name}{mem} (gpus={self.n_gpus}, bf16={self.bf16}, 4-bit/bitsandbytes={q})"


def detect() -> Hardware:
    import torch

    bnb = importlib.util.find_spec("bitsandbytes") is not None
    if torch.cuda.is_available():
        props = torch.cuda.get_device_properties(0)
        return Hardware(
            device="cuda",
            name=props.name,
            vram_gb=props.total_memory / 1024**3,
            bf16=torch.cuda.is_bf16_supported(),
            fp16=True,
            bitsandbytes=bnb,
            n_gpus=torch.cuda.device_count(),
        )
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return Hardware("mps", f"Apple Silicon ({platform.machine()})", 0.0, False, False, False, 1)
    return Hardware("cpu", platform.processor() or platform.machine(), 0.0, False, False, False, 0)


def estimate_params_b(model_name_or_path: str) -> float:
    """Rough parameter count (billions) from the model config, without loading weights."""
    try:
        from transformers import AutoConfig

        cfg = AutoConfig.from_pretrained(model_name_or_path, trust_remote_code=False)
        cfg = getattr(cfg, "text_config", cfg)
        h = getattr(cfg, "hidden_size", None)
        n = getattr(cfg, "num_hidden_layers", None)
        v = getattr(cfg, "vocab_size", 32000)
        inter = getattr(cfg, "intermediate_size", None) or (4 * h if h else None)
        if h and n and inter:
            per_layer = 4 * h * h + 3 * h * inter
            return (n * per_layer + 2 * v * h) / 1e9
    except Exception:
        pass
    return 0.0


def make_plan(hw: Hardware, params_b: float, n_train: int, user: Dict[str, Any]) -> Dict[str, Any]:
    """Choose method + hyperparameters. Anything in `user` (non-None) overrides the auto choice."""
    plan: Dict[str, Any] = {}

    # --- method: QLoRA if we're on CUDA with bitsandbytes and the model is big for the card.
    fp16_gb = params_b * 2.0
    if hw.device == "cuda" and hw.bitsandbytes and (fp16_gb > 0.55 * hw.vram_gb or params_b == 0.0 or params_b >= 3):
        method = "qlora"
    else:
        method = "lora"
    if user.get("quantize") is False:
        method = "lora"
    elif user.get("quantize") is True:
        if not (hw.device == "cuda" and hw.bitsandbytes):
            raise RuntimeError("4-bit (QLoRA) needs an NVIDIA GPU and `pip install bitsandbytes`.")
        method = "qlora"
    plan["method"] = method

    # --- precision
    if hw.device == "cuda":
        plan["dtype"] = "bfloat16" if hw.bf16 else "float16"
    elif hw.device == "mps":
        plan["dtype"] = "float32" if params_b and params_b < 1.0 else "float16"
    else:
        plan["dtype"] = "float32"

    # --- LoRA shape: bigger datasets can use more capacity.
    plan["lora_r"] = 8 if n_train < 300 else 16 if n_train < 5000 else 32
    plan["lora_alpha"] = plan["lora_r"] * 2
    plan["lora_dropout"] = 0.05

    # --- epochs: few examples -> more passes (early stopping guards overfit).
    plan["epochs"] = 4 if n_train < 300 else 3 if n_train < 2000 else 2 if n_train < 20000 else 1
    plan["learning_rate"] = 2e-4 if method in ("lora", "qlora") else 2e-5

    # --- batch sizing by memory
    if hw.device == "cuda":
        free = hw.vram_gb - (params_b * (0.7 if method == "qlora" else 2.0))
        per_dev = 8 if free > 30 else 4 if free > 12 else 2 if free > 6 else 1
    else:
        per_dev = 1 if hw.device == "cpu" else 2
    plan["batch_size"] = per_dev
    plan["grad_accum"] = max(1, 16 // per_dev)
    plan["max_seq_len"] = 2048
    plan["gradient_checkpointing"] = hw.device == "cuda"

    for k, v in user.items():
        if v is not None and k in plan and k != "method":
            plan[k] = v
    return plan


def dtype_kwarg() -> str:
    """transformers renamed `torch_dtype` to `dtype` in 4.56."""
    import transformers

    major, minor = (int(x) for x in transformers.__version__.split(".")[:2])
    return "dtype" if (major, minor) >= (4, 56) else "torch_dtype"
