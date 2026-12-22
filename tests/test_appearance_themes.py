"""Portable appearance packages and optional application plans, using disposable files only."""

import base64
import json
import stat
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skills/macos/scripts"))
import appearance_themes as themes

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)
PALETTE = ["#202024", "#eeeeee", "#bbaa66"]


class ThemeTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.folder = self.root / "source"
        self.dest = self.root / "themes"
        self.archive = self.root / "theme.zip"
        self.apps = themes.app_paths(self.root)
        (self.folder / "images").mkdir(parents=True)
        for file in ("images/light.png", "images/dark.png", "preview.png"):
            (self.folder / file).write_bytes(PNG)
        self.data = {
            "version": 1,
            "name": "Nordic Night",
            "appearance": "auto",
            "accent": "blue",
            "highlight": "accent",
            "icons": "dark",
            "glass": "tinted",
            "screenSaverSeconds": 60,
            "wallpaperTint": False,
            "dock": {
                "size": 42,
                "position": "bottom",
                "autohide": True,
                "magnificationSize": 128,
                "showRecents": False,
            },
            "wallpaper": {"layout": "span", "light": "images/light.png", "dark": "images/dark.png"},
            "apps": ["kitty", "vscode"],
        }
        (self.folder / "theme.json").write_text(json.dumps(self.data))

    def test_roundtrip(self):
        (self.folder / "ignore-private.txt").write_text("private")
        exported = themes.export_theme(self.folder, self.archive)
        with zipfile.ZipFile(exported) as z:
            self.assertEqual(
                set(z.namelist()),
                {"theme.json", "images/light.png", "images/dark.png", "preview.png"},
            )
        result = themes.import_theme(exported, self.dest)
        self.assertEqual(result, self.dest / "Nordic Night")
        self.assertEqual(json.loads((result / "theme.json").read_text()), self.data)
        self.assertEqual((result / "preview.png").read_bytes(), PNG)
        for op, args in [
            (themes.export_theme, (self.folder, self.archive)),
            (themes.import_theme, (self.archive, self.dest)),
        ]:
            with self.assertRaises((ValueError, FileExistsError)):
                op(*args)

    def test_directory_import_and_duplicate_keys(self):
        self.assertTrue(themes.import_theme(self.folder, self.dest).is_dir())
        (self.folder / "theme.json").write_text('{"name":"bad","name":"good","version":1}')
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            themes.export_theme(self.folder, self.archive)

    def test_temporal_and_per_display(self):
        for wall in [
            {
                "layout": "per-display",
                "displays": {"main": "images/light.png", "2": "images/dark.png"},
            },
            {
                "frames": [
                    {"time": 0, "image": "images/light.png"},
                    {"time": 0.5, "image": "images/dark.png"},
                ]
            },
            {
                "frames": [
                    {"altitude": 0, "azimuth": 0, "image": "images/light.png"},
                    {"altitude": -50, "azimuth": 150, "image": "images/dark.png"},
                ]
            },
        ]:
            themes.validate(dict(self.data, wallpaper=wall), self.folder)

    def test_invalid_manifest(self):
        for change in [
            {"version": True},
            {"name": "../x"},
            {"name": "A\n"},
            {"appearance": "unknown"},
            {"postinstall": "hook"},
            {"apps": ["safari"]},
            {"apps": ["kitty", "kitty"]},
            {"screenSaverSeconds": -1},
            {"dock": {"position": "top"}},
            {"dock": {"size": 129}},
            {"dock": {"magnification": "true"}},
            {"wallpaper": {"layout": "per-display", "displays": {"0": "preview.png"}}},
            {"wallpaper": {"image": "preview.png", "frames": []}},
            {"wallpaper": {"light": "preview.png"}},
            {
                "wallpaper": {
                    "frames": [
                        {"time": 0, "image": "preview.png"},
                        {"time": 0, "image": "preview.png"},
                    ]
                }
            },
            {"palette": ["#112233", "#334455\ninclude other.conf"]},
        ]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                themes.validate({**self.data, **change}, self.folder)

    def test_bad_image_paths(self):
        (self.folder / "alias").symlink_to(self.folder / "images")
        (self.folder / "file.png").write_text("#!/bin/sh\n")
        for img in [
            "../preview.png",
            "/preview.png",
            "alias/light.png",
            "images/../preview.png",
            "file.png",
            "missing.png",
            "run.sh",
            "images\\light.png",
        ]:
            with self.subTest(img=img), self.assertRaises(ValueError):
                themes.validate(dict(self.data, wallpaper={"image": img}), self.folder)

    def test_bad_archive(self):
        link = zipfile.ZipInfo("link.png")
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        for item in ["../leak.png", "/file.png", link, "script.sh", "THEME.json"]:
            with zipfile.ZipFile(self.archive, "w") as archive:
                archive.writestr("theme.json", '{"version": 1, "name":"demo"}')
                archive.writestr(item, "contents")
            with self.subTest(item=item), self.assertRaises(ValueError):
                themes.import_theme(self.archive, self.dest)
            self.assertEqual(list(self.dest.iterdir()), [])
            self.assertFalse((self.root / "leak.png").exists())

    def test_plans_never_write_and_are_idempotent(self):
        self.assertEqual(themes.app_plan([], [], self.root), [])
        plans = themes.app_plan(["kitty", "vscode"], PALETTE, self.root)
        self.assertEqual(len(plans), 2)
        for plan in plans:
            file = Path(plan["path"])
            self.assertFalse(file.exists())
            self.assertIsNone(plan["before"])
            file.parent.mkdir(parents=True)
            file.write_text(plan["after"])
        self.assertEqual(themes.app_plan(["kitty", "vscode"], PALETTE, self.root), [])

    def test_preserve_jsonc(self):
        path = self.apps["vscode"]
        path.parent.mkdir(parents=True)
        text = """{"nested": {"editor.background": "other"}, // note
  "url":"https://example.com/a,}",
  "workbench.colorCustomizations": {
    "editor.background": "#333333", /* comment */
    "[Solarized]": {"editor.background":"#cccccc"},
  },
}""".replace("\n", "\r\n")
        path.write_bytes(text.encode())
        (plan,) = themes.app_plan(["vscode"], PALETTE, self.root)
        self.assertEqual(plan["before"], text)
        self.assertEqual(path.read_bytes(), text.encode())
        after = plan["after"]
        for unchanged in [
            "// note",
            "/* comment */",
            "#cccccc",
            "other",
            "https://example.com/a,}",
            "\r\n",
        ]:
            self.assertIn(unchanged, after)
        self.assertNotIn("#333333", after)

    def test_kitty_manual_edits_are_protected(self):
        path = self.apps["kitty"]
        path.parent.mkdir(parents=True)
        path.write_text("# BEGIN macos-appearance\nmy custom config\n# END macos-appearance\n")
        with self.assertRaises(ValueError):
            themes.app_plan(["kitty"], PALETTE, self.root)

    def test_symlinked_config(self):
        (self.root / ".config").symlink_to(self.folder)
        with self.assertRaises(ValueError):
            themes.app_plan(["kitty"], PALETTE, self.root)

    def test_contrast_fallback(self):
        self.assertEqual(
            themes.app_colors("kitty", ["#202020", "#333333"])["foreground"], "#FFFFFF"
        )


if __name__ == "__main__":
    unittest.main()
