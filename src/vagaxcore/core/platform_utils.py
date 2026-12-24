"""Cross-platform OS utilities (Windows 11, Ubuntu 24.04, macOS)."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any


def atomic_replace(
    src: Path,
    dst: Path,
    retries: int = 6,
    base_delay: float = 0.05,
) -> None:
    """Replace ``dst`` with ``src``, retrying transient Windows PermissionErrors."""
    last_error: OSError | None = None
    for attempt in range(retries):
        try:
            os.replace(src, dst)
            return
        except PermissionError as exc:
            last_error = exc
            if attempt == retries - 1:
                raise
            time.sleep(base_delay * (attempt + 1))
    if last_error is not None:
        raise last_error


def atomic_write_text(path: Path, text: str) -> None:
    """Atomically write UTF-8 text to ``path`` using temp file + fsync + replace."""
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f"{target.name}.", suffix=".tmp", dir=target.parent)
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        atomic_replace(tmp_path, target)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


def open_path(target: Path | str) -> bool:
    """Open a local path or URL using the platform default handler.

    Returns ``True`` when a handler was invoked, ``False`` when unavailable.
    Never invokes a shell.
    """
    value = str(target)
    try:
        if sys.platform == "win32":
            os.startfile(value)  # type: ignore[attr-defined]  # noqa: S606
            return True
        if sys.platform == "darwin":
            opener = shutil.which("open")
            if not opener:
                return False
            subprocess.Popen([opener, value], close_fds=True)  # noqa: S603
            return True
        opener = shutil.which("xdg-open")
        if not opener:
            return False
        subprocess.Popen([opener, value], close_fds=True)  # noqa: S603
        return True
    except OSError:
        return False


_WINDOWS_TOAST = (
    "$x=[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]"
    "::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02);"
    "$t=$x.GetElementsByTagName('text');"
    "$null=$t.Item(0).AppendChild($x.CreateTextNode($env:VAGAXCORE_NOTICE_TITLE));"
    "$null=$t.Item(1).AppendChild($x.CreateTextNode($env:VAGAXCORE_NOTICE_BODY));"
    "$id='{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';"
    "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id)"
    ".Show([Windows.UI.Notifications.ToastNotification]::new($x))"
)
_MAC_SCRIPT = "on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run"


def notify(title: str, body: str) -> bool:
    """Send an optional desktop notification; silently no-ops when unavailable.

    The text always travels as an argument or environment variable, never as script code.
    """
    options: dict[str, Any] = {}
    if sys.platform.startswith("linux"):
        binary = shutil.which("notify-send")
        arguments = [str(title), str(body)]
    elif sys.platform == "darwin":
        binary = shutil.which("osascript")
        arguments = ["-e", _MAC_SCRIPT, str(title), str(body)]
    elif sys.platform == "win32":
        binary = shutil.which("powershell")
        arguments = ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", _WINDOWS_TOAST]
        options["env"] = {**os.environ, "VAGAXCORE_NOTICE_TITLE": str(title), "VAGAXCORE_NOTICE_BODY": str(body)}
    else:
        return False
    if not binary:
        return False
    try:
        subprocess.run(  # noqa: S603
            [binary, *arguments],
            check=False,
            timeout=15,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            **options,
        )
    except (OSError, subprocess.SubprocessError):
        return False
    return True


def build_respawn_command(
    target_args: list[str],
    delay: float = 1.0,
    platform_override: str | None = None,
) -> tuple[list[str], dict[str, Any]]:
    """Build a pure-Python detached respawn command without ``sh -c``."""
    plat = sys.platform if platform_override is None else platform_override
    cmd = [sys.executable, "-m", "vagaxcore.core._respawn", str(delay), *target_args]
    if plat == "win32":
        create_new_group = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
        detached = getattr(subprocess, "DETACHED_PROCESS", 0x00000008)
        return cmd, {"creationflags": create_new_group | detached, "close_fds": True}
    return cmd, {"start_new_session": True, "close_fds": True}


def respawn_self(target_args: list[str], delay: float = 1.0) -> None:
    """Spawn a delayed replacement process and terminate the current process."""
    cmd, kwargs = build_respawn_command(target_args, delay=delay)
    subprocess.Popen(cmd, **kwargs)  # noqa: S603
    os._exit(0)
