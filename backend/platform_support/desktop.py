"""Desktop integration: the browser window, the folder dialog, notifications, startup error messages, and the terminal
window used for a provider's own sign-in.

- Linux: unchanged (the callers keep their KDE/GNOME/portal code; Konsole or `x-terminal-emulator` for sign-in).
- Windows: Chromium-based browsers found in their standard install folders (Microsoft Edge is part of Windows 10/11);
  the system folder dialog; toast notifications; a message box for startup errors.
- macOS: browsers in /Applications; the system folder dialog and notifications through AppleScript (`osascript`).
Text that reaches a dialog or notification is passed as data (arguments or environment), never spliced into a
script, so a project name cannot inject commands. The folder always comes from the person at the desktop."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Mapping, Optional, Sequence, Tuple

from backend.platform_support import LINUX, MACOS, WINDOWS, PlatformFeatureUnavailable, host_platform


def terminal_argv(inner: List[str], title: str) -> Optional[List[str]]:
    """The command that runs `inner` in a new terminal window, or None when no supported terminal is available.
    - Linux: Konsole, else `x-terminal-emulator`.
    - macOS: Terminal opens a private, one-time `.command` file that runs `inner` and deletes itself. `open` needs no
      permission to control other apps (AppleScript would) and ends at once (terminal_returns_at_once).
    - Windows: `inner` itself, started in a new console window (terminal_popen_kwargs)."""
    plat = host_platform()
    if plat == MACOS:
        return _mac_terminal_argv(inner, title)
    if plat == WINDOWS:
        return list(inner)
    if plat != LINUX:
        return None
    if shutil.which("konsole"):
        return ["konsole", "--separate", "-p", f"tabtitle={title}", "-e", *inner]
    if shutil.which("x-terminal-emulator"):
        return ["x-terminal-emulator", "-e", *inner]
    return None


def _mac_terminal_argv(inner: List[str], title: str) -> Optional[List[str]]:
    import shlex
    import tempfile

    opener = "/usr/bin/open"
    if not os.path.exists(opener) or not os.path.isdir("/System/Applications/Utilities/Terminal.app"):
        return None
    folder = tempfile.mkdtemp(prefix="deciplain-signin-")  # mode 0700: only the owner can read or change it
    script = os.path.join(folder, "sign-in.command")
    text = ("#!/bin/sh\n"
            f"printf '\\033]0;%s\\007' {shlex.quote(title)}\n"
            'rm -rf -- "$(dirname -- "$0")"\n'  # one use only
            f"exec {shlex.join(inner)}\n")
    fd = os.open(script, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o700)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(text)
    return [opener, "-a", "Terminal", script]


def terminal_returns_at_once() -> bool:
    """True where the command from terminal_argv ends as soon as the window is open (macOS `open`)."""
    return host_platform() == MACOS


def terminal_popen_kwargs() -> Dict[str, object]:
    """How to start terminal_argv's command: on Windows in a new console window of its own, elsewhere detached."""
    if host_platform() == WINDOWS:
        return {"creationflags": 0x00000010 | 0x00000200}  # CREATE_NEW_CONSOLE | CREATE_NEW_PROCESS_GROUP
    from backend.platform_support.processes import detached_popen_kwargs

    return detached_popen_kwargs()


# ------------------------------------------------------------------------------------------------ browsers

# Chromium-based browsers (they support an `--app` window with its own profile), in order of preference: Google Chrome
# first, as on Linux; Microsoft Edge is always present on Windows 10 and 11.
_WINDOWS_CHROMIUM: Tuple[Tuple[str, str], ...] = (
    ("PROGRAMFILES", r"Google\Chrome\Application\chrome.exe"),
    ("PROGRAMFILES(X86)", r"Google\Chrome\Application\chrome.exe"),
    ("LOCALAPPDATA", r"Google\Chrome\Application\chrome.exe"),
    ("PROGRAMFILES", r"Chromium\Application\chrome.exe"),
    ("LOCALAPPDATA", r"Chromium\Application\chrome.exe"),
    ("PROGRAMFILES", r"BraveSoftware\Brave-Browser\Application\brave.exe"),
    ("LOCALAPPDATA", r"BraveSoftware\Brave-Browser\Application\brave.exe"),
    ("PROGRAMFILES(X86)", r"Microsoft\Edge\Application\msedge.exe"),
    ("PROGRAMFILES", r"Microsoft\Edge\Application\msedge.exe"),
    ("LOCALAPPDATA", r"Vivaldi\Application\vivaldi.exe"),
)
_WINDOWS_FIREFOX: Tuple[Tuple[str, str], ...] = (
    ("PROGRAMFILES", r"Mozilla Firefox\firefox.exe"),
    ("PROGRAMFILES(X86)", r"Mozilla Firefox\firefox.exe"),
)
_MAC_CHROMIUM: Tuple[str, ...] = (
    "Google Chrome.app/Contents/MacOS/Google Chrome",
    "Chromium.app/Contents/MacOS/Chromium",
    "Brave Browser.app/Contents/MacOS/Brave Browser",
    "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "Vivaldi.app/Contents/MacOS/Vivaldi",
)
_MAC_FIREFOX: Tuple[str, ...] = ("Firefox.app/Contents/MacOS/firefox",)


def _windows_candidates(table, environ: Mapping[str, str]) -> List[str]:
    out = []
    for var, rel in table:
        base = environ.get(var) or environ.get(var.upper())
        if base:
            out.append(str(Path(base) / rel))
    return out


def _mac_candidates(table, home: Path) -> List[str]:
    return [str(root / rel) for root in (Path("/Applications"), home / "Applications") for rel in table]


def browser_candidates(kind: str, *, environ: Optional[Mapping[str, str]] = None,
                       home: Optional[Path] = None) -> List[str]:
    """Where a Chromium-based ('chromium') or Firefox ('firefox') browser is installed on Windows or macOS."""
    environ = os.environ if environ is None else environ
    plat = host_platform()
    if plat == WINDOWS:
        return _windows_candidates(_WINDOWS_CHROMIUM if kind == "chromium" else _WINDOWS_FIREFOX, environ)
    if plat == MACOS:
        return _mac_candidates(_MAC_CHROMIUM if kind == "chromium" else _MAC_FIREFOX, home or Path.home())
    return []


def find_browser(kind: str, *, exists=os.path.isfile, **kw) -> Optional[str]:
    for path in browser_candidates(kind, **kw):
        if exists(path):
            return path
    return None


def app_window_extra_args() -> List[str]:
    """Extra browser arguments per system (Linux names the window class so the desktop groups it)."""
    return []


# ------------------------------------------------------------------------------------------------ folder dialog

_TK_PICKER = r"""
import os, sys, tkinter
from tkinter import filedialog
root = tkinter.Tk(); root.withdraw()
try:
    root.attributes("-topmost", True)
except Exception:
    pass
path = filedialog.askdirectory(title=os.environ["DECIPLAIN_PICKER_TITLE"], initialdir=os.environ["DECIPLAIN_PICKER_START"], mustexist=True, parent=root)
root.destroy()
sys.stdout.write(path or "")
"""

_PS_PICKER = r"""
Add-Type -AssemblyName System.Windows.Forms
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$d = New-Object System.Windows.Forms.FolderBrowserDialog
$d.Description = $env:DECIPLAIN_PICKER_TITLE
$d.SelectedPath = $env:DECIPLAIN_PICKER_START
$d.ShowNewFolderButton = $false
if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) }
"""

_AS_PICKER = ('on run argv', 'POSIX path of (choose folder with prompt (item 1 of argv) default location '
              '(POSIX file (item 2 of argv)))', 'end run')


def folder_picker_commands(title: str, start_dir: str) -> List[Tuple[List[str], Dict[str, str]]]:
    """The folder-dialog commands to try, in order, with the environment each needs. Text goes in as data."""
    plat = host_platform()
    env = {"DECIPLAIN_PICKER_TITLE": title, "DECIPLAIN_PICKER_START": start_dir, "PYTHONIOENCODING": "utf-8"}
    if plat == WINDOWS:
        cmds = [([sys.executable, "-I", "-c", _TK_PICKER], env)]
        ps = shutil.which("powershell") or shutil.which("powershell.exe")
        if ps:
            cmds.append(([ps, "-NoProfile", "-NonInteractive", "-STA", "-Command", _PS_PICKER], env))
        return cmds
    if plat == MACOS:
        argv = ["osascript"]
        for line in _AS_PICKER:
            argv += ["-e", line]
        return [(argv + [title, start_dir], {})]
    return []


def pick_folder(*, title: str, start_dir: str, timeout_seconds: float = 120.0, runner=subprocess.run) -> Optional[str]:
    """Shows the system's folder dialog (Windows, macOS). The chosen folder, or None when cancelled."""
    cmds = folder_picker_commands(title, start_dir)
    if not cmds:
        raise PlatformFeatureUnavailable("the folder dialog", "Linux uses kdialog, zenity or the desktop portal.")
    last_error: Optional[str] = None
    for argv, extra_env in cmds:
        env = dict(os.environ, **extra_env)
        try:
            proc = runner(argv, capture_output=True, text=True, encoding="utf-8", errors="replace", env=env,
                          timeout=timeout_seconds, check=False,
                          **({"creationflags": 0x08000000} if host_platform() == WINDOWS else {}))  # CREATE_NO_WINDOW
        except subprocess.TimeoutExpired as exc:
            raise RuntimeError(f"NATIVE_FOLDER_PICKER_TIMEOUT: the folder dialog timed out after "
                               f"{int(timeout_seconds)}s.") from exc
        except OSError as exc:
            last_error = str(exc)
            continue
        out = (proc.stdout or "").strip()
        if proc.returncode == 0:
            if not out:
                return None  # cancelled
            path = out.rstrip("/\\") or out
            return path if os.path.isdir(path) else None
        if host_platform() == MACOS and proc.returncode == 1:
            return None  # osascript: the person cancelled (error -128)
        if "No module named" in (proc.stderr or "") or "tkinter" in (proc.stderr or "").lower():
            last_error = "tkinter is not installed"
            continue
        last_error = (proc.stderr or "").strip()[:200] or f"exit {proc.returncode}"
    raise RuntimeError(f"NATIVE_FOLDER_PICKER_UNAVAILABLE: the system folder dialog could not be shown ({last_error}).")


# ------------------------------------------------------------------------------------------------ notifications

_PS_TOAST = r"""
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml('<toast><visual><binding template="ToastGeneric"><text></text><text></text></binding></visual></toast>')
$t = $xml.GetElementsByTagName('text')
$t.Item(0).AppendChild($xml.CreateTextNode($env:DECIPLAIN_NOTIFY_TITLE)) | Out-Null
$t.Item(1).AppendChild($xml.CreateTextNode($env:DECIPLAIN_NOTIFY_BODY)) | Out-Null
$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show((New-Object Windows.UI.Notifications.ToastNotification $xml))
"""


def notification_command(title: str, body: str) -> Optional[Tuple[List[str], Dict[str, str]]]:
    """The command (and environment) that shows a desktop notification on Windows or macOS, or None."""
    plat = host_platform()
    title, body = str(title)[:120], str(body)[:300]
    if plat == WINDOWS:
        ps = shutil.which("powershell") or shutil.which("powershell.exe")
        if not ps:
            return None
        return ([ps, "-NoProfile", "-NonInteractive", "-Command", _PS_TOAST],
                {"DECIPLAIN_NOTIFY_TITLE": title, "DECIPLAIN_NOTIFY_BODY": body})
    if plat == MACOS:
        return (["osascript", "-e", "on run argv", "-e", "display notification (item 2 of argv) with title (item 1 of argv)",
                 "-e", "end run", title, body], {})
    return None


def notify(title: str, body: str, *, runner=subprocess.run) -> bool:
    """Shows a non-secret desktop notification. False when it could not be shown."""
    cmd = notification_command(title, body)
    if cmd is None:
        return False
    argv, extra_env = cmd
    try:
        proc = runner(argv, env=dict(os.environ, **extra_env), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                      stderr=subprocess.DEVNULL, timeout=10.0, check=False,
                      **({"creationflags": 0x08000000} if host_platform() == WINDOWS else {}))
        return proc.returncode == 0
    except Exception:
        return False


def show_error_dialog(title: str, message: str) -> bool:
    """A blocking error message on Windows (message box) or macOS (alert). False where not available."""
    plat = host_platform()
    try:
        if plat == WINDOWS:  # pragma: no cover - Windows only
            import ctypes

            ctypes.windll.user32.MessageBoxW(None, str(message)[:360], str(title)[:120], 0x10 | 0x40000)  # error, topmost
            return True
        if plat == MACOS:
            subprocess.run(["osascript", "-e", "on run argv", "-e",
                            "display alert (item 1 of argv) message (item 2 of argv) as critical", "-e", "end run",
                            str(title)[:120], str(message)[:360]], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=600, check=False)
            return True
    except Exception:
        return False
    return False


def desktop_session_available(environ: Optional[Mapping[str, str]] = None) -> bool:
    """Whether a person's desktop is there to show windows on. Windows and macOS: always (a service account without a
    desktop simply gets no window). Linux: a display or Wayland session."""
    env = os.environ if environ is None else environ
    if host_platform() in (WINDOWS, MACOS):
        return True
    return bool(env.get("WAYLAND_DISPLAY") or env.get("DISPLAY"))


def open_url_default_browser(url: str) -> bool:
    """Opens a URL in the default browser (used only when no app-window browser exists)."""
    import webbrowser

    return bool(webbrowser.open(url, new=1))


def describe_browser_command(argv: Sequence[str]) -> str:
    return " ".join(str(a) for a in argv[:1])
