"""Styled Rich terminal UI and interactive prompts for ZenTTS."""

from rich import box
from rich.console import Console
from rich.panel import Panel
from rich.prompt import Prompt
from rich.table import Table

from . import __version__
from .voices import EDGE_VOICES, KOKORO_VOICES

console = Console()

BANNER_ART = """[bold cyan]███████╗███████╗███╗   ██╗████████╗████████╗███████╗
╚══███╔╝██╔════╝████╗  ██║╚══██╔══╝╚══██╔══╝██╔════╝
  ███╔╝ █████╗  ██╔██╗ ██║   ██║      ██║   ███████╗
 ███╔╝  ██╔══╝  ██║╚██╗██║   ██║      ██║   ╚════██║
███████╗███████╗██║ ╚████║   ██║      ██║   ███████║
╚══════╝╚══════╝╚═╝  ╚═══╝   ╚═╝      ╚═╝   ╚══════╝[/bold cyan]"""


def show_banner() -> None:
    """Display the ZenTTS ASCII art header banner."""
    tagline = f"[bold white]ZenTTS[/bold white] [dim]v{__version__}[/dim]  [dim]|  Local Kokoro-82M (default) & Online edge-tts[/dim]"
    console.print()
    console.print(Panel(f"{BANNER_ART}\n\n{tagline}", border_style="cyan", box=box.ROUNDED, padding=(1, 3)))


def _prompt_menu(title: str, options: list[tuple[str, str]], default_idx: int = 1) -> int:
    """Render a compact colored option menu and return the 1-based choice."""
    table = Table(box=box.SIMPLE, show_header=False, pad_edge=False)
    table.add_column("Key", style="bold cyan", width=4)
    table.add_column("Label", style="bold white")
    table.add_column("Details", style="dim")

    for idx, (label, detail) in enumerate(options, start=1):
        badge = " [green](default)[/green]" if idx == default_idx else ""
        table.add_row(f"[{idx}]", f"{label}{badge}", detail)

    console.print(f"\n[bold cyan]{title}[/bold cyan]")
    console.print(table)
    valid = [str(i) for i in range(1, len(options) + 1)]
    choice = Prompt.ask(
        "[bold]Select[/bold]", choices=valid, default=str(default_idx), show_choices=False
    )
    return int(choice)


def choose_engine(default_engine: str = "kokoro") -> str:
    """Prompt for TTS engine (showing ready badges), Maintenance, or Quit."""
    from .engines import kokoro_models_ready
    from .qwen_engine import QWEN_VARIANTS, qwen_model_ready

    default_key = {"kokoro": "1", "edge": "2", "qwen": "3"}.get(default_engine, "1")
    d = lambda k: " [green](default)[/green]" if k == default_key else ""
    k_tag = " [bold green]\\[ready][/bold green]" if kokoro_models_ready() else ""
    q_tag = " [bold green]\\[ready][/bold green]" if any(qwen_model_ready(k) for k in QWEN_VARIANTS) else ""
    table = Table(box=box.SIMPLE, show_header=False, pad_edge=False)
    table.add_column("Key", style="bold cyan", width=4)
    table.add_column("Label", style="bold white")
    table.add_column("Details", style="dim")
    table.add_row("[1]", f"Kokoro-82M{k_tag}{d('1')}", "Local offline, low RAM (~337 MB)")
    table.add_row("[2]", f"edge-tts [bold green]\\[ready][/bold green]{d('2')}", "Online Microsoft Neural, zero download")
    table.add_row("[3]", f"Qwen3-TTS{q_tag}{d('3')}", "Local MLX on M1, emotion (0.9-2.7 GB)")
    table.add_row("[4]", "Maintenance", "Inspect & delete cached models or output/")
    table.add_row(r"\[q]", "[dim]Quit[/dim]", "Exit ZenTTS")
    console.print("\n[bold cyan]TTS Engine[/bold cyan]")
    console.print(table)
    choice = Prompt.ask("[bold]Select[/bold]", choices=["1", "2", "3", "4", "q", "Q"], default=default_key, show_choices=False)
    return {"1": "kokoro", "2": "edge", "3": "qwen", "4": "maintenance", "q": "quit"}[choice.lower()]


def confirm_kokoro_download(model_dir: str) -> bool:
    """Show a first-run onboarding guide before downloading Kokoro model files."""
    console.print()
    console.print(
        Panel(
            "Kokoro-82M needs a [bold]one-time download (~337 MB)[/bold] for offline audio:\n"
            f"  [dim]•[/dim] kokoro-v1.0.onnx & voices-v1.0.bin\n"
            f"  [dim]•[/dim] Saved to: [cyan]{model_dir}[/cyan]\n\n"
            "[dim]Prefer to skip the download and keep things minimal?\n"
            "Pick option 2 to switch to online edge-tts (instant, zero disk space).[/dim]",
            title="[bold yellow]First-Time Model Setup[/bold yellow]",
            border_style="yellow",
            box=box.ROUNDED,
            padding=(0, 2),
        )
    )
    choice = _prompt_menu(
        "How would you like to proceed?",
        [
            ("Download Kokoro-82M", "Recommended, offline & more natural voices"),
            ("Use edge-tts instead", "Minimal setup, instant start, requires internet"),
        ],
        default_idx=1,
    )
    return choice == 1


def choose_chunk_mode(default_mode: str = "section") -> str:
    """Prompt for text chunking mode."""
    idx_map = {"section": 1, "sentence": 2, "full": 3}
    choice = _prompt_menu(
        "Chunking Mode",
        [
            ("Sections", "~4 sentences each, natural flow"),
            ("Per sentence", "1 sentence per generation"),
            ("Full text", "Entire pasted text in one generation"),
        ],
        default_idx=idx_map.get(default_mode, 1),
    )
    return {1: "section", 2: "sentence", 3: "full"}[choice]


def choose_output_mode(default_mode: str = "combined") -> str:
    """Prompt for combined MP3 vs separate numbered MP3 files."""
    choice = _prompt_menu(
        "Output Mode",
        [
            ("Combined MP3", "Merge all generated clips into one file"),
            ("Separate MP3s", "Save numbered files in a folder"),
        ],
        default_idx=2 if default_mode == "separate" else 1,
    )
    return "separate" if choice == 2 else "combined"


def choose_voice(engine: str) -> str:
    """Render a styled voice table and return the selected voice ID."""
    voices = KOKORO_VOICES if engine == "kokoro" else EDGE_VOICES
    table = Table(
        title=f"[bold cyan]{engine.upper()} Voices[/bold cyan]",
        box=box.ROUNDED,
        border_style="bright_black",
        header_style="bold cyan",
    )
    table.add_column("#", style="bold cyan", justify="right", width=3)
    table.add_column("Voice ID", style="bold white")
    table.add_column("Profile", style="magenta")
    table.add_column("Style", style="dim")

    for idx, (voice_id, profile, style) in enumerate(voices, start=1):
        label = f"{voice_id} [green]*[/green]" if idx == 1 else voice_id
        table.add_row(str(idx), label, profile, style)
    if engine == "kokoro":
        table.add_row("b", "[italic]Blend[/italic]", "Custom", "Mix two Kokoro voices")
    table.add_row("0", "[italic]Custom[/italic]", "Any", "Enter a custom voice ID")

    console.print()
    console.print(table)
    valid = [str(i) for i in range(0, len(voices) + 1)]
    if engine == "kokoro":
        valid += ["b", "B"]
    raw = Prompt.ask(
        "[bold]Select voice[/bold] [dim](* default)[/dim]",
        choices=valid,
        default="1",
        show_choices=False,
    )
    if raw.lower() == "b" and engine == "kokoro":
        from .ui_options import choose_kokoro_blend

        return choose_kokoro_blend()
    if raw == "0":
        custom = Prompt.ask("[bold]Custom voice name[/bold]").strip()
        return custom or voices[0][0]
    return voices[int(raw) - 1][0]


def read_multiline_input(end_marker: str = "END") -> str:
    """Capture single-line or multiline pasted text until the end marker or EOF."""
    console.print()
    console.print(
        Panel(
            f"Paste or type your text below.\n"
            f"Type [bold cyan]{end_marker}[/bold cyan] on a new line and press Enter "
            f"(or press [bold cyan]Ctrl+D[/bold cyan]) to start generating.",
            title="[bold cyan]Input Text[/bold cyan]",
            border_style="bright_black",
            box=box.ROUNDED,
            padding=(0, 2),
        )
    )

    lines: list[str] = []
    while True:
        try:
            line = input()
        except EOFError:
            break
        if line.strip().upper() == end_marker.upper():
            break
        lines.append(line)

    return "\n".join(lines).strip()
