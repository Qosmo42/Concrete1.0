"""Test persistence without importing Decky or touching a real installation."""
import asyncio
import importlib.util
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class BackendTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.directory = Path(self.tmp.name)
        stub = types.ModuleType("decky")
        stub.DECKY_PLUGIN_SETTINGS_DIR = str(self.directory)
        stub.logger = types.SimpleNamespace(info=lambda *_: None, warning=lambda *_: None)
        sys.modules["decky"] = stub
        spec = importlib.util.spec_from_file_location("ff_backend", ROOT / "main.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.plugin = module.Plugin()

    def tearDown(self):
        self.tmp.cleanup()
        sys.modules.pop("decky", None)

    def test_first_run_and_atomic_save(self):
        self.assertEqual(asyncio.run(self.plugin.get_settings()), {})
        data = {"enabled": True, "collections": [{"id": "c", "name": "Test", "appIds": [1]}]}
        self.assertTrue(asyncio.run(self.plugin.save_settings(data)))
        self.assertEqual(asyncio.run(self.plugin.get_settings()), data)
        self.assertEqual(len(list(self.directory.iterdir())), 1)

    def test_corrupt_settings_and_diagnostics(self):
        (self.directory / "settings.json").write_text("not json")
        self.assertEqual(asyncio.run(self.plugin.get_settings()), {})
        path = Path(asyncio.run(self.plugin.save_diagnostics({"roles": {"home": 1}})))
        self.assertEqual(json.loads(path.read_text()), {"roles": {"home": 1}})

    def test_reports_use_unique_names_and_preserve_existing_snapshots(self):
        legacy = self.directory / "compatibility.json"
        legacy.write_text('{"legacy": true}')
        first = Path(asyncio.run(self.plugin.save_diagnostics({"snapshot": 1})))
        second = Path(asyncio.run(self.plugin.save_diagnostics({"snapshot": 2})))
        self.assertNotEqual(first, second)
        self.assertTrue(first.name.startswith("compatibility-"))
        self.assertEqual(json.loads(first.read_text()), {"snapshot": 1})
        self.assertEqual(json.loads(second.read_text()), {"snapshot": 2})
        self.assertEqual(json.loads(legacy.read_text()), {"legacy": True})
        with self.assertRaises(ValueError):
            asyncio.run(self.plugin.save_diagnostics({"oversized": "x" * 150000}))
        self.assertEqual(len(list(self.directory.iterdir())), 3)

    def test_limits_and_input_type(self):
        with self.assertRaises(ValueError):
            asyncio.run(self.plugin.save_settings(["wrong"]))
        with self.assertRaises(ValueError):
            asyncio.run(self.plugin.save_settings({"x": "z" * 300000}))
        self.assertFalse((self.directory / "settings.json").exists())


if __name__ == "__main__":
    unittest.main()
