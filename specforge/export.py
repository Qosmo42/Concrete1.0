"""Merge LoRA adapters into the base model and export to GGUF / Ollama."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Optional


def resolve_run(path: str):
    """Accept a run dir (with adapter/ and specforge_run.json), an adapter dir, or a model dir."""
    p = Path(path).expanduser()
    meta = {}
    if (p / "specforge_run.json").exists():
        meta = json.loads((p / "specforge_run.json").read_text())
    if (p / "adapter" / "adapter_config.json").exists():
        return p / "adapter", meta
    return p, meta


def base_of(adapter_dir: Path) -> Optional[str]:
    cfg = adapter_dir / "adapter_config.json"
    if cfg.exists():
        return json.loads(cfg.read_text()).get("base_model_name_or_path")
    return None


def merge_adapter(adapter_or_run: str, out_dir: Optional[str] = None, base: Optional[str] = None,
                  dtype: str = "float16", trust_remote_code: bool = False) -> Path:
    import torch
    from peft import PeftModel
    from transformers import AutoModelForCausalLM, AutoTokenizer

    from .hardware import dtype_kwarg

    adapter_dir, _ = resolve_run(adapter_or_run)
    base = base or base_of(adapter_dir)
    if not base:
        raise ValueError(f"{adapter_dir} is not a LoRA adapter (no adapter_config.json)")
    out = Path(out_dir) if out_dir else adapter_dir.parent / "merged"
    print(f"[specforge] Merging {adapter_dir} into {base} → {out}", flush=True)

    model = AutoModelForCausalLM.from_pretrained(
        base, **{dtype_kwarg(): getattr(torch, dtype)}, low_cpu_mem_usage=True, trust_remote_code=trust_remote_code
    )
    model = PeftModel.from_pretrained(model, str(adapter_dir)).merge_and_unload()
    model.save_pretrained(str(out), safe_serialization=True)
    AutoTokenizer.from_pretrained(str(adapter_dir)).save_pretrained(str(out))
    return out


def export_gguf(model_dir: str, llama_cpp: str, outtype: str = "q8_0", out_file: Optional[str] = None) -> Path:
    """Convert a merged HF model to GGUF using a local llama.cpp checkout.

    outtype: f16 | bf16 | q8_0 (direct) or any llama-quantize type such as q4_k_m / q5_k_m.
    """
    md = Path(model_dir)
    lc = Path(llama_cpp).expanduser()
    conv = lc / "convert_hf_to_gguf.py"
    if not conv.exists():
        raise FileNotFoundError(f"{conv} not found — point --llama-cpp at a llama.cpp checkout")
    direct = outtype.lower() in {"f16", "bf16", "q8_0", "f32"}
    final = Path(out_file) if out_file else md.parent / f"model-{outtype.lower()}.gguf"
    first = final if direct else md.parent / "model-f16.gguf"

    subprocess.run([sys.executable, str(conv), str(md), "--outfile", str(first),
                    "--outtype", outtype.lower() if direct else "f16"], check=True)
    if not direct:
        q = shutil.which("llama-quantize") or next(
            (str(c) for c in [lc / "build/bin/llama-quantize", lc / "llama-quantize"] if c.exists()), None)
        if not q:
            raise FileNotFoundError("llama-quantize binary not found; build llama.cpp or use --quant q8_0")
        subprocess.run([q, str(first), str(final), outtype.upper()], check=True)
    print(f"[specforge] GGUF written: {final}", flush=True)
    return final


def write_modelfile(gguf: Path, system_prompt: Optional[str] = None) -> Path:
    mf = gguf.parent / "Modelfile"
    lines = [f"FROM ./{gguf.name}"]
    if system_prompt:
        lines.append(f'SYSTEM """{system_prompt}"""')
    lines.append("PARAMETER temperature 0.3")
    mf.write_text("\n".join(lines) + "\n")
    return mf
