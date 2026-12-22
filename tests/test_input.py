"""Simulated input preferences and hardware observations only."""
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch

module = runpy.run_path(str(Path(__file__).resolve().parents[1] / "skills/macos/scripts/macos-input"))
from preference_runtime import PreferenceError, same


class Input(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "store"
        self.cli = module["InputCLI"](module["FIELDS"], self.root, "fixture", "test")
        self.cli.native = self.native
        self.values = {"delay": 30, "repeat": 5, "mouse-speed": 1.0, "natural-scroll": False}
        self.writes = []
        self.denied = set()
        self.managed = set()
        self.effect = None

    def native(self, keys, change=None):
        rows = []
        for key in keys:
            if key in self.denied:
                raise PreferenceError("denied")
            rows.append(dict(managed=key in self.managed, value=self.values.get(key)))
            if change:
                old, new = change
                self.assertTrue(same(self.values.get(key), old))
                self.assertTrue((self.root / "pending.json").is_file())
                self.writes.append((key, new))
                if new is None:
                    self.values.pop(key, None)
                else:
                    self.values[key] = new
                if self.effect:
                    self.effect(key, new)
        return rows

    def command(self, line):
        return self.cli.main(line.split())

    def test_inventory(self):
        with patch.object(module["os"], "geteuid", return_value=501), \
                patch.object(module["subprocess"], "run") as swift:
            swift.return_value.returncode = 0
            swift.return_value.stderr = ""
            swift.return_value.stdout = '{"interval_seconds":0.1,"delay_seconds":0.5}'
            self.assertEqual(self.command("timing")["delay_seconds"], 0.5)
            swift.return_value.stdout = '[]'
            self.assertEqual(self.command("devices"), [])
            self.assertTrue(swift.call_args.args[0][-1].endswith("input-devices.swift"))
            swift.return_value.returncode = 1
            with self.assertRaises(PreferenceError):
                self.command("devices")
        self.assertFalse(self.root.exists())

    def test_repeat_only(self):
        self.assertEqual(self.command("set repeat=3 --dry-run")["after"], {"repeat": 3})
        self.assertFalse(self.root.exists())
        with self.assertRaises(PreferenceError):
            self.command("set repeat=3")
        self.command("set repeat=3 --verified")
        self.command("set repeat=3")
        self.assertEqual(self.values["delay"], 30)
        self.command("undo")
        self.assertEqual(self.writes, [("repeat", 3), ("repeat", 5)])

    def test_pointer_and_drift(self):
        self.command("set mouse-speed=1.5 --verified")
        self.assertNotIn("trackpad-speed", self.values)
        self.values["mouse-speed"] = 2.0
        with self.assertRaises(PreferenceError):
            self.command("undo")
        self.assertEqual(len(self.writes), 1)

    def test_shared_scroll(self):
        self.command("profile save work natural-scroll")
        for line in ["set natural-scroll=on --verified", "reset natural-scroll --verified"]:
            with self.assertRaisesRegex(PreferenceError, "shared"):
                self.command(line)
        self.assertFalse(self.writes)
        self.command("set natural-scroll=on --verified --shared-scroll")
        with self.assertRaisesRegex(PreferenceError, "shared"):
            self.command("profile restore work --verified")
        self.assertIn("scrolling", self.command("profile restore work --dry-run"))
        self.command("profile restore work --verified --shared-scroll")
        self.assertIs(self.values["natural-scroll"], False)

    def test_absence(self):
        self.assertIsNone(self.command("status trackpad-speed")["trackpad-speed"]["override"])
        with self.assertRaises(PreferenceError):
            self.command("set trackpad-speed=2 --verified")
        self.command("set trackpad-speed=2 --verified --override-absent")
        self.assertIs(type(self.values["trackpad-speed"]), float)
        self.command("undo")
        self.assertNotIn("trackpad-speed", self.values)

    def test_access(self):
        self.denied.add("delay")
        self.managed.add("mouse-speed")
        for line in ["set repeat=4 delay=25 --verified", "profile save work delay",
                     "set mouse-speed=1.5 --verified"]:
            with self.assertRaises(PreferenceError):
                self.command(line)
        self.assertFalse(self.writes)

    def test_rollback(self):
        def fail(key, new):
            if key == "delay" and new == 25:
                raise PreferenceError("sync failed")
        self.effect = fail
        with self.assertRaisesRegex(PreferenceError, "reverted"):
            self.command("set repeat=3 delay=25 --verified")
        self.assertEqual(self.writes[-2:], [("delay", 30), ("repeat", 5)])
        self.assertFalse((self.root / "pending.json").exists())

    def test_drift_during_rollback(self):
        def drift(key, new):
            if key == "delay" and new == 25:
                self.values["repeat"] = 2
        self.effect = drift
        with self.assertRaisesRegex(PreferenceError, "unresolved"):
            self.command("set repeat=3 delay=25 --verified")
        self.assertEqual(self.values["repeat"], 2)
        self.assertEqual(self.values["delay"], 30)
        self.assertEqual(self.command("recovery")["before"]["repeat"], 5)

    def test_invalid(self):
        for item in ["repeat=1", "repeat=2.0", "delay=0", "delay=61", "mouse-speed=-1",
                     "trackpad-speed=nan", "mouse-speed=3.1", "natural-scroll=1", "dock-size=32"]:
            with self.assertRaises(PreferenceError):
                self.command("set " + item + " --verified")
        self.values["repeat"] = 300000
        with self.assertRaises(PreferenceError):
            self.command("reset repeat --verified")
        self.assertFalse(self.writes)


if __name__ == "__main__":
    unittest.main()
