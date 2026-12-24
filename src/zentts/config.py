"""Persist and load optional user default settings in ~/.config/zentts/defaults.json."""

import json
import os
from pathlib import Path
from typing import Any

from rich.prompt import Confirm

from .ui import console


def get_config_path() -> Path:
    """Return the path to the saved defaults JSON file."""
    config_home = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))
    return config_home / "zentts" / "defaults.json"


def load_defaults() -> dict[str, Any]:
    """Load saved default settings, returning an empty dict if none exist."""
    path = get_config_path()
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_defaults(settings: dict[str, Any]) -> Path:
    """Write default settings to disk as JSON."""
    path = get_config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(settings, indent=2) + "\n", encoding="utf-8")
    return path


def ask_save_defaults(settings: dict[str, Any]) -> bool:
    """Ask whether to save current settings as defaults (always defaults to No)."""
    console.print()
    if Confirm.ask(
        "[dim]Save current settings as defaults for next time?[/dim]",
        default=False,
    ):
        path = save_defaults(settings)
        console.print(f"[green]✓[/green] [dim]Saved defaults to {path}[/dim]")
        return True
    return False
