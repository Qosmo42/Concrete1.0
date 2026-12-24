"""ZenTTS CLI entrypoint and synthesis runners."""

import argparse
import asyncio
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path

from .deps import check_ffmpeg, ensure_dependencies


def _preview(text: str, limit: int = 44) -> str:
    flat = " ".join(text.split())
    return flat if len(flat) <= limit else flat[: limit - 3] + "..."


def _header(engine: str, voice: str, fmt_key: str, label: str, total: int) -> None:
    from .ui import console
    console.print(f"\n[dim]Engine:[/dim] [cyan]{engine}[/cyan]  [dim]Voice:[/dim] [magenta]{voice}[/magenta]  [dim]Format:[/dim] [white]{fmt_key}[/white]  [dim]{label}:[/dim] [white]{total}[/white]\n")


async def run_combined(
    chunks: list[str], engine: str, voice: str, output_file: Path,
    speed: float, lang: str, fmt_key: str = "mp3-std", polish: bool = False,
    pause_ms: int = 250, qwen_variant: str = "1.7b-4bit", instruct: str = "",
) -> None:
    """Generate clips for chunks and merge them into a single audio file."""
    from .audio import combine_audio_files, format_ext
    from .engines import generate_audio
    from .progress import build_progress, format_size, show_done_panel

    output_file.parent.mkdir(parents=True, exist_ok=True)
    total, ext, started = len(chunks), format_ext(fmt_key), time.monotonic()
    _header(engine, voice, fmt_key, "Chunks", total)
    gen_kw = dict(qwen_variant=qwen_variant, instruct=instruct)

    with build_progress() as progress:
        task = progress.add_task("Preparing...", total=total)
        if total == 1:
            progress.update(task, description=_preview(chunks[0]))
            await generate_audio(chunks[0], voice, output_file, engine, speed, lang, fmt_key, polish, **gen_kw)
            progress.advance(task)
        else:
            with tempfile.TemporaryDirectory(prefix="zentts_") as tmp_dir:
                part_files: list[Path] = []
                part_fmt = "wav" if ext == ".wav" else "mp3-std"
                for idx, chunk in enumerate(chunks, start=1):
                    progress.update(task, description=_preview(chunk))
                    part_file = Path(tmp_dir) / f"part_{idx:04d}{ext}"
                    await generate_audio(chunk, voice, part_file, engine, speed, lang, part_fmt, False, **gen_kw)
                    part_files.append(part_file)
                    progress.console.print(
                        f"  [green]✓[/green] [dim]Clip {idx}/{total}[/dim] "
                        f"({format_size(part_file.stat().st_size)})  [dim]{_preview(chunk, 52)}[/dim]"
                    )
                    progress.advance(task)
                progress.update(task, description="Combining clips...")
                combine_audio_files(part_files, output_file, fmt_key, pause_ms, polish)
        progress.update(task, description="Done")

    show_done_panel(f"Saved combined {ext.lstrip('.').upper()}:", str(output_file.resolve()), output_file.stat().st_size, time.monotonic() - started)


async def run_separate(
    chunks: list[str], engine: str, voice: str, output_dir: Path,
    speed: float, lang: str, fmt_key: str = "mp3-std", polish: bool = False,
    qwen_variant: str = "1.7b-4bit", instruct: str = "",
) -> None:
    """Save each chunk as its own sequence-numbered audio file."""
    from .audio import format_ext
    from .engines import generate_audio
    from .progress import build_progress, format_size, show_done_panel
    from .utils import slugify

    output_dir.mkdir(parents=True, exist_ok=True)
    total, ext = len(chunks), format_ext(fmt_key)
    width, total_bytes, started = max(3, len(str(total))), 0, time.monotonic()
    _header(engine, voice, fmt_key, "Files", total)

    with build_progress() as progress:
        task = progress.add_task("Preparing...", total=total)
        for idx, chunk in enumerate(chunks, start=1):
            filename = f"{idx:0{width}d}_{slugify(chunk)}{ext}"
            out_file = output_dir / filename
            progress.update(task, description=filename)
            await generate_audio(chunk, voice, out_file, engine, speed, lang, fmt_key, polish, qwen_variant=qwen_variant, instruct=instruct)
            size = out_file.stat().st_size
            total_bytes += size
            progress.console.print(f"  [green]✓[/green] [white]{filename}[/white] [dim]({format_size(size)})[/dim]")
            progress.advance(task)
        progress.update(task, description="Done")

    show_done_panel(f"Saved {total} numbered {ext.lstrip('.').upper()} file(s):", str(output_dir.resolve()), total_bytes, time.monotonic() - started)


def parse_args() -> argparse.Namespace:
    from .audio import AUDIO_FORMATS
    from .qwen_engine import QWEN_VARIANTS
    from .utils import END_MARKER

    p = argparse.ArgumentParser(description="Interactive CLI TTS (Kokoro-82M, Qwen3-TTS & edge-tts).")
    p.add_argument("-e", "--engine", choices=("kokoro", "edge", "qwen"), default=None)
    p.add_argument("--qwen-variant", choices=tuple(QWEN_VARIANTS.keys()), default=None)
    p.add_argument("--instruct", default=None)
    p.add_argument("-c", "--chunk", choices=("section", "sentence", "full"), default=None)
    p.add_argument("--section-size", type=int, default=4)
    p.add_argument("-f", "--format", choices=tuple(AUDIO_FORMATS.keys()), default=None)
    p.add_argument("--polish", action="store_true")
    p.add_argument("--pause-ms", type=int, default=None)
    p.add_argument("-v", "--voice", default=None)
    p.add_argument("--speed", type=float, default=None)
    p.add_argument("--lang", default="en-us")
    p.add_argument("-o", "--output", default=None)
    p.add_argument("-s", "--separate", action="store_true")
    p.add_argument("--end-marker", default=END_MARKER)
    return p.parse_args()


def _select_engine(args: argparse.Namespace, defaults: dict) -> tuple[str, str]:
    from .engines import get_kokoro_dir, kokoro_models_ready
    from .maintenance import run_maintenance_menu
    from .qwen_engine import download_qwen_model, ensure_mlx_audio, qwen_model_ready
    from .ui import choose_engine, confirm_kokoro_download
    from .ui_qwen import choose_qwen_variant, confirm_qwen_download

    while True:
        engine = args.engine or choose_engine(defaults.get("engine", "kokoro"))
        if engine == "quit":
            sys.exit(0)
        if engine == "maintenance":
            run_maintenance_menu()
            continue
        if engine == "kokoro" and not kokoro_models_ready():
            if not confirm_kokoro_download(str(get_kokoro_dir())):
                return "edge", "1.7b-4bit"
        if engine == "qwen":
            variant = args.qwen_variant or choose_qwen_variant()
            if not qwen_model_ready(variant):
                if not confirm_qwen_download(variant):
                    args.engine = None
                    continue
                ensure_mlx_audio()
                download_qwen_model(variant)
            return "qwen", variant
        return engine, args.qwen_variant or "1.7b-4bit"


def main() -> None:
    ensure_dependencies()
    from .audio import format_ext
    from .config import ask_save_defaults, load_defaults
    from .ui import choose_chunk_mode, choose_output_mode, choose_voice, console, read_multiline_input, show_banner
    from .ui_options import choose_format, choose_pause_ms, choose_polish, choose_sinhala_voice, choose_speed
    from .ui_qwen import choose_qwen_emotion, choose_qwen_speaker
    from .utils import contains_sinhala, group_chunks

    args, defaults = parse_args(), load_defaults()
    show_banner()
    if not check_ffmpeg():
        console.print("[yellow]Warning: ffmpeg not found. Install:[/yellow] [bold]brew install ffmpeg[/bold]\n")

    engine, qwen_variant = _select_engine(args, defaults)
    chunk_mode = args.chunk or choose_chunk_mode(defaults.get("chunk_mode", "section"))
    mode = "separate" if args.separate else choose_output_mode(defaults.get("output_mode", "combined"))
    fmt_key = args.format or choose_format(defaults.get("format", "mp3-std"))
    polish = args.polish or choose_polish(bool(defaults.get("polish", False)))
    pause_ms = args.pause_ms if args.pause_ms is not None else (
        choose_pause_ms(int(defaults.get("pause_ms", 250))) if mode == "combined" and chunk_mode != "full" else 0
    )
    if engine == "qwen":
        voice = args.voice or choose_qwen_speaker()
        instruct = args.instruct if args.instruct is not None else choose_qwen_emotion()
        speed = 1.0
    else:
        voice, instruct = args.voice or choose_voice(engine), ""
        speed = args.speed if args.speed is not None else (choose_speed(float(defaults.get("speed", 1.0))) if engine == "kokoro" else 1.0)

    text = read_multiline_input(args.end_marker)
    if not text:
        console.print("[yellow]No text entered. Exiting.[/yellow]"); return
    if contains_sinhala(text) and not voice.startswith("si-LK-"):
        engine, voice, speed, instruct = "edge", choose_sinhala_voice(engine), 1.0, ""

    timestamp, ext = datetime.now().strftime("%Y%m%d_%H%M%S"), format_ext(fmt_key)
    chunks = group_chunks(text, chunk_mode, args.section_size)
    try:
        if mode == "separate":
            out = Path(args.output) if args.output else Path("output") / f"tts_{timestamp}"
            asyncio.run(run_separate(chunks, engine, voice, out, speed, args.lang, fmt_key, polish, qwen_variant, instruct))
        else:
            out = Path(args.output) if args.output else Path("output") / f"tts_{timestamp}{ext}"
            asyncio.run(run_combined(chunks, engine, voice, out, speed, args.lang, fmt_key, polish, pause_ms, qwen_variant, instruct))
        ask_save_defaults({"engine": engine, "chunk_mode": chunk_mode, "output_mode": mode, "format": fmt_key, "polish": polish, "pause_ms": pause_ms, "speed": speed})
    except KeyboardInterrupt:
        console.print("\n[yellow]Cancelled.[/yellow]"); sys.exit(130)
    except Exception as exc:
        console.print(f"\n[bold red]Error:[/bold red] {exc}"); sys.exit(1)
