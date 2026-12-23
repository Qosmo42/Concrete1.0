"""OCCI (Offline Conversation Copilot) core package."""

from __future__ import annotations

import importlib.metadata
import tomllib
from pathlib import Path


def _read_version() -> str:
    """Resolve package version cleanly from ``pyproject.toml`` or installed metadata."""
    candidates = [
        Path(__file__).resolve().parent.parent / "pyproject.toml",
        Path.cwd() / "pyproject.toml",
    ]
    for path in candidates:
        if path.is_file():
            try:
                data = tomllib.loads(path.read_text(encoding="utf-8"))
                ver = data.get("project", {}).get("version")
                if isinstance(ver, str) and ver.strip():
                    return ver.strip()
            except (OSError, tomllib.TOMLDecodeError):
                continue
    try:
        return importlib.metadata.version("occi")
    except importlib.metadata.PackageNotFoundError:
        return "0.2.0"


__version__ = _read_version()
