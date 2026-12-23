"""Official Wispr Flow desktop capability probe and safe launcher (no unofficial APIs or UI automation)."""

from __future__ import annotations

import os
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

try:
    import winreg
except ImportError:  # pragma: no cover - non-Windows fallback
    winreg = None  # type: ignore[assignment]


@dataclass(frozen=True, slots=True)
class WisprCapabilities:
    """Verified Wispr Flow desktop control capabilities on the current machine."""

    desktop_app_installed: bool
    desktop_exe_path: Path | None
    url_scheme_registered: bool
    direct_recording_control_supported: bool = False
    direct_notetaker_open_supported: bool = False
    live_recording_status_supported: bool = False
    primary_action_label: str = "Open Wispr Flow"
    limitation_summary: str = (
        "Official Wispr Flow Remote MCP is read-only. Direct Notetaker start/stop "
        "and live recording status are not officially exposed; AudioFlow can launch "
        "Wispr Flow and sync completed transcripts."
    )

    def to_dict(self) -> dict[str, Any]:
        """Serialize capability report for CLI diagnostics."""
        return {
            "desktop_app_installed": self.desktop_app_installed,
            "desktop_exe_path": str(self.desktop_exe_path) if self.desktop_exe_path else None,
            "url_scheme_registered": self.url_scheme_registered,
            "direct_recording_control_supported": self.direct_recording_control_supported,
            "direct_notetaker_open_supported": self.direct_notetaker_open_supported,
            "live_recording_status_supported": self.live_recording_status_supported,
            "primary_action_label": self.primary_action_label,
            "limitation_summary": self.limitation_summary,
        }


def _check_url_scheme_registered(scheme: str = "wispr-flow") -> bool:
    if winreg is None:
        return False
    for root, subkey in (
        (winreg.HKEY_CURRENT_USER, rf"Software\Classes\{scheme}"),
        (winreg.HKEY_CLASSES_ROOT, scheme),
    ):
        try:
            with winreg.OpenKey(root, subkey):
                return True
        except OSError:
            continue
    return False


def _candidate_exe_paths(local_app_data: Path | None) -> list[Path]:
    if local_app_data is None:
        return []
    candidates: list[Path] = []
    squirrel_root = local_app_data / "WisprFlow"
    if squirrel_root.is_dir():
        app_dirs = sorted(
            (p for p in squirrel_root.iterdir() if p.is_dir() and p.name.startswith("app-")),
            key=lambda p: p.name,
            reverse=True,
        )
        for app_dir in app_dirs:
            candidates.append(app_dir / "Wispr Flow.exe")
        candidates.append(squirrel_root / "Wispr Flow.exe")
    candidates.append(local_app_data / "Programs" / "WisprFlow" / "Wispr Flow.exe")
    return candidates


def detect_wispr_desktop_app(
    local_app_data: Path | None = None,
    url_scheme_check: Callable[[str], bool] | None = None,
) -> WisprCapabilities:
    """Detect locally installed Wispr Flow desktop app and official control capabilities."""
    if local_app_data is None:
        raw_lad = os.environ.get("LOCALAPPDATA", "").strip()
        base_lad = Path(raw_lad) if raw_lad else None
    else:
        base_lad = local_app_data

    exe_path: Path | None = None
    for candidate in _candidate_exe_paths(base_lad):
        try:
            if candidate.is_file():
                exe_path = candidate
                break
        except OSError:
            continue

    checker = url_scheme_check or _check_url_scheme_registered
    scheme_ok = bool(checker("wispr-flow"))

    installed = exe_path is not None or scheme_ok
    return WisprCapabilities(
        desktop_app_installed=installed,
        desktop_exe_path=exe_path,
        url_scheme_registered=scheme_ok,
        direct_recording_control_supported=False,
        direct_notetaker_open_supported=False,
        live_recording_status_supported=False,
        primary_action_label="Open Wispr Flow",
    )


def open_wispr_flow(
    capabilities: WisprCapabilities | None = None,
    launcher: Callable[[str], Any] | None = None,
) -> tuple[bool, str]:
    """Open the official Wispr Flow desktop app or registered URL protocol safely."""
    caps = capabilities if capabilities is not None else detect_wispr_desktop_app()
    target: str | None = None
    if caps.desktop_exe_path is not None:
        target = str(caps.desktop_exe_path)
    elif caps.url_scheme_registered:
        target = "wispr-flow://"

    if not target:
        return (False, "Wispr Flow desktop app not found on this PC.")

    if launcher is not None:
        try:
            launcher(target)
            return (True, "Opened Wispr Flow")
        except Exception as exc:
            return (False, f"Could not open Wispr Flow: {exc}")

    if sys.platform != "win32":
        return (False, "Opening Wispr Flow desktop app is only supported on Windows.")

    try:
        os.startfile(target)
        return (True, "Opened Wispr Flow")
    except Exception as exc:
        # Fallback to URL scheme if launching the exe directly failed.
        if caps.desktop_exe_path is not None and caps.url_scheme_registered and target != "wispr-flow://":
            try:
                os.startfile("wispr-flow://")
                return (True, "Opened Wispr Flow")
            except Exception as fallback_exc:
                return (False, f"Could not open Wispr Flow: {fallback_exc}")
        return (False, f"Could not open Wispr Flow: {exc}")
