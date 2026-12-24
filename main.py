"""Unprivileged Decky backend for local, atomic settings persistence."""

import json
import os
import tempfile
from pathlib import Path
from datetime import datetime, timezone
from typing import Any

import decky

MAX_SETTINGS_BYTES = 256 * 1024
MAX_DIAGNOSTICS_BYTES = 128 * 1024


class Plugin:
    """Keep configuration in Decky's designated plugin directory."""

    async def _main(self) -> None:
        decky.logger.info("Frosted Fluorite backend ready.")

    @staticmethod
    def _directory() -> Path:
        directory = decky.DECKY_PLUGIN_SETTINGS_DIR
        if not directory:
            raise RuntimeError("Decky's plugin settings directory is unavailable.")
        path = Path(directory)
        path.mkdir(parents=True, exist_ok=True)
        return path

    @staticmethod
    def _atomic_json(path: Path, value: Any, limit: int) -> None:
        payload = json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        if len(payload.encode("utf-8")) > limit:
            raise ValueError("Frosted Fluorite data exceeds the size limit.")
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w", encoding="utf-8", dir=path.parent, delete=False
            ) as output:
                temporary = Path(output.name)
                output.write(payload)
                output.flush()
                os.fsync(output.fileno())
            os.replace(temporary, path)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)

    async def get_settings(self) -> dict:
        """Return defaults on first run or when a settings file is invalid."""
        path = self._directory() / "settings.json"
        try:
            if path.stat().st_size > MAX_SETTINGS_BYTES:
                return {}
            value = json.loads(path.read_text(encoding="utf-8"))
            return value if isinstance(value, dict) else {}
        except FileNotFoundError:
            return {}
        except (ValueError, OSError):
            decky.logger.warning("Unable to read Frosted Fluorite settings.")
            return {}

    async def save_settings(self, settings: dict) -> bool:
        """Accept structured JSON, never an arbitrary path or shell command."""
        if not isinstance(settings, dict):
            raise ValueError("Expected a settings object.")
        self._atomic_json(
            self._directory() / "settings.json", settings, MAX_SETTINGS_BYTES
        )
        return True

    async def save_diagnostics(self, report: dict) -> str:
        """Write a local compatibility report without account or game data."""
        if not isinstance(report, dict):
            raise ValueError("Expected a diagnostics object.")
        # Reserve a unique name even if multiple saves occur in the same second.
        # Preserve all prior snapshots (including legacy compatibility.json).
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
        fd, filename = tempfile.mkstemp(
            prefix=f"compatibility-{stamp}Z-", suffix=".json", dir=self._directory()
        )
        os.close(fd)
        path = Path(filename)
        try:
            self._atomic_json(path, report, MAX_DIAGNOSTICS_BYTES)
        except Exception:
            path.unlink(missing_ok=True)
            raise
        return str(path)
