"""
Pick the fastest available compute device.

Apple Silicon Macs have an integrated GPU that PyTorch can use through
"MPS" (Metal Performance Shaders). If MPS is not available we try CUDA
(NVIDIA GPUs) and finally fall back to the CPU, which always works.
"""

from __future__ import annotations

import torch


def get_device(preference: str = "auto") -> torch.device:
    preference = (preference or "auto").lower()
    if preference == "auto":
        if torch.backends.mps.is_available():
            return torch.device("mps")
        if torch.cuda.is_available():
            return torch.device("cuda")
        return torch.device("cpu")
    if preference == "mps" and not torch.backends.mps.is_available():
        print("[device] MPS requested but not available -> falling back to CPU")
        return torch.device("cpu")
    if preference == "cuda" and not torch.cuda.is_available():
        print("[device] CUDA requested but not available -> falling back to CPU")
        return torch.device("cpu")
    if preference not in {"mps", "cuda", "cpu"}:
        raise ValueError(f"Unknown device '{preference}'. Use auto, mps, cuda or cpu.")
    return torch.device(preference)


def describe_device(device: torch.device) -> str:
    return {
        "mps": "Apple Silicon GPU (Metal / MPS)",
        "cuda": f"NVIDIA GPU ({torch.cuda.get_device_name(0)})" if device.type == "cuda" else "CUDA",
        "cpu": "CPU",
    }.get(device.type, device.type)
