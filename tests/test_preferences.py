"""Offline preference fixtures. No Finder or Dock access."""
import importlib.machinery
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

loader = importlib.machinery.SourceFileLoader(
    "preferences", str(Path(__file__).resolve().parents[1] / "skills/macos/scripts/macos-preferences"))
prefs = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
loader.exec_module(prefs)
from preference_runtime import PreferenceError, PreconditionFailed, same


class Preferences(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "store"
        self.values = {"dock-size": 48.0, "dock-position": "bottom", "dock-autohide": False}
        self.writes = []
        self.managed = set()
        self.denied = set()
        self.effect = None
        for name, value in (("root", self.root), ("native", self.native)):
            mock = patch.object(prefs.cli, name, value)
            mock.start()
            self.addCleanup(mock.stop)

    def native(self, keys, change=None):
        rows = []
        for key in keys:
            if key in self.denied:
                raise PreferenceError("Access denied")
            rows.append(dict(value=self.values.get(key), managed=key in self.managed))
            if change:
                old, new = change
                self.assertTrue(same(old, self.values.get(key)))
                self.assertTrue((self.root / "pending.json").is_file())
                self.writes.append((key, new))
                if self.effect:
                    self.effect(key, new)
                if new is None:
                    self.values.pop(key, None)
                else:
                    self.values[key] = new
        return rows

    def cli(self, line):
        return prefs.cli.main(line.split())

    def test_absence(self):
        self.assertIsNone(self.cli("status extensions")["extensions"]["override"])
        self.assertIs(self.cli("status dock-autohide")["dock-autohide"]["override"], False)
        self.assertEqual(self.cli("set extensions=on --dry-run")["check_absent"], ["extensions"])
        self.assertFalse(self.root.exists())
        with self.assertRaises(PreferenceError):
            self.cli("set extensions=on")
        self.cli("set extensions=on --override-absent")
        self.cli("set extensions=on")
        self.cli("undo --dry-run")
        self.cli("undo")
        self.assertEqual(self.writes, [("extensions", True), ("extensions", None)])
        self.assertNotIn("extensions", self.values)
        self.assertFalse((self.root / "undo.json").exists())

    def test_profiles(self):
        self.cli("profile save desk dock-size dock-position extensions")
        self.assertEqual(self.cli("profile list"), ["desk"])
        self.assertIsNone(self.cli("profile show desk")["extensions"])
        with self.assertRaises(PreferenceError):
            self.cli("profile save desk extensions")
        self.cli("set dock-size=60 extensions=on --override-absent")
        self.assertIs(type(self.values["dock-size"]), float)
        self.cli("profile restore desk --dry-run")
        self.assertTrue(self.values["extensions"])
        self.values["dock-autohide"] = True
        self.cli("profile restore desk")
        self.assertEqual(self.values["dock-size"], 48)
        self.assertTrue(self.values["dock-autohide"])
        self.assertNotIn("extensions", self.values)
        self.cli("undo")
        self.assertTrue(self.values["extensions"])
        self.assertEqual(self.values["dock-size"], 60)

    def test_denial_and_management(self):
        self.denied.add("extensions")
        for line in ["status extensions", "set dock-size=32 extensions=on --override-absent",
                     "profile save example extensions"]:
            with self.assertRaises(PreferenceError):
                self.cli(line)
        self.managed.add("dock-size")
        self.assertTrue(self.cli("status dock-size")["dock-size"]["managed"])
        with self.assertRaises(PreferenceError):
            self.cli("reset dock-position dock-size")
        self.assertFalse(self.writes)

    def test_drift(self):
        self.cli("set dock-position=left dock-size=60")
        self.values["dock-position"] = "right"
        with self.assertRaises(PreferenceError):
            self.cli("undo")
        self.assertEqual(len(self.writes), 2)
        self.assertEqual(self.values["dock-size"], 60)

    def test_failure_after_save(self):
        def fail(key, value):
            if value == "left":
                self.values[key] = value
                raise PreferenceError("sync failed")
        self.cli("reset dock-autohide")
        self.effect = fail
        with self.assertRaises(PreferenceError):
            self.cli("set dock-size=32 dock-position=left")
        self.assertEqual(self.writes[-2:], [("dock-position", "bottom"), ("dock-size", 48)])
        self.cli("undo")
        self.assertIs(self.values["dock-autohide"], False)

    def test_intervening_edit(self):
        def fail(key, value):
            if value == "left":
                self.values["dock-size"] = 70
                raise PreferenceError("denied")
        self.effect = fail
        with self.assertRaisesRegex(PreferenceError, "unresolved"):
            self.cli("set dock-size=32 dock-position=left")
        self.assertEqual(self.values["dock-size"], 70)
        self.assertEqual(self.cli("recovery")["before"]["dock-size"], 48)
        with self.assertRaises(PreferenceError):
            self.cli("reset dock-size")

    def test_type_drift_during_rollback(self):
        def fail(key, value):
            if value == "left":
                self.values["dock-autohide"] = 1  # Same truth value, different plist type.
                raise PreferenceError("denied")
        self.effect = fail
        with self.assertRaisesRegex(PreferenceError, "unresolved"):
            self.cli("set dock-autohide=on dock-position=left")
        self.assertIs(type(self.values["dock-autohide"]), int)
        self.assertEqual(len(self.writes), 2)

    def test_precondition_failure(self):
        def fail(key, value):
            self.values[key] = value  # Concurrent change before the native write.
            raise PreconditionFailed("changed")
        self.effect = fail
        with self.assertRaisesRegex(PreferenceError, "changed"):
            self.cli("set dock-position=left")
        self.assertEqual(self.values["dock-position"], "left")
        self.assertFalse((self.root / "pending.json").exists())

    def test_invalid(self):
        for line in ["set dock-size=129", "set dock-position=on", "set extensions=1",
                     "set extensions=off extensions=on", "reset all",
                     "profile save ../bad extensions", "profile save desk bad"]:
            with self.assertRaises(PreferenceError):
                self.cli(line)
        self.values["extensions"] = 1
        with self.assertRaises(PreferenceError):
            self.cli("reset extensions")
        (self.root / "profile-bad.json").write_text(json.dumps(dict(version=1, values={"bad": True})))
        (self.root / "profile-bad.json").chmod(0o600)
        with self.assertRaises(PreferenceError):
            self.cli("profile restore bad")
        self.assertFalse(self.writes)


if __name__ == "__main__":
    unittest.main()
