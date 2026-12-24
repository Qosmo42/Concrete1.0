"""Rich UI prompts for Qwen3-TTS variant, onboarding download, speaker, and emotion."""

from rich import box
from rich.panel import Panel
from rich.prompt import Prompt
from rich.table import Table

from .qwen_engine import QWEN_SPEAKERS, QWEN_VARIANTS, free_disk_mb, qwen_model_dir, qwen_model_ready
from .ui import _prompt_menu, console

EMOTION_PRESETS: list[tuple[str, str]] = [
    ("Neutral", ""),
    ("Warm & Friendly", "Speak in a warm, friendly, natural storytelling tone."),
    ("Excited & Energetic", "Speak with excitement, energy, and upbeat enthusiasm."),
    ("Calm & Soothing", "Speak softly, slowly, and calmly like a meditation guide."),
    ("Serious & Dramatic", "Speak with a deep, serious, dramatic documentary tone."),
    ("Sad & Gentle", "Speak gently with a soft, melancholic emotional tone."),
]


def choose_qwen_variant() -> str:
    """List ready (downloaded) variants first with a badge, then un-downloaded ones."""
    avail_mb = free_disk_mb()
    ready_keys = [k for k in QWEN_VARIANTS if qwen_model_ready(k)]
    other_keys = [k for k in QWEN_VARIANTS if k not in ready_keys]
    ordered_keys = ready_keys + other_keys

    options = []
    for k in ordered_keys:
        label, _, approx_size, desc, req_mb = QWEN_VARIANTS[k]
        if k in ready_keys:
            options.append((f"{label} [bold green]\\[ready][/bold green]", desc))
        else:
            tag = f" [red](needs ~{req_mb} MB, low disk)[/red]" if avail_mb < req_mb else ""
            options.append((f"{label} ({approx_size}){tag}", desc))

    console.print(f"\n[dim]Free disk space:[/dim] [cyan]{avail_mb / 1024:.2f} GB[/cyan]")
    choice = _prompt_menu("Qwen3-TTS Variant (Apple Silicon MLX)", options, default_idx=1)
    return ordered_keys[choice - 1]


def confirm_qwen_download(variant_key: str) -> bool:
    """Show onboarding warning and disk-space check before downloading Qwen3-TTS."""
    label, repo_id, approx_size, _, req_mb = QWEN_VARIANTS[variant_key]
    dest = qwen_model_dir(variant_key)
    avail_mb = free_disk_mb()
    low_disk = avail_mb < req_mb
    disk_line = (
        f"[bold red]Low disk space:[/bold red] {avail_mb} MB free, need ~{req_mb} MB.\n"
        "[dim]Free up space in Maintenance or pick a smaller variant (0.6B 4-bit).[/dim]\n\n"
        if low_disk
        else f"[dim]•[/dim] Free disk space: [green]{avail_mb / 1024:.2f} GB[/green]\n"
    )
    console.print()
    console.print(
        Panel(
            f"Qwen3-TTS [bold]{label}[/bold] needs a [bold]one-time download ({approx_size})[/bold]:\n"
            f"  [dim]•[/dim] Model: [white]{repo_id}[/white]\n"
            f"  [dim]•[/dim] Saved to: [cyan]{dest}[/cyan]\n"
            f"  {disk_line}"
            "[dim]Delete anytime in Maintenance & Storage to reclaim space.[/dim]",
            title="[bold red]Not Enough Disk Space[/bold red]" if low_disk else "[bold yellow]Qwen3-TTS First-Time Setup[/bold yellow]",
            border_style="red" if low_disk else "yellow",
            box=box.ROUNDED,
            padding=(0, 2),
        )
    )
    choice = _prompt_menu(
        "How would you like to proceed?",
        [
            (f"Download Qwen3-TTS {label}", "Best emotion & style control on M1"),
            ("Cancel & choose another engine", "Use smaller variant, Kokoro, or edge-tts"),
        ],
        default_idx=2 if low_disk else 1,
    )
    return choice == 1


def choose_qwen_speaker() -> str:
    """Display curated Qwen3-TTS speakers and return the selected name."""
    options = [(name, desc) for name, desc in QWEN_SPEAKERS]
    choice = _prompt_menu("Qwen3-TTS Speaker", options, default_idx=1)
    return QWEN_SPEAKERS[choice - 1][0]


def choose_qwen_emotion() -> str:
    """Select an emotion/style preset or enter a custom instruction."""
    table = Table(
        title="[bold cyan]Emotion & Style Instruction[/bold cyan]",
        box=box.ROUNDED,
        border_style="bright_black",
        header_style="bold cyan",
    )
    table.add_column("#", style="bold cyan", justify="right", width=3)
    table.add_column("Preset", style="bold white")
    table.add_column("Instruction", style="dim")

    for idx, (label, inst) in enumerate(EMOTION_PRESETS, start=1):
        table.add_row(str(idx), label, inst or "Default natural delivery")
    table.add_row("0", "[italic]Custom[/italic]", "Type your own emotion/style prompt")
    console.print()
    console.print(table)
    valid = [str(i) for i in range(0, len(EMOTION_PRESETS) + 1)]
    raw = Prompt.ask("[bold]Select emotion[/bold]", choices=valid, default="1", show_choices=False)
    if raw == "0":
        return Prompt.ask("[bold]Custom emotion instruction[/bold]").strip()
    return EMOTION_PRESETS[int(raw) - 1][1]
