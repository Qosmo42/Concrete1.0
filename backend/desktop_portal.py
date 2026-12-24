"""Folder choice through the freedesktop desktop portal (org.freedesktop.portal.FileChooser).

The portal shows the desktop's own folder dialog (GNOME, KDE and most Wayland desktops provide one), so the folder still
comes from the person at the desktop, never from a path typed into the web page. It is used when neither kdialog nor
zenity is installed. Only the session bus is used; nothing is installed or started.

The call runs on a private GLib main context, so it is safe from a server worker thread and never touches a main loop
someone else owns.
"""

from __future__ import annotations

import os
import secrets
from typing import Any, Optional
from urllib.parse import unquote, urlparse

PORTAL_BUS_NAME = "org.freedesktop.portal.Desktop"
PORTAL_OBJECT = "/org/freedesktop/portal/desktop"
FILE_CHOOSER = "org.freedesktop.portal.FileChooser"
REQUEST_IFACE = "org.freedesktop.portal.Request"


class PortalUnavailable(RuntimeError):
    """No usable portal (no GLib bindings, no session bus, or no portal service)."""


def _gio() -> Any:
    try:
        import gi  # type: ignore

        gi.require_version("Gio", "2.0")
        from gi.repository import Gio, GLib  # type: ignore
    except Exception as exc:  # pragma: no cover - depends on the system packages
        raise PortalUnavailable("PORTAL_BINDINGS_MISSING: python3-gi is not installed.") from exc
    return Gio, GLib


def _session_bus(Gio: Any) -> Any:
    if not os.environ.get("DBUS_SESSION_BUS_ADDRESS") and not os.environ.get("XDG_RUNTIME_DIR"):
        raise PortalUnavailable("PORTAL_NO_SESSION_BUS: no desktop session bus.")
    try:
        return Gio.bus_get_sync(Gio.BusType.SESSION, None)
    except Exception as exc:
        raise PortalUnavailable("PORTAL_NO_SESSION_BUS: the desktop session bus is not reachable.") from exc


def portal_available(*, bus: Any = None) -> bool:
    """Whether a portal service is running or can be started on the session bus. Asks the bus only."""
    try:
        Gio, GLib = _gio()
        conn = bus or _session_bus(Gio)
        for method in ("NameHasOwner", "ListActivatableNames"):
            args = GLib.Variant("(s)", (PORTAL_BUS_NAME,)) if method == "NameHasOwner" else None
            reply = conn.call_sync("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", method,
                                   args, None, Gio.DBusCallFlags.NONE, 3000, None).unpack()[0]
            if (reply is True) or (isinstance(reply, list) and PORTAL_BUS_NAME in reply):
                return True
        return False
    except Exception:
        return False


def pick_folder_via_portal(*, title: str, start_dir: str, timeout_seconds: float = 120.0, bus: Any = None) -> Optional[str]:
    """Shows the portal's folder dialog. The chosen folder's path, None when cancelled. Raises PortalUnavailable."""
    Gio, GLib = _gio()
    conn = bus or _session_bus(Gio)
    if not portal_available(bus=conn):
        raise PortalUnavailable("PORTAL_NOT_RUNNING: no desktop portal on this session bus.")

    ctx = GLib.MainContext.new()
    ctx.push_thread_default()
    try:
        token = f"deciplain_{secrets.token_hex(8)}"
        sender = (conn.get_unique_name() or "").lstrip(":").replace(".", "_")
        handle = f"{PORTAL_OBJECT}/request/{sender}/{token}"
        result: dict = {}

        def on_response(_c: Any, _s: Any, _p: Any, _i: Any, _n: Any, params: Any) -> None:
            code, results = params.unpack()
            result["code"] = int(code)
            result["uris"] = list(results.get("uris") or [])

        # Subscribe before calling, at the handle the portal will use, so a fast answer is not missed.
        sub = conn.signal_subscribe(PORTAL_BUS_NAME, REQUEST_IFACE, "Response", handle, None,
                                    Gio.DBusSignalFlags.NONE, on_response)
        try:
            options = {
                "handle_token": GLib.Variant("s", token),
                "directory": GLib.Variant("b", True),
                "modal": GLib.Variant("b", True),
                "current_folder": GLib.Variant("ay", os.fsencode(start_dir) + b"\0"),
            }
            reply = conn.call_sync(PORTAL_BUS_NAME, PORTAL_OBJECT, FILE_CHOOSER, "OpenFile",
                                   GLib.Variant("(ssa{sv})", ("", title, options)), GLib.VariantType("(o)"),
                                   Gio.DBusCallFlags.NONE, 10000, None)
            returned = reply.unpack()[0]
            if returned != handle:  # an older portal chose its own handle: listen there instead
                conn.signal_unsubscribe(sub)
                sub = conn.signal_subscribe(PORTAL_BUS_NAME, REQUEST_IFACE, "Response", returned, None,
                                            Gio.DBusSignalFlags.NONE, on_response)
            deadline = GLib.get_monotonic_time() + int(timeout_seconds * 1_000_000)
            while "code" not in result:
                if GLib.get_monotonic_time() > deadline:
                    try:
                        conn.call_sync(PORTAL_BUS_NAME, returned, REQUEST_IFACE, "Close", None, None,
                                       Gio.DBusCallFlags.NONE, 3000, None)
                    except Exception:
                        pass
                    raise RuntimeError(f"NATIVE_FOLDER_PICKER_TIMEOUT: desktop folder picker timed out after {int(timeout_seconds)}s.")
                if not ctx.pending():
                    GLib.usleep(20_000)
                ctx.iteration(False)
        finally:
            conn.signal_unsubscribe(sub)
    finally:
        ctx.pop_thread_default()

    if result["code"] != 0 or not result["uris"]:
        return None  # 1: cancelled by the person; 2: ended another way
    uri = urlparse(result["uris"][0])
    if uri.scheme != "file":
        return None
    path = unquote(uri.path)
    return path if os.path.isdir(path) else None
