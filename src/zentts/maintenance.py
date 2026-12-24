"""Maintenance and storage cleanup menu for reclaiming model and output disk space."""

import shutil
from pathlib import Path

from rich import box
from rich.panel import Panel
from rich.prompt import Confirm, Prompt
from rich.table import Table

from .engines import get_kokoro_dir
from .progress import format_size
from .qwen_engine import QWEN_VARIANTS, qwen_model_dir
from .ui import console


def _dir_size(path: Path) -> int:
    """Return total byte size of all files inside a directory."""
    if not path.exists():
        return 0
    return sum(f.stat().st_size for f in path.rglob("*") if f.is_file())


def scan_storage_items() -> list[tuple[str, str, Path, int]]:
    """Collect installed model directories and output folder with byte sizes."""
    items: list[tuple[str, str, Path, int]] = []

    kokoro_dir = get_kokoro_dir()
    if kokoro_dir.exists() and _dir_size(kokoro_dir) > 0:
        items.append(("model", "Kokoro-82M (fp32)", kokoro_dir, _dir_size(kokoro_dir)))

    for key, (label, _, _, _, _) in QWEN_VARIANTS.items():
        qdir = qwen_model_dir(key)
        if qdir.exists() and _dir_size(qdir) > 0:
            items.append(("model", f"Qwen3-TTS {label}", qdir, _dir_size(qdir)))

    output_dir = Path.cwd() / "output"
    if output_dir.exists() and _dir_size(output_dir) > 0:
        items.append(("output", "Generated output/", output_dir, _dir_size(output_dir)))

    return items


def _delete_path(path: Path, label: str) -> None:
    size = _dir_size(path)
    shutil.rmtree(path, ignore_errors=True)
    console.print(f"  [green]✓[/green] Deleted [white]{label}[/white] ([cyan]{format_size(size)}[/cyan] freed)")


def run_maintenance_menu() -> None:
    """Display installed models/output sizes and let the user reclaim disk space."""
    while True:
        items = scan_storage_items()
        total_bytes = sum(size for _, _, _, size in items)
        model_items = [it for it in items if it[0] == "model"]

        console.print()
        if not items:
            console.print(
                Panel(
                    "[green]No downloaded models or output files found.[/green]\n"
                    "[dim]Your disk cache is already clean.[/dim]",
                    title="[bold cyan]Maintenance & Storage[/bold cyan]",
                    border_style="cyan",
                    box=box.ROUNDED,
                    padding=(0, 2),
                )
            )
            return

        table = Table(
            title="[bold cyan]Maintenance & Storage Cleanup[/bold cyan]",
            box=box.ROUNDED,
            border_style="bright_black",
            header_style="bold cyan",
        )
        table.add_column("#", style="bold cyan", justify="right", width=3)
        table.add_column("Item", style="bold white")
        table.add_column("Size", style="magenta", justify="right")
        table.add_column("Location", style="dim")

        for idx, (_, label, path, size) in enumerate(items, start=1):
            table.add_row(str(idx), label, format_size(size), str(path))
        if len(model_items) > 1:
            table.add_row("a", "[yellow]Delete ALL models[/yellow]", format_size(sum(s for _, _, _, s in model_items)), "Keep output/")
        table.add_row("0", "[dim]Back to main menu[/dim]", "", "")

        console.print(table)
        console.print(f"[dim]Total reclaimable:[/dim] [bold cyan]{format_size(total_bytes)}[/bold cyan]")

        valid = [str(i) for i in range(0, len(items) + 1)]
        if len(model_items) > 1:
            valid += ["a", "A"]

        choice = Prompt.ask("[bold]Select item to remove[/bold]", choices=valid, default="0", show_choices=False)
        if choice == "0":
            return
        if choice.lower() == "a":
            if Confirm.ask("[bold yellow]Delete all cached models?[/bold yellow]", default=False):
                for _, label, path, _ in model_items:
                    _delete_path(path, label)
            continue

        _, label, path, size = items[int(choice) - 1]
        if Confirm.ask(f"[bold yellow]Delete {label} ({format_size(size)})?[/bold yellow]", default=False):
            _delete_path(path, label)
