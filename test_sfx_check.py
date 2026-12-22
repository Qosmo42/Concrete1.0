import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from sfx_check import has_audio_suffix, inspect_paths, relative_budget_issues

SCRIPT = Path(__file__).with_name("sfx_check.py")


class ScanTests(unittest.TestCase):
    def run_scan(self, folder, *flags):
        return subprocess.run([sys.executable, str(SCRIPT), str(folder), "--json", *flags],
                              capture_output=True, text=True)

    def test_clean_cli_and_non_audio_ignored(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "bell.WAV").write_bytes(b"not read by scanner")
            (root / "bad.txt").write_text("ignore")
            result = self.run_scan(root)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(json.loads(result.stdout),
                             {"audio_files": 1, "skipped_links": 0,
                              "issues": [], "scan_errors": []})
            self.assertEqual((root / "bell.WAV").read_bytes(), b"not read by scanner")

    def test_missing_directory(self):
        with TemporaryDirectory() as tmp:
            result = self.run_scan(Path(tmp) / "missing")
            self.assertEqual(result.returncode, 2)
            report = json.loads(result.stdout)
            self.assertEqual(report["audio_files"], 0)
            self.assertEqual(report["issues"], [])
            self.assertEqual(len(report["scan_errors"]), 1)
            self.assertEqual(report["scan_errors"][0]["path"], ".")
            self.assertTrue(report["scan_errors"][0]["error"])
            self.assertNotIn(tmp, result.stdout)

    def test_audio_names_with_trailing_spaces_and_dots(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            malformed = {"door.wav ", "bell.WAV.", "click.ogg. "}
            for name in {"room.flac", "ignore.txt "} | malformed:
                try:
                    (root / name).touch()
                except OSError:
                    if name in malformed or name == "ignore.txt ":
                        self.skipTest("Volume cannot create names ending in spaces or dots")
                    raise
            if not malformed.issubset({path.name for path in root.iterdir()}):
                self.skipTest("Volume trims trailing spaces or dots")
            result = self.run_scan(root)
            self.assertEqual(result.returncode, 1, result.stderr)
            report = json.loads(result.stdout)
            self.assertEqual(report["audio_files"], 4)
            self.assertEqual(report["scan_errors"], [])
            self.assertEqual(report["issues"],
                             [{"code": "windows-trailing", "paths": [name]}
                              for name in sorted(malformed)])

    def test_audio_suffix_classification_with_trailing_spaces_and_dots(self):
        for name in ("door.wav ", "bell.WAV.", "click.ogg. "):
            with self.subTest(name=name):
                self.assertTrue(has_audio_suffix(name))
                self.assertEqual(inspect_paths([(name,)])[0]["code"], "windows-trailing")
        self.assertFalse(has_audio_suffix("ignore.txt "))

    def test_collision_cli(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "Bell.wav").touch()
            alias = root / "bell.WAV"
            if alias.exists():
                self.skipTest("Volume already case-folds filenames")
            alias.touch()
            result = self.run_scan(root)
            self.assertEqual(result.returncode, 1, result.stderr)
            findings = json.loads(result.stdout)["issues"]
            self.assertEqual(findings[0], {"code": "portable-name-collision",
                                           "paths": ["Bell.wav", "bell.WAV"]})

    def test_unicode_collision(self):
        found = inspect_paths([("Café.wav",), ("Cafe\u0301.wav",)])
        self.assertEqual([i["code"] for i in found], ["portable-name-collision"])

    def test_conflicting_ancestor_folders_with_different_files(self):
        found = inspect_paths([("SFX", "a.wav"), ("sfx", "b.wav")])
        self.assertEqual(found, [{"code": "portable-name-collision",
                                  "paths": ["SFX", "sfx"]}])

    def test_illegal_segments_and_reserved_devices(self):
        found = inspect_paths([("bad:folder", "COM¹.wav"), ("ok.", "bell.wav"),
                               ("NUL .wav",), ("立體聲.wav",)])
        self.assertEqual([i["code"] for i in found],
                         ["windows-device", "windows-character", "windows-device",
                          "windows-trailing"])

    def test_directory_symlink_isnt_followed(self):
        with TemporaryDirectory() as tmp, TemporaryDirectory() as outside:
            Path(outside, "hidden.wav").touch()
            try:
                Path(tmp, "linked").symlink_to(outside, target_is_directory=True)
            except (OSError, NotImplementedError):
                self.skipTest("Symlinks unavailable")
            result = self.run_scan(tmp)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(json.loads(result.stdout)["audio_files"], 0)
            self.assertEqual(json.loads(result.stdout)["skipped_links"], 1)


class RelativeBudgetTests(unittest.TestCase):
    def test_empty_or_disabled(self):
        self.assertEqual(relative_budget_issues([], 10), [])
        self.assertEqual(relative_budget_issues([("a.wav",)], None), [])
        self.assertEqual(relative_budget_issues([()], 1), [])

    def test_equality_and_over_budget(self):
        self.assertEqual(relative_budget_issues([("ab.wav",)], 6), [])
        self.assertEqual(relative_budget_issues([("abc.wav",)], 6),
                         [{"code": "relative-path-budget", "paths": ["abc.wav"],
                           "units": 7, "budget": 6}])

    def test_nested_separators(self):
        paths = [("sfx", "ui", "click.wav"), ("short.ogg",)]
        self.assertEqual(relative_budget_issues(paths, 15)[0]["units"], 16)
        self.assertEqual(relative_budget_issues(paths, 16), [])

    def test_emoji_and_unpaired_surrogate(self):
        self.assertEqual(relative_budget_issues([("🎉.wav",), ("a.mp3",)], 5)[0]["units"], 6)
        lone = chr(0xD800) + ".wav"
        self.assertEqual(relative_budget_issues([(lone,)], 4)[0]["units"], 5)

    def test_sorting(self):
        found = relative_budget_issues([("z.wav",), ("a.wav",), ("m.wav",)], 1)
        self.assertEqual([entry["paths"][0] for entry in found], ["a.wav", "m.wav", "z.wav"])

    def test_cli_json_and_text(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "ui").mkdir()
            (root / "ui" / "click.wav").touch()
            command = [sys.executable, str(SCRIPT), str(root), "--relative-budget", "9"]
            result = subprocess.run(command + ["--json"], capture_output=True, text=True)
            self.assertEqual(result.returncode, 1, result.stderr)
            self.assertEqual(json.loads(result.stdout)["issues"],
                             [{"code": "relative-path-budget", "paths": ["ui/click.wav"],
                               "units": 12, "budget": 9}])
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(result.returncode, 1)
            self.assertIn("12 > 9 UTF-16 units", result.stdout)

    def test_cli_rejects_invalid_budget(self):
        with TemporaryDirectory() as tmp:
            for value in ("0", "-1", "no"):
                with self.subTest(value=value):
                    result = subprocess.run([sys.executable, str(SCRIPT), tmp,
                                             "--relative-budget", value],
                                            capture_output=True, text=True)
                    self.assertEqual(result.returncode, 2)
                    self.assertIn("--relative-budget", result.stderr)


if __name__ == "__main__":
    unittest.main()
