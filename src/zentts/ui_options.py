"""Additional Rich option prompts for format, polish, pause gap, and voice blending."""

from rich import box
from rich.prompt import Prompt
from rich.table import Table

from .audio import AUDIO_FORMATS
from .ui import _prompt_menu, console
from .voices import KOKORO_VOICES, SINHALA_VOICES


def choose_format(default_fmt: str = "mp3-std") -> str:
    """Prompt for output audio format and compression quality."""
    keys = list(AUDIO_FORMATS.keys())
    options = [(AUDIO_FORMATS[k][1], AUDIO_FORMATS[k][2]) for k in keys]
    default_idx = keys.index(default_fmt) + 1 if default_fmt in keys else 1
    choice = _prompt_menu("Output Format", options, default_idx=default_idx)
    return keys[choice - 1]


def choose_polish(default_polish: bool = False) -> bool:
    """Prompt to enable optional broadcast dynamics compression and loudness normalization."""
    choice = _prompt_menu(
        "Voiceover Polish",
        [
            ("Off", "Raw engine output"),
            ("Podcast Polish", "Compression + loudness leveling (-16 LUFS)"),
        ],
        default_idx=2 if default_polish else 1,
    )
    return choice == 2


def choose_pause_ms(default_pause: int = 250) -> int:
    """Prompt for silence gap inserted between combined clips."""
    options = [
        ("250 ms", "Natural breath pause between clips"),
        ("0 ms", "No added gap"),
        ("500 ms", "Relaxed half-second pause"),
        ("800 ms", "Slow dramatic pause"),
    ]
    values = [250, 0, 500, 800]
    default_idx = values.index(default_pause) + 1 if default_pause in values else 1
    choice = _prompt_menu("Pause Between Clips", options, default_idx=default_idx)
    return values[choice - 1]


def choose_speed(default_speed: float = 1.0) -> float:
    """Prompt for Kokoro speech speed."""
    raw = Prompt.ask("\n[bold cyan]Speed[/bold cyan]", default=str(default_speed)).strip()
    try:
        return float(raw)
    except ValueError:
        console.print(f"[yellow]Invalid speed '{raw}', using {default_speed}.[/yellow]")
        return default_speed


def choose_kokoro_blend() -> str:
    """Prompt the user to blend two Kokoro voices into a custom ratio spec."""
    table = Table(
        title="[bold cyan]Blend Two Kokoro Voices[/bold cyan]",
        box=box.ROUNDED,
        border_style="bright_black",
        header_style="bold cyan",
    )
    table.add_column("#", style="bold cyan", justify="right", width=3)
    table.add_column("Voice ID", style="bold white")
    table.add_column("Profile", style="magenta")
    for idx, (voice_id, profile, _) in enumerate(KOKORO_VOICES, start=1):
        table.add_row(str(idx), voice_id, profile)
    console.print()
    console.print(table)

    valid = [str(i) for i in range(1, len(KOKORO_VOICES) + 1)]
    first = int(Prompt.ask("[bold]Primary voice #[/bold]", choices=valid, default="1", show_choices=False))
    second = int(Prompt.ask("[bold]Secondary voice #[/bold]", choices=valid, default="3", show_choices=False))
    pct_raw = Prompt.ask("[bold]Primary mix %[/bold] [dim](1-99)[/dim]", default="70").strip()
    try:
        pct = max(1, min(99, int(pct_raw)))
    except ValueError:
        pct = 70
    name_a = KOKORO_VOICES[first - 1][0]
    name_b = KOKORO_VOICES[second - 1][0]
    blend_spec = f"{name_a}:{pct / 100:.2f}+{name_b}:{(100 - pct) / 100:.2f}"
    console.print(f"[dim]Using blend:[/dim] [magenta]{blend_spec}[/magenta]")
    return blend_spec


def choose_sinhala_voice(current_engine: str) -> str:
    """Notify user of detected Sinhala text and pick a Sri Lankan edge-tts voice."""
    note = "Switching from Kokoro-82M to edge-tts for Sinhala support." if current_engine == "kokoro" else "Using edge-tts Sinhala voices."
    console.print(f"\n[yellow]Sinhala text detected.[/yellow] [dim]{note}[/dim]")
    options = [(f"{vid} ({prof})", style) for vid, prof, style in SINHALA_VOICES]
    choice = _prompt_menu("Sinhala Voice", options, default_idx=1)
    return SINHALA_VOICES[choice - 1][0]
