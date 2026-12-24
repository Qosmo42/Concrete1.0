"""Optional Qwen3-TTS MLX backend for Apple Silicon with emotion/style instructions."""

import os
import shutil
from pathlib import Path
from typing import Any

# (label, huggingface_repo, approx_size, description, required_mb)
QWEN_VARIANTS: dict[str, tuple[str, str, str, str, int]] = {
    "0.6b-4bit": ("0.6B 4-bit", "mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-4bit", "~0.9 GB", "Lightest & fastest (8 GB M1 friendly)", 1100),
    "0.6b-8bit": ("0.6B 8-bit", "mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit", "~2.0 GB", "Crisper 0.6B (good for 8 GB M1)", 2200),
    "1.7b-4bit": ("1.7B 4-bit", "mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-4bit", "~1.9 GB", "Sweet spot for 16 GB M1, rich emotion", 2200),
    "1.7b-8bit": ("1.7B 8-bit", "mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit", "~2.7 GB", "Highest quantized quality (16 GB+ M1)", 3000),
}

QWEN_SPEAKERS: list[tuple[str, str]] = [
    ("Vivian", "Bright, warm female narrator"),
    ("Ryan", "Clear, natural male narrator"),
    ("Serena", "Soft, expressive female voice"),
    ("Aiden", "Steady, confident male voice"),
    ("Uncle_Fu", "Deep, seasoned male voice"),
    ("Dylan", "Casual, conversational male voice"),
    ("Eric", "Polished, composed male voice"),
]

_loaded_models: dict[str, Any] = {}


def get_qwen_root() -> Path:
    """Return the root cache directory for downloaded Qwen3-TTS models."""
    cache_home = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache"))
    return cache_home / "zentts" / "qwen"


def qwen_model_dir(variant_key: str) -> Path:
    """Return the local directory for a specific Qwen3-TTS variant."""
    return get_qwen_root() / variant_key


def qwen_model_ready(variant_key: str) -> bool:
    """Return True if the variant folder contains downloaded model weights."""
    model_dir = qwen_model_dir(variant_key)
    return model_dir.exists() and any(model_dir.rglob("*.safetensors"))


def free_disk_mb() -> int:
    """Return free disk space in MB for the Qwen cache directory."""
    target = get_qwen_root()
    while not target.exists() and target != target.parent:
        target = target.parent
    return shutil.disk_usage(target).free // (1024 * 1024)


def _patch_filelock_del() -> None:
    """Silence AttributeError spam from older filelock.__del__ missing _context."""
    try:
        from filelock._api import BaseFileLock
    except Exception:
        return
    if getattr(BaseFileLock.__del__, "_zentts_patched", False):
        return
    orig_del = BaseFileLock.__del__

    def _safe_del(self: Any) -> None:
        if not hasattr(self, "_context"):
            return
        orig_del(self)

    _safe_del._zentts_patched = True  # type: ignore[attr-defined]
    BaseFileLock.__del__ = _safe_del


def ensure_mlx_audio() -> None:
    """Install mlx-audio and ensure compatible filelock with a clean spinner."""
    import importlib.util
    import subprocess
    import sys

    from .ui import console

    missing: list[str] = []
    if importlib.util.find_spec("mlx_audio") is None:
        missing.append("mlx-audio")
    try:
        import filelock

        major, minor = (int(x) for x in filelock.__version__.split(".")[:2])
        if (major, minor) < (3, 16):
            missing.append("filelock>=3.16")
    except Exception:
        missing.append("filelock>=3.16")

    if not missing:
        return
    with console.status(f"[bold cyan]Installing Qwen3-TTS dependencies ({', '.join(missing)})...[/bold cyan]"):
        result = subprocess.run(
            [sys.executable, "-m", "pip", "install", "-q", "-U", *missing],
            capture_output=True,
            text=True,
        )
    if result.returncode != 0:
        err = result.stderr.strip() or result.stdout.strip()
        raise RuntimeError(f"Failed to install {', '.join(missing)}:\n{err}")


def download_qwen_model(variant_key: str) -> Path:
    """Download a Qwen3-TTS MLX variant sequentially with clean progress output."""
    _patch_filelock_del()
    from huggingface_hub import snapshot_download
    from huggingface_hub.utils import logging as hf_logging

    hf_logging.set_verbosity_error()

    from .ui import console

    label, repo_id, approx_size, _, _ = QWEN_VARIANTS[variant_key]
    dest_dir = qwen_model_dir(variant_key)
    dest_dir.mkdir(parents=True, exist_ok=True)
    console.print(f"\n[cyan]Downloading Qwen3-TTS {label}[/cyan] [dim]({approx_size}) -> {dest_dir}[/dim]\n")
    try:
        snapshot_download(
            repo_id=repo_id, local_dir=str(dest_dir), max_workers=4,
            ignore_patterns=["*.md", "*.png", "*.jpg", "README*", ".gitattributes"],
        )
    except Exception:
        if not qwen_model_ready(variant_key):
            shutil.rmtree(dest_dir, ignore_errors=True)
        raise
    console.print(f"[green]✓ Qwen3-TTS {label} ready![/green]\n")
    return dest_dir


def _load_qwen(variant_key: str) -> Any:
    if variant_key in _loaded_models:
        return _loaded_models[variant_key]
    import contextlib
    import io

    from .deps import ensure_tokenizer_compat

    ensure_mlx_audio()
    ensure_tokenizer_compat()
    if not qwen_model_ready(variant_key):
        download_qwen_model(variant_key)
    from mlx_audio.tts.utils import load_model
    from transformers.utils import logging as tf_logging

    tf_logging.set_verbosity_error()
    print(f"Loading Qwen3-TTS ({variant_key})...")
    model_dir = qwen_model_dir(variant_key)
    with contextlib.redirect_stdout(io.StringIO()):
        model = load_model(str(model_dir))
    if getattr(model, "tokenizer", None) is None:
        from transformers import AutoTokenizer

        model.tokenizer = AutoTokenizer.from_pretrained(str(model_dir))
    _loaded_models[variant_key] = model
    return model


def generate_qwen_sync(
    text: str,
    speaker: str,
    output_path: Path,
    variant_key: str,
    instruct: str,
    fmt_key: str,
    polish: bool,
) -> None:
    """Generate speech locally using Qwen3-TTS CustomVoice via MLX."""
    import numpy as np

    from .audio import samples_to_output

    model = _load_qwen(variant_key)
    kwargs: dict[str, Any] = {
        "text": text,
        "speaker": speaker,
        "language": "English",
    }
    if instruct.strip():
        kwargs["instruct"] = instruct.strip()

    results = list(model.generate_custom_voice(**kwargs))
    if not results:
        raise RuntimeError("Qwen3-TTS returned no audio frames.")
    audio_chunks = [np.array(r.audio, dtype=np.float32).reshape(-1) for r in results]
    samples = np.concatenate(audio_chunks) if len(audio_chunks) > 1 else audio_chunks[0]
    sample_rate = int(getattr(model, "sample_rate", 24000))
    samples_to_output(samples, sample_rate, output_path, fmt_key, polish)
