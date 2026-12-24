"""Deciplain's own window: the interface in the operating system's web view instead of an external browser.

    python -m backend.desktop_window --url http://127.0.0.1:8000 --state-root DIR

Started by backend.orchestrator_launcher, which also starts the local server and arms the trusted-device sign-in. This
process only shows the page: it has no access to keys, never talks to the server itself, and gives the page no bridge
to Python or to the computer. The interface and the server are exactly the ones a browser window shows.

Windows: Microsoft Edge WebView2 (backend/platform_support/window_windows.py). Other systems, or a Windows computer
without the WebView2 runtime: runtime_status() says so and the launcher opens a browser window as before.

This module holds what does not depend on the system: which addresses may load, the saved window size, and the
command line. It keeps its imports small because it stays in memory as long as the window is open."""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Dict, Optional, Sequence
from urllib.parse import urlsplit

from backend.platform_support import WINDOWS, host_platform

WINDOW_PROFILE_DIRNAME = "window_profile"  # the web view's own profile, apart from browser_profile
WINDOW_STATE_FILENAME = "window_state.json"
WINDOW_LOG_FILENAME = "window.log"
DEVICE_BINDING_FILENAME = "paired_device.json"

EXIT_CLOSED = 0
EXIT_ENGINE_FAILED = 3  # the launcher opens a browser window instead

ALLOW, BLOCK, EXTERNAL = "allow", "block", "external"
_LOOPBACK_HOSTS = ("127.0.0.1", "::1")
_DEVICE_ID_RE = re.compile(r"dev_[0-9a-f]{24}")


def app_origin(url: str) -> str:
    """The origin the window shows. Only a plain loopback address is accepted: no path, query, fragment or user."""
    parts = urlsplit(url)
    if (parts.scheme != "http" or parts.hostname not in _LOOPBACK_HOSTS or not parts.port or parts.username
            or parts.password or parts.path not in ("", "/") or "?" in url or "#" in url):
        raise ValueError("The window opens only Deciplain's own loopback address, without a path or parameters.")
    host = f"[{parts.hostname}]" if ":" in parts.hostname else parts.hostname
    return f"http://{host}:{parts.port}"


def external_url(uri: str) -> Optional[str]:
    """`uri` when it is an ordinary web address that may be handed to the default browser, else None. Everything else
    (file:, javascript:, app protocols, addresses with a user name, control characters) is refused."""
    if not uri or len(uri) > 2000 or any(ord(c) < 33 or ord(c) == 127 for c in uri):
        return None
    try:
        parts = urlsplit(uri)
        _ = parts.port
    except ValueError:
        return None
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username or parts.password:
        return None
    return uri


def navigation_decision(uri: str, origin: str, *, user_initiated: bool, new_window: bool = False) -> str:
    """What happens to an address the page wants to open. In this window: Deciplain's own origin only. Web links the
    person clicked go to the default browser. Everything else is blocked."""
    try:
        parts = urlsplit(uri)
        host = parts.hostname or ""
        same = parts.scheme == "http" and not parts.username and not parts.password and \
            f"http://{f'[{host}]' if ':' in host else host}:{parts.port}" == origin
    except ValueError:
        return BLOCK
    if same:
        return BLOCK if new_window else ALLOW
    if uri == "about:blank" and not new_window:
        return ALLOW
    return EXTERNAL if user_initiated and external_url(uri) else BLOCK


# ------------------------------------------------------------------------------------------------ files

def window_profile_dir(state_root: Path) -> Path:
    """The web view's profile folder, private to the owner. A link in its place is refused, as for the browser."""
    from backend.platform_support.file_security import ensure_private_dir

    folder = Path(state_root) / WINDOW_PROFILE_DIRNAME
    if folder.is_symlink():
        raise PermissionError(f"SYMLINK_ESCAPE_FORBIDDEN: window profile path cannot be a symlink ({folder}).")
    ensure_private_dir(folder)
    return folder


def _write_json(path: Path, data: Dict[str, Any]) -> None:
    if path.is_symlink():
        raise PermissionError(f"SYMLINK_ESCAPE_FORBIDDEN: {path.name} cannot be a symlink.")
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(data), encoding="utf-8")
    os.replace(tmp, path)


def _read_json(path: Path) -> Dict[str, Any]:
    try:
        if path.is_symlink() or path.stat().st_size > 4096:
            return {}
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def paired_device_id(state_root: Path) -> Optional[str]:
    """Which trusted device the window's profile was paired as (an id, not a secret), or None. It is kept inside the
    profile, so deleting the profile also forgets the pairing."""
    value = _read_json(Path(state_root) / WINDOW_PROFILE_DIRNAME / DEVICE_BINDING_FILENAME).get("device_id")
    return value if isinstance(value, str) and _DEVICE_ID_RE.fullmatch(value) else None


def remember_paired_device(state_root: Path, device_id: str) -> None:
    if not _DEVICE_ID_RE.fullmatch(device_id):
        raise ValueError("INVALID_DEVICE_ID")
    _write_json(window_profile_dir(state_root) / DEVICE_BINDING_FILENAME, {"device_id": device_id})


def load_window_state(state_root: Path) -> Dict[str, Any]:
    """The saved position and size: {"rect": [left, top, right, bottom], "maximized": bool}, or {} when unusable."""
    data = _read_json(Path(state_root) / WINDOW_STATE_FILENAME)
    rect = data.get("rect")
    if (not isinstance(rect, list) or len(rect) != 4
            or not all(isinstance(v, int) and not isinstance(v, bool) and abs(v) < 100_000 for v in rect)
            or rect[2] - rect[0] < 200 or rect[3] - rect[1] < 150):
        return {}
    return {"rect": rect, "maximized": data.get("maximized") is True}


def save_window_state(state_root: Path, rect: Sequence[int], maximized: bool) -> None:
    try:
        _write_json(Path(state_root) / WINDOW_STATE_FILENAME, {"rect": [int(v) for v in rect], "maximized": bool(maximized)})
    except OSError:
        pass  # a window that cannot remember its size still works


# ------------------------------------------------------------------------------------------------ the system's window

def runtime_status() -> Dict[str, Any]:
    """Whether Deciplain can open its own window here: {"available", "engine", "version", "reason"}."""
    if host_platform() != WINDOWS:
        return {"available": False, "engine": None, "version": None, "reason": "not implemented for this system yet"}
    from backend.platform_support import window_windows

    return window_windows.runtime_status()


def main(argv: Optional[Sequence[str]] = None) -> int:
    p = argparse.ArgumentParser(prog="backend.desktop_window", description="Deciplain's own window (started by the launcher).")
    p.add_argument("--url", required=True)
    p.add_argument("--state-root", required=True)
    args = p.parse_args(argv)
    origin = app_origin(args.url)
    status = runtime_status()
    if not status["available"]:
        print(status["reason"], file=sys.stderr)
        return EXIT_ENGINE_FAILED
    from backend.platform_support import window_windows

    code = window_windows.AppWindow(origin=origin, state_root=Path(args.state_root).resolve()).run()
    os._exit(code)  # the window is closed; skip Python's own shutdown, which WebView2 could still call back into


if __name__ == "__main__":
    raise SystemExit(main())
