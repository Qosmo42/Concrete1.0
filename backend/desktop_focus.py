"""Brings Deciplain's own desktop window back to the front after a sign-in window has closed.

KWin (the KDE window manager) is asked to activate the window the launcher opened, found by its window class and title. Nothing else
is read or changed. If that is not possible, a desktop notification says the sign-in window has closed. Off in tests and
wherever desktop notifications are off."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile

from integration.desktop_notifications import DesktopNotificationDispatcher

_SCRIPT = """
var want = %s;
var wins = workspace.windowList ? workspace.windowList() : workspace.clientList();
for (var i = 0; i < wins.length; i++) {
  var cls = String(wins[i].resourceClass).toLowerCase();
  // Under Wayland Chrome names an --app window after its address instead of the class the launcher asks for.
  var app = cls.indexOf("chrome-127.0.0.1__") === 0 && String(wins[i].caption).toLowerCase().indexOf("deciplain") !== -1;
  if (cls.indexOf(want) !== -1 || app) {
    if (workspace.windowList) { workspace.activeWindow = wins[i]; } else { workspace.activeClient = wins[i]; }
    break;
  }
}
"""


def _kwin(*args: str) -> str:
    r = subprocess.run(["qdbus6", "org.kde.KWin", *args], capture_output=True, text=True, timeout=3)
    if r.returncode != 0:
        raise RuntimeError("KWin did not accept the request")
    return (r.stdout or "").strip()


def return_to_deciplain() -> str:
    """"raised", "notified" or "none"."""
    from backend.orchestrator_launcher import CHROME_APP_CLASS

    sender = DesktopNotificationDispatcher()
    if not sender._is_enabled_env() or not os.environ.get("DBUS_SESSION_BUS_ADDRESS"):
        return "none"
    if shutil.which("qdbus6"):
        name = f"deciplain_return_{os.getpid()}"
        path = None
        try:
            with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as fh:
                fh.write(_SCRIPT % json.dumps(CHROME_APP_CLASS.lower()))
                path = fh.name
            sid = _kwin("/Scripting", "org.kde.kwin.Scripting.loadScript", path, name)
            if re.fullmatch(r"\d+", sid):
                try:
                    _kwin(f"/Scripting/Script{sid}", "org.kde.kwin.Script.run")
                    return "raised"
                finally:
                    _kwin("/Scripting", "org.kde.kwin.Scripting.unloadScript", name)
        except (OSError, RuntimeError, subprocess.SubprocessError):
            pass
        finally:
            if path:
                try:
                    os.unlink(path)
                except OSError:
                    pass
    ok = sender._send_via_notify_send("normal", "Deciplain: Sign-in window closed", "Return to Connected accounts in Deciplain to see the result.")
    return "notified" if ok else "none"
