"""Desktop portability: the folder dialog through the freedesktop portal, and the window on non-Chromium systems.

The portal tests run a private D-Bus daemon with a small stand-in portal service, so they speak the real portal
protocol without showing anything on the desktop.
"""
import os
import select
import shutil
import subprocess
import sys
import tempfile
import textwrap
import time
import unittest
from pathlib import Path
from unittest import mock

try:
    import gi

    gi.require_version("Gio", "2.0")
    from gi.repository import Gio

    HAVE_GIO = True
except Exception:  # pragma: no cover
    HAVE_GIO = False

from backend import desktop_portal
from backend import orchestrator_launcher as launcher

PRIVATE_BUS_CONFIG = """<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN"
 "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig><type>session</type><listen>unix:tmpdir=/tmp</listen><auth>EXTERNAL</auth>
<policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy>
</busconfig>"""

STAND_IN_PORTAL = textwrap.dedent('''
    import sys
    from gi.repository import Gio, GLib
    mode, folder = sys.argv[1], sys.argv[2]
    XML = """<node><interface name="org.freedesktop.portal.FileChooser">
      <method name="OpenFile"><arg type="s" direction="in"/><arg type="s" direction="in"/>
        <arg type="a{sv}" direction="in"/><arg type="o" direction="out"/></method>
    </interface></node>"""
    loop = GLib.MainLoop()
    seen = {}
    def call(conn, sender, path, iface, method, params, inv):
        parent, title, opts = params.unpack()
        seen["directory"] = opts.get("directory")
        handle = "/org/freedesktop/portal/desktop/request/%s/%s" % (sender.lstrip(":").replace(".", "_"), opts["handle_token"])
        inv.return_value(GLib.Variant("(o)", (handle,)))
        code = 0 if mode == "choose" else 1
        results = {"uris": GLib.Variant("as", ["file://" + folder])} if code == 0 and seen["directory"] else {}
        def answer():
            conn.emit_signal(sender, handle, "org.freedesktop.portal.Request", "Response",
                             GLib.Variant("(ua{sv})", (code, results)))
            return False
        GLib.timeout_add(50, answer)
    def on_bus(conn, name):
        info = Gio.DBusNodeInfo.new_for_xml(XML).interfaces[0]
        conn.register_object("/org/freedesktop/portal/desktop", info, call, None, None)
    def on_name(conn, name):
        print("ready", flush=True)
    Gio.bus_own_name(Gio.BusType.SESSION, "org.freedesktop.portal.Desktop", 0, on_bus, on_name, None)
    loop.run()
''')


@unittest.skipUnless(HAVE_GIO and shutil.which("dbus-daemon"), "needs python3-gi and dbus-daemon")
class PortalFolderDialogTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.base = Path(self._tmp.name)
        self.folder = self.base / "My Project"
        self.folder.mkdir()
        # A bus of its own with no service directories, so no real desktop service can be started on it.
        conf = self.base / "bus.conf"
        conf.write_text(PRIVATE_BUS_CONFIG)  # abstract socket: no path-length limit
        self.daemon = subprocess.Popen(["dbus-daemon", f"--config-file={conf}", "--nofork", "--print-address=1"],
                                       stdout=subprocess.PIPE, text=True)
        self.address = self._line(self.daemon, "dbus-daemon")
        self.env = dict(os.environ, DBUS_SESSION_BUS_ADDRESS=self.address)
        self.portal = None

    def tearDown(self):
        for proc in (self.portal, self.daemon):
            if proc is not None:
                proc.terminate()
                proc.wait(timeout=5)
                proc.stdout.close()
        self._tmp.cleanup()

    def _start_portal(self, mode):
        script = self.base / "stand_in_portal.py"
        script.write_text(STAND_IN_PORTAL)
        self.portal = subprocess.Popen([sys.executable, str(script), mode, str(self.folder)], env=self.env,
                                       stdout=subprocess.PIPE, text=True)
        self.assertEqual(self._line(self.portal, "stand-in portal"), "ready")

    def _line(self, proc, what):
        # Never wait forever on a helper that failed to start.
        ready, _, _ = select.select([proc.stdout], [], [], 10)
        line = proc.stdout.readline().strip() if ready else ""
        if not line:
            self.fail(f"{what} did not start (exit code {proc.poll()})")
        return line

    def _bus(self):
        flags = Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION
        return Gio.DBusConnection.new_for_address_sync(self.address, flags, None, None)

    def test_no_portal_on_the_bus_is_reported_not_guessed(self):
        bus = self._bus()
        self.assertFalse(desktop_portal.portal_available(bus=bus))
        with self.assertRaises(desktop_portal.PortalUnavailable):
            desktop_portal.pick_folder_via_portal(title="t", start_dir=str(self.base), bus=bus)

    def test_folder_chosen_in_the_portal_dialog_is_returned(self):
        self._start_portal("choose")
        bus = self._bus()
        self.assertTrue(desktop_portal.portal_available(bus=bus))
        start = time.monotonic()
        picked = desktop_portal.pick_folder_via_portal(title="Open Project Folder", start_dir=str(self.base),
                                                       timeout_seconds=10, bus=bus)
        self.assertEqual(picked, str(self.folder), "the portal is asked for a folder (directory=true), path decoded")
        self.assertLess(time.monotonic() - start, 5)

    def test_cancel_in_the_portal_dialog_returns_nothing(self):
        self._start_portal("cancel")
        self.assertIsNone(desktop_portal.pick_folder_via_portal(title="t", start_dir=str(self.base),
                                                                timeout_seconds=10, bus=self._bus()))


@unittest.skipUnless(sys.platform.startswith("linux"), "Linux desktop behaviour (kdialog, zenity, the desktop portal); the Windows and macOS paths are tested in tests/test_platform_x2.py")
class FolderDialogOrderTests(unittest.TestCase):
    def test_portal_is_used_only_without_kdialog_and_zenity(self):
        from backend import orchestrator_api as api

        env = {"WAYLAND_DISPLAY": "wayland-0"}
        with mock.patch.dict(os.environ, env), mock.patch.object(api.shutil, "which", return_value=None), \
                mock.patch("backend.desktop_portal.pick_folder_via_portal", return_value="/srv/work/proj") as portal:
            self.assertEqual(api._invoke_kde_kdialog_folder_picker(), "/srv/work/proj")
            portal.assert_called_once()
        with mock.patch.dict(os.environ, env), mock.patch.object(api.shutil, "which", return_value=None), \
                mock.patch("backend.desktop_portal.pick_folder_via_portal",
                           side_effect=desktop_portal.PortalUnavailable("none")):
            with self.assertRaises(RuntimeError) as ctx:
                api._invoke_kde_kdialog_folder_picker()
            self.assertIn("operator_cli project register", str(ctx.exception))

        def which(name):
            return "/usr/bin/kdialog" if name == "kdialog" else None

        done = subprocess.CompletedProcess([], 0, stdout="/srv/work/kde\n", stderr="")
        with mock.patch.dict(os.environ, env), mock.patch.object(api.shutil, "which", side_effect=which), \
                mock.patch.object(api.subprocess, "run", return_value=done) as run, \
                mock.patch("backend.desktop_portal.pick_folder_via_portal") as portal:
            self.assertEqual(api._invoke_kde_kdialog_folder_picker(), "/srv/work/kde")
            self.assertEqual(run.call_args[0][0][0], "/usr/bin/kdialog")
            portal.assert_not_called()


@unittest.skipUnless(sys.platform.startswith("linux"), "Linux desktop behaviour (browsers found on PATH); the Windows and macOS paths are tested in tests/test_platform_x2.py")
class BrowserWindowTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.state = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def _which(self, available):
        return lambda name: f"/usr/bin/{name}" if name in available else None

    def test_chromium_browsers_keep_the_app_window(self):
        with mock.patch.object(launcher.shutil, "which", side_effect=self._which({"chromium", "firefox"})):
            argv = launcher.build_chrome_launch_command(state_root=self.state, url="http://127.0.0.1:8000")
        self.assertEqual(argv[0], "/usr/bin/chromium")
        self.assertIn("--app=http://127.0.0.1:8000", argv)
        self.assertTrue(any(a.startswith("--user-data-dir=") for a in argv))

    def test_firefox_gets_its_own_clean_profile_window(self):
        with mock.patch.object(launcher.shutil, "which", side_effect=self._which({"firefox"})):
            argv = launcher.build_chrome_launch_command(state_root=self.state, url="http://127.0.0.1:8000")
        self.assertEqual(argv[0], "/usr/bin/firefox")
        self.assertIn("--new-instance", argv)
        profile = Path(argv[argv.index("--profile") + 1])
        self.assertTrue(profile.is_dir())
        self.assertEqual(profile.parent, self.state.resolve(), "a profile of its own inside the state folder")
        self.assertEqual(profile.stat().st_mode & 0o777, 0o700)
        self.assertEqual(argv[-1], "http://127.0.0.1:8000")

    def test_no_supported_browser_names_both_options_and_the_address(self):
        with mock.patch.object(launcher.shutil, "which", return_value=None):
            with self.assertRaises(RuntimeError) as ctx:
                launcher.build_chrome_launch_command(state_root=self.state, url="http://127.0.0.1:8000")
        msg = str(ctx.exception)
        self.assertIn("Firefox", msg)
        self.assertIn("Chromium", msg)


if __name__ == "__main__":
    unittest.main()
