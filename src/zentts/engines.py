"""TTS engine backends for ZenTTS: local kokoro-onnx and online edge-tts."""

import asyncio
import os
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_EDGE_VOICE = "en-US-AvaMultilingualNeural"
DEFAULT_KOKORO_VOICE = "af_heart"

KOKORO_MODEL_URL = (
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/"
    "model-files-v1.0/kokoro-v1.0.onnx"
)
KOKORO_VOICES_URL = (
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/"
    "model-files-v1.0/voices-v1.0.bin"
)

_kokoro_instance: Any = None


def get_kokoro_dir() -> Path:
    """Resolve the Kokoro model directory, preferring local models/ if present."""
    local_dir = Path.cwd() / "models" / "kokoro"
    if (local_dir / "kokoro-v1.0.onnx").exists() and (local_dir / "voices-v1.0.bin").exists():
        return local_dir
    cache_home = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache"))
    return cache_home / "zentts" / "kokoro"


def kokoro_models_ready() -> bool:
    """Return True if both Kokoro model files are already downloaded."""
    model_dir = get_kokoro_dir()
    return (model_dir / "kokoro-v1.0.onnx").exists() and (model_dir / "voices-v1.0.bin").exists()


def _download_file(url: str, dest: Path) -> None:
    """Download a model asset with a Rich progress bar and atomic rename."""
    from rich.progress import (
        BarColumn,
        DownloadColumn,
        Progress,
        TextColumn,
        TimeRemainingColumn,
        TransferSpeedColumn,
    )

    from .ui import console

    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_dest = dest.with_suffix(dest.suffix + ".part")
    try:
        with Progress(
            TextColumn("[bold cyan]{task.description}[/bold cyan]"),
            BarColumn(bar_width=24, complete_style="cyan", finished_style="green"),
            DownloadColumn(),
            TransferSpeedColumn(),
            TimeRemainingColumn(),
            console=console,
        ) as progress:
            task = progress.add_task(dest.name, total=None)

            def _report(blocks: int, block_size: int, total_size: int) -> None:
                if total_size > 0:
                    progress.update(task, total=total_size, completed=min(blocks * block_size, total_size))

            urllib.request.urlretrieve(url, tmp_dest, reporthook=_report)
        tmp_dest.replace(dest)
    except Exception:
        if tmp_dest.exists():
            tmp_dest.unlink()
        raise


def _load_kokoro() -> Any:
    """Lazily initialize and cache the local Kokoro ONNX model."""
    global _kokoro_instance
    if _kokoro_instance is not None:
        return _kokoro_instance

    try:
        from kokoro_onnx import Kokoro
    except ImportError as exc:
        raise RuntimeError(
            "Missing dependency: kokoro-onnx\n"
            "Install it with: python3 -m pip install kokoro-onnx"
        ) from exc

    model_dir = get_kokoro_dir()
    model_path = model_dir / "kokoro-v1.0.onnx"
    voices_path = model_dir / "voices-v1.0.bin"

    if not model_path.exists():
        _download_file(KOKORO_MODEL_URL, model_path)
    if not voices_path.exists():
        _download_file(KOKORO_VOICES_URL, voices_path)

    print("Loading local Kokoro-82M model...")
    _kokoro_instance = Kokoro(str(model_path), str(voices_path))
    return _kokoro_instance


def _resolve_kokoro_voice(kokoro: Any, voice_spec: str) -> Any:
    """Resolve a single voice name or a 'voiceA:0.7+voiceB:0.3' blend spec."""
    if "+" not in voice_spec:
        return voice_spec
    parts = [p.strip() for p in voice_spec.split("+") if p.strip()]
    blended = None
    total_weight = 0.0
    for part in parts:
        if ":" in part:
            name, weight_str = part.split(":", 1)
            weight = float(weight_str)
        else:
            name, weight = part, 1.0
        style = kokoro.get_voice_style(name.strip())
        blended = style * weight if blended is None else blended + style * weight
        total_weight += weight
    return blended / total_weight if total_weight > 0 else voice_spec


async def _generate_edge(
    text: str, voice: str, output_path: Path, retries: int = 2
) -> None:
    """Generate an MP3 clip with edge-tts and basic retry handling."""
    try:
        import edge_tts
    except ImportError as exc:
        raise RuntimeError(
            "Missing dependency: edge-tts\n"
            "Install it with: python3 -m pip install edge-tts"
        ) from exc

    last_error: Exception | None = None
    for attempt in range(retries + 1):
        try:
            communicate = edge_tts.Communicate(text=text, voice=voice)
            await communicate.save(str(output_path))
            return
        except Exception as exc:
            last_error = exc
            if attempt < retries:
                await asyncio.sleep(1.0)
    raise RuntimeError(f"Failed to synthesize text: {text[:60]!r}") from last_error


def _generate_kokoro_sync(
    text: str,
    voice: str,
    output_path: Path,
    speed: float,
    lang: str,
    fmt_key: str,
    polish: bool,
) -> None:
    """Generate an audio clip locally using Kokoro-82M via ONNX Runtime."""
    from .audio import samples_to_output

    kokoro = _load_kokoro()
    resolved_voice = _resolve_kokoro_voice(kokoro, voice)
    samples, sample_rate = kokoro.create(text, voice=resolved_voice, speed=speed, lang=lang)
    samples_to_output(samples, sample_rate, output_path, fmt_key, polish)


async def generate_audio(
    text: str, voice: str, output_path: Path, engine: str = "kokoro",
    speed: float = 1.0, lang: str = "en-us", fmt_key: str = "mp3-std",
    polish: bool = False, qwen_variant: str = "1.7b-4bit", instruct: str = "",
) -> None:
    """Dispatch synthesis to the selected TTS engine."""
    if engine == "qwen":
        from .qwen_engine import generate_qwen_sync

        await asyncio.to_thread(
            generate_qwen_sync, text, voice, output_path, qwen_variant, instruct, fmt_key, polish
        )
        return
    if engine == "kokoro":
        await asyncio.to_thread(
            _generate_kokoro_sync, text, voice, output_path, speed, lang, fmt_key, polish
        )
        return
    from .audio import encode_audio

    if fmt_key == "mp3-std" and not polish:
        await _generate_edge(text, voice, output_path)
        return
    tmp_mp3 = output_path.with_suffix(".edge.mp3")
    try:
        await _generate_edge(text, voice, tmp_mp3)
        encode_audio(tmp_mp3, output_path, fmt_key, polish=polish)
    finally:
        if tmp_mp3.exists():
            tmp_mp3.unlink()
