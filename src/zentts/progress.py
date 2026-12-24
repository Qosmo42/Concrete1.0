"""Rich progress bar, byte formatting, and completion summary helpers for ZenTTS."""

from rich import box
from rich.panel import Panel
from rich.progress import (
    BarColumn,
    MofNCompleteColumn,
    Progress,
    SpinnerColumn,
    TaskProgressColumn,
    TextColumn,
    TimeElapsedColumn,
    TimeRemainingColumn,
)

from .ui import console


def build_progress() -> Progress:
    """Create a detailed Rich progress bar with percent, elapsed time, and ETA."""
    return Progress(
        SpinnerColumn(style="cyan"),
        MofNCompleteColumn(),
        BarColumn(bar_width=28, complete_style="cyan", finished_style="green"),
        TaskProgressColumn(),
        TimeElapsedColumn(),
        TextColumn("[dim]eta[/dim]"),
        TimeRemainingColumn(),
        TextColumn("[dim]{task.description}[/dim]"),
        console=console,
    )


def format_size(num_bytes: int) -> str:
    """Format a byte count as a compact human-readable string."""
    if num_bytes < 1024:
        return f"{num_bytes} B"
    if num_bytes < 1024 * 1024:
        return f"{num_bytes / 1024:.1f} KB"
    return f"{num_bytes / (1024 * 1024):.2f} MB"


def show_done_panel(title: str, path_str: str, total_bytes: int, elapsed: float) -> None:
    """Render a summary panel with output path, file size, and elapsed time."""
    console.print()
    console.print(
        Panel(
            f"[bold green]{title}[/bold green]\n"
            f"[white]{path_str}[/white]\n"
            f"[dim]Size:[/dim] [cyan]{format_size(total_bytes)}[/cyan]  "
            f"[dim]Time:[/dim] [cyan]{elapsed:.1f}s[/cyan]",
            border_style="green",
            box=box.ROUNDED,
            padding=(0, 2),
        )
    )
