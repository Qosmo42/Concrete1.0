"""Where Deciplain keeps its state on each system (only when no --state-root is given).

- Linux: unchanged (an existing ~/.local/state/system_orchestrator, else $XDG_STATE_HOME/deciplain); decided in
  integration/runtime_config.py.
- Windows: %LOCALAPPDATA%\\Deciplain\\state (local to this computer, never roaming).
- macOS: ~/Library/Application Support/Deciplain/state.
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Mapping, Optional

from backend.platform_support import MACOS, WINDOWS, host_platform


def native_state_root(environ: Mapping[str, str] = os.environ, home: Optional[Path] = None) -> Optional[Path]:
    """The state folder for Windows or macOS, or None on Linux (which keeps its own rule)."""
    home = Path(home) if home is not None else Path.home()
    plat = host_platform()
    if plat == WINDOWS:
        local = (environ.get("LOCALAPPDATA") or "").strip()
        base = Path(local) if local and Path(local).is_absolute() else home / "AppData" / "Local"
        return base / "Deciplain" / "state"
    if plat == MACOS:
        return home / "Library" / "Application Support" / "Deciplain" / "state"
    return None
