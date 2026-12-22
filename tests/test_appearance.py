"""Exercise the CLI against private files and a simulated desktop."""

import plistlib
import tempfile
import unittest
from contextlib import redirect_stdout
from copy import deepcopy
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from io import StringIO
from pathlib import Path
from unittest.mock import patch

script = Path(__file__).resolve().parents[1] / "skills/macos/scripts/macos-appearance"
loader = SourceFileLoader("appearance", str(script))
cli = module_from_spec(spec_from_loader(loader.name, loader))
loader.exec_module(cli)


class Desktop(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        home = Path(tmp.name).resolve()
        cli.ROOT, cli.HOME = home / "state", home

        def isolate(target, key, **options):
            mock = patch.object(target, key, **options)
            self.addCleanup(mock.stop)
            return mock.start()

        self.signals = isolate(cli.runtime.os, "kill")
        self.processes = isolate(cli.runtime, "processes", return_value={42})
        isolate(cli.runtime.time, "sleep")
        self.image = cli.BUILTINS / "nordic-night/night.png"
        self.state = dict(
            writable=["wallpaper", "accent", "mode", "dockSize"],
            settings=dict(mode="auto", accent="multicolor", icons="default", dockSize=50),
            raw=dict(mode=["Dark", True], accent=None, dockSize=50),
            screens=[
                dict(
                    main=i == 1,
                    id=i,
                    identity=str(i),
                    x=100 * i,
                    y=0,
                    width=100,
                    height=100,
                    wallpaper=str(self.image),
                    options={"scaling": 1},
                )
                for i in (1, 2)
            ],
        )
        self.original = deepcopy(self.state)
        self.intros = []
        self.calls = []
        self.inject_failure = False
        mock = patch.object(cli, "swift", self.native)
        mock.start()
        self.addCleanup(mock.stop)
        self.theme = cli.ROOT / "themes/sample/theme.json"
        cli.save(
            self.theme,
            dict(
                name="sample",
                version=1,
                accent="blue",
                palette=["#112233", "#FFFFFF"],
                apps=["kitty", "vscode"],
            ),
        )

    def native(self, helper, command=None, payload=None):
        if helper == "intro":
            self.intros.append(payload)
            return {"ok": True}
        if helper == "render":
            if payload["action"] == "plan":
                return {"sources": []}
            self.assertEqual(payload["action"], "preview")
            Path(payload["output"]).touch()
            return {}
        self.assertEqual(helper, "native")
        if command == "apply":
            self.calls.append(payload)
            for k, v in payload["settings"].items():
                self.state["settings"][k] = v
                self.state["raw"][k] = payload["raw"].get(k, v)
                if self.inject_failure:
                    self.inject_failure = False
                    raise PermissionError("denied")
            for s in payload["screens"]:
                self.state["screens"][s["id"] - 1].update(s)
        return deepcopy(self.state)

    def cli(self, *argv):
        out = StringIO()
        with redirect_stdout(out):
            cli.dispatch(cli.parser().parse_args(argv))
        return out.getvalue()

    def test_partial_failure_restores_missing_key(self):
        self.inject_failure = True
        with self.assertRaisesRegex(ValueError, "ROLLED_BACK"):
            self.cli("theme", "apply", "sample")
        self.assertEqual(self.state, self.original)
        self.assertFalse((cli.ROOT / "undo.json").exists())

    def test_direct_and_undo(self):
        self.cli("accent", "blue", "--dry-run")
        self.assertEqual(self.calls, [])
        self.cli("accent", "blue")
        self.assertIn("UNCHANGED", self.cli("accent", "blue"))
        self.state["raw"]["accent"] = "red"
        with self.assertRaisesRegex(ValueError, "changed"):
            self.cli("undo")
        self.state["raw"]["accent"] = "blue"
        self.cli("undo")
        self.assertEqual(self.state, self.original)

    def test_layout_and_assets(self):
        self.cli("theme", "preview", "sample")
        self.state["screens"][1]["y"] = 20
        with self.assertRaisesRegex(ValueError, "Layout"):
            self.cli("theme", "apply", "sample")
        self.cli("theme", "preview", "sample")
        cli.save(self.theme, dict(cli.read(self.theme), accent="red"))
        with self.assertRaisesRegex(ValueError, "assets"):
            self.cli("theme", "apply", "sample")
        self.assertFalse(self.calls)

    def test_profile(self):
        self.cli("profile", "save", "morning")
        self.cli("dock", "--size", "60")
        self.cli("profile", "restore", "morning")
        self.assertEqual(self.state, self.original)
        self.cli("undo")
        self.assertEqual(self.state["settings"]["dockSize"], 60)

    def test_apps(self):
        path = cli.packages.app_paths(cli.HOME)["kitty"]
        self.cli("theme", "apply", "sample")
        self.assertFalse(path.exists())
        self.cli("undo")
        self.cli("theme", "apply", "sample", "--apps", "kitty", "vscode")
        content = path.read_bytes()
        path.write_text("changed")
        with self.assertRaisesRegex(ValueError, "App file changed"):
            self.cli("undo")
        self.assertEqual(self.state["settings"]["accent"], "blue")
        path.write_bytes(content)
        self.cli("undo")
        self.assertFalse(path.exists())
        self.assertEqual(self.state, self.original)

    def test_app_preview_drift_and_privacy(self):
        path = cli.packages.app_paths(cli.HOME)["vscode"]
        cli.save(
            path,
            {
                "other": "sensitive-test-value",
                "workbench.colorCustomizations": {"editor.background": "#112244"},
            },
        )
        preview = self.cli("theme", "preview", "sample", "--apps", "vscode")
        self.assertIn("#112244 → #112233", preview)
        self.assertNotIn("sensitive-test-value", preview)
        cli.save(path, {"other": "edited"})
        with self.assertRaisesRegex(ValueError, "Preview again"):
            self.cli("theme", "apply", "sample", "--apps", "vscode")
        self.assertFalse(self.calls)

    def test_config_rollback(self):
        paths = cli.packages.app_paths(cli.HOME)
        real = cli.atomic

        def fail(path, content):
            if path == paths["vscode"]:
                raise PermissionError("denied")
            real(path, content)

        with patch.object(cli, "atomic", fail), self.assertRaisesRegex(ValueError, "ROLLED_BACK"):
            self.cli("theme", "apply", "sample", "--apps", "kitty", "vscode")
        self.assertEqual(self.state, self.original)
        self.assertFalse(paths["kitty"].exists())

    def test_manual(self):
        cli.save(self.theme, dict(cli.read(self.theme), icons="clear"))
        with self.assertRaisesRegex(ValueError, "partial"):
            self.cli("theme", "apply", "sample")
        self.assertFalse(self.calls)
        self.assertIn("MANUAL", self.cli("theme", "apply", "sample", "--allow-partial"))
        self.assertEqual(self.calls[0]["settings"], {"accent": "blue"})

    def test_backup_undo_missing_original_and_reload(self):
        old = cli.HOME / "original.png"
        old.write_bytes(self.image.read_bytes())
        self.state["screens"][0]["wallpaper"] = str(old)
        kitty = cli.packages.app_paths(cli.HOME)["kitty"]
        cli.atomic(kitty, "font_size 14\r\n")
        cli.save(
            self.theme,
            dict(cli.read(self.theme), wallpaper={"image": "new.png"}, dock={"size": 42}),
        )
        (self.theme.parent / "new.png").write_bytes(self.image.with_name("day.png").read_bytes())
        self.cli("theme", "preview", "sample", "--apps", "kitty")
        self.cli("theme", "apply", "sample", "--apps", "kitty", "--dry-run")
        self.assertFalse((cli.ROOT / "backups").exists())
        self.signals.assert_not_called()
        result = self.cli("theme", "apply", "sample", "--apps", "kitty")
        self.assertEqual(result.count("VERIFIED Display"), 2)
        self.assertEqual(
            [x.args[1] for x in self.signals.call_args_list],
            [cli.runtime.signal.SIGTERM, cli.runtime.signal.SIGUSR1],
        )
        backup = Path(cli.read(cli.ROOT / "undo.json")["backup"])
        self.assertEqual((backup / "kitty.conf").read_bytes(), b"font_size 14\r\n")
        self.assertEqual(backup.stat().st_mode & 0o777, 0o700)
        self.assertEqual(len(list(backup.glob("*.png"))), 1)
        old.unlink()
        self.cli("undo", "--no-refresh")
        self.assertEqual(self.signals.call_count, 2)
        self.assertEqual(kitty.read_bytes(), b"font_size 14\r\n")
        self.assertEqual(
            Path(self.state["screens"][0]["wallpaper"]).read_bytes(), self.image.read_bytes()
        )

    def test_failed_backup_stops_before_writing(self):
        with patch.object(cli.runtime.shutil, "copyfile", side_effect=PermissionError()):
            with self.assertRaises(PermissionError):
                self.cli("wallpaper", "set", str(self.image), "--all")
        self.assertFalse(self.calls)
        self.signals.assert_not_called()

    def test_changed_bytes_roll_back_all_screens(self):
        def corrupt(helper, command=None, payload=None):
            result = self.native(helper, command, payload)
            if command == "apply" and len(self.calls) == 1:
                path = Path(payload["screens"][0]["wallpaper"])
                self.assertEqual(path.parent, cli.ROOT / "images")
                path.write_bytes(b"corrupt")
            return result

        with (
            patch.object(cli, "swift", corrupt),
            self.assertRaisesRegex(ValueError, "ROLLED_BACK.*bytes"),
        ):
            self.cli("wallpaper", "set", str(self.image), "--all")
        self.assertEqual(self.original, self.state)
        self.signals.assert_not_called()

    def test_live_refresh_scope(self):
        self.cli("accent", "blue")
        self.cli("dock", "--size", "60", "--no-refresh")
        self.signals.assert_not_called()
        self.processes.return_value = {42, 43}
        self.assertIn("PENDING", self.cli("dock", "--size", "62"))
        self.signals.assert_not_called()
        self.processes.return_value = {42}
        self.signals.side_effect = PermissionError("denied")
        self.assertIn("PENDING", self.cli("undo"))
        self.assertEqual(self.state["settings"]["dockSize"], 60)

    def test_wrong_panorama_stops_before_writes(self):
        cli.save(
            self.theme, dict(cli.read(self.theme), wallpaper={"image": "new.png", "layout": "span"})
        )
        (self.theme.parent / "new.png").write_bytes(self.image.read_bytes())
        report = {"sources": [{"matches": False, "message": "3:1 vs 16:3"}]}
        with patch.object(cli, "render", return_value=report):
            for args in [
                ("theme", "create", "wrong", "--image", str(self.image), "--layout", "span"),
                ("theme", "preview", "sample"),
                ("theme", "apply", "sample", "--dry-run"),
                ("wallpaper", "span", str(self.image), "--dry-run"),
            ]:
                with self.subTest(args=args), self.assertRaisesRegex(ValueError, "Wrong panorama"):
                    self.cli(*args)
            output = self.cli("theme", "apply", "sample", "--dry-run", "--fit", "contain")
            self.assertIn("EXPLICIT FIT contain", output)
        self.assertFalse((cli.ROOT / "themes/wrong").exists())
        self.assertFalse(self.calls)
        self.assertFalse(self.intros)

    def test_preview_reference_integrity(self):
        cli.save(
            self.theme, dict(cli.read(self.theme), wallpaper={"image": "new.png", "layout": "span"})
        )
        (self.theme.parent / "new.png").write_bytes(self.image.read_bytes())

        def render(action, **kwargs):
            if action == "plan":
                return {"sources": []}
            if action == "preview":
                Path(kwargs["output"]).touch()
                return {}
            refs = {}
            for s in kwargs["screens"]:
                path = Path(kwargs["output"]) / f"{s['id']}.png"
                path.write_bytes(self.image.read_bytes() + bytes([s["id"]]))
                refs[str(s["id"])] = str(path)
            return {"files": refs}

        with patch.object(cli, "render", render):
            self.cli("theme", "preview", "sample")
            ref = cli.read(cli.ROOT / "previews/sample.json")["renders"]["2"]
            Path(ref["path"]).write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "preview changed"):
                self.cli("theme", "apply", "sample")
            self.assertFalse(self.calls)
            self.cli("theme", "preview", "sample")
        self.assertEqual(self.cli("theme", "apply", "sample").count("VERIFIED Display"), 2)
        self.cli("undo")
        self.assertEqual(self.state, self.original)

    def test_apple_terminal_profile(self):
        def components(profile, key):
            archive = plistlib.loads(profile[key])
            return list(map(float, archive["$objects"][1]["NSComponents"].split()))

        args = ("sample", "--apps", "apple-terminal")
        path = cli.packages.app_paths(cli.HOME)["terminal"]
        # A shared RGB value must not make the cursor translucent.
        cli.save(self.theme, dict(cli.read(self.theme), terminalColors={"cursor": "#112233"}))
        preview = self.cli("terminals", "preview", *args)
        self.assertIn("82% opacity (18% transparency)", preview)
        self.assertIn("Fallback ANSI 0–15", preview)
        self.assertIn("macOS controls title bar and tab bar colors", preview)
        self.assertFalse(path.exists())
        self.cli("terminals", "apply", *args)
        original = path.read_bytes()
        profile = plistlib.loads(original)
        self.assertEqual(sum(k.startswith("ANSI") for k in profile), 16)
        self.assertAlmostEqual(components(profile, "BackgroundColor")[-1], 0.82)
        for key in profile:
            if key.endswith("Color") and key != "BackgroundColor":
                self.assertEqual(components(profile, key)[-1], 1)
        self.assertIn("PASS", self.cli("terminals", "verify", *args))
        cli.save(
            self.theme,
            dict(cli.read(self.theme), appleTerminalOpacity=80, ansi=["#FF0000"] * 16),
        )
        self.cli("theme", "apply", *args, "--no-refresh")
        profile = plistlib.loads(path.read_bytes())
        self.assertAlmostEqual(components(profile, "BackgroundColor")[-1], 0.8)
        self.assertEqual(components(profile, "ANSIBrightWhiteColor"), [1, 0, 0, 1])
        self.cli("undo", "--no-refresh")
        self.assertEqual(path.read_bytes(), original)
        with patch.object(cli.terminals.subprocess, "run", side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                self.cli("terminals", "apply", *args)
        self.assertEqual(path.read_bytes(), original)

    def test_all_terminals_roundtrip(self):
        apps = list(cli.terminals.BUNDLES)
        found = {app: {"installed": True, "running": False} for app in apps}
        dark = ["#%06x" % (i * 12347) for i in range(16)]
        cli.save(
            self.theme, dict(cli.read(self.theme), ansi=dark, terminalColors={"cursor": "#879ABC"})
        )
        with patch.object(cli.terminals, "inventory", return_value=found):
            args = ("sample", "--apps", "all-terminals")
            self.cli("terminals", "preview", *args)
            self.cli("terminals", "apply", *args, "--dry-run")
            paths = cli.packages.app_paths(cli.HOME)
            self.assertFalse(any(path.exists() for path in paths.values()))
            self.cli("terminals", "apply", *args, "--no-refresh")
            self.assertFalse(self.calls)
            self.assertFalse(self.signals.called)
            self.assertEqual(self.state, self.original)
            self.assertIn("PASS", self.cli("terminals", "verify", *args))
            self.assertEqual(len(cli.read(cli.ROOT / "undo.json")["apps"]), 6)
            self.assertFalse(paths["vscode"].exists())
            self.assertIn("color15 " + dark[15], paths["kitty"].read_text())
            self.assertIn("cursor #879ABC", paths["kitty"].read_text())
            self.assertIn("palette = 15=" + dark[15], paths["cmux"].read_text())
            self.assertIn("Ansi 15 Color", cli.read(paths["iterm2"])["Profiles"][0])
            self.assertIn("ANSIBrightWhiteColor", paths["terminal"].read_text())
            self.assertIn("bright:", paths["warp"].read_text())
            self.assertIn("macos_appearance_colors.brights", paths["wezterm"].read_text())
            self.cli("undo", "--no-refresh")
            self.assertFalse(any(path.exists() for path in paths.values()))

    def test_shared_detection_and_drift(self):
        info = {"cmux": {"installed": True}, "ghostty": {"installed": True}}
        with patch.object(cli.terminals, "inventory", return_value=info):
            with self.assertRaisesRegex(ValueError, "share"):
                self.cli("terminals", "preview", "sample", "--apps", "ghostty")
            self.cli("terminals", "preview", "sample", "--apps", "all-terminals")
            info["warp"] = {"installed": True}
            with self.assertRaisesRegex(ValueError, "Preview again"):
                self.cli("terminals", "apply", "sample", "--apps", "all-terminals")

    def test_terminal_rollback_and_generated_ownership(self):
        paths = cli.packages.app_paths(cli.HOME)
        cli.atomic(paths["warp"], "personal: true")
        with self.assertRaisesRegex(ValueError, "unrecognized"):
            self.cli("terminals", "apply", "sample", "--apps", "warp")
        paths["warp"].unlink()
        real = cli.atomic

        def fail(path, data):
            if path == paths["iterm2"]:
                raise PermissionError("test")
            real(path, data)

        with patch.object(cli, "atomic", fail), self.assertRaisesRegex(ValueError, "ROLLED_BACK"):
            self.cli("terminals", "apply", "sample", "--apps", "warp", "iterm2")
        self.assertFalse(paths["warp"].exists())
        self.cli("terminals", "apply", "sample", "--apps", "warp")
        old = paths["warp"].read_bytes()
        cli.save(self.theme, dict(cli.read(self.theme), palette=["#AABBCC", "#000000"]))
        self.cli("terminals", "apply", "sample", "--apps", "warp")
        self.assertNotEqual(old, paths["warp"].read_bytes())
        self.cli("undo")
        self.assertEqual(old, paths["warp"].read_bytes())

    def test_kitty_indexed_colors(self):
        path = cli.packages.app_paths(cli.HOME)["kitty"]
        cli.atomic(path, "font_size 12\n")
        args = ("sample", "--apps", "kitty", "--no-refresh")
        self.cli("terminals", "apply", *args)
        self.assertNotIn("color0 ", path.read_text())
        cli.save(
            self.theme,
            dict(cli.read(self.theme), ansi=["#445566"] * 16, kittyExtended=["#888888"] * 240),
        )
        self.cli("terminals", "apply", *args)
        self.assertIn("color255 #888888", path.read_text())
        self.assertTrue(path.read_text().startswith("font_size 12\n"))
        self.cli("undo", "--no-refresh")
        self.assertNotIn("color0 ", path.read_text())
        for fields in (
            {"ansi": ["#AABBCC"] * 15},
            {"terminalColors": {"cursor": "bad\ninclude file"}},
            {"kittyExtended": []},
            *({"appleTerminalOpacity": v} for v in (True, -1, 101, 0.2, "80")),
            {"apps": ["all-terminals"]},
        ):
            with self.assertRaises(ValueError):
                cli.packages.validate(dict(version=1, name="bad", **fields), cli.HOME)

    def test_ghostty_and_wezterm_preserve_files(self):
        ghost = cli.terminals.paths(cli.HOME)["ghostty"][-2]
        lua = cli.terminals.paths(cli.HOME)["wezterm"][0]
        cli.atomic(ghost, "font-size = 13\r\n")
        cli.atomic(lua, "local config = {}\nconfig.font_size = 12\nreturn config\n")
        args = ("sample", "--apps", "ghostty", "wezterm")
        with patch.object(cli.terminals, "inventory", return_value={}):
            self.cli("terminals", "apply", *args)
            self.assertIn(b"font-size = 13\r\n", ghost.read_bytes())
            self.assertIn("config.font_size = 12", lua.read_text())
            self.assertIn("PASS", self.cli("terminals", "verify", *args))
            previous = ghost.read_bytes()
            ghost.write_bytes(previous.replace(b"#112233", b"#123456"))
            with self.assertRaisesRegex(ValueError, "edited"):
                self.cli("terminals", "apply", *args)
            ghost.write_bytes(previous)
            self.cli("undo")
        original = "return { font_size = 14 }\n"
        cli.atomic(lua, original)
        self.cli("terminals", "apply", "sample", "--apps", "wezterm")
        self.assertEqual(lua.read_text(), original)
        self.assertTrue(cli.terminals.paths(cli.HOME)["wezterm"][-1].exists())

    def test_transition_choice(self):
        for label, style in [
            ("winter-lake", "snow"),
            ("NeonRain", "rain"),
            ("spring_dawn", "sunrise"),
            ("train", "reveal"),
        ]:
            self.assertEqual(cli.packages.transition("auto", label), style)
        self.assertEqual(cli.packages.transition("sunrise", "snow"), "sunrise")
        self.assertEqual(cli.packages.transition(None, "abstract", "snowy"), "snow")
        with self.assertRaises(ValueError):
            cli.packages.transition("script", "winter")

    def test_automatic_transition(self):
        (self.theme.parent / "winter.png").write_bytes(self.image.read_bytes())
        cli.save(self.theme, dict(cli.read(self.theme), wallpaper={"image": "winter.png"}))
        self.assertIn("introduction: snow", self.cli("theme", "preview", "sample"))
        self.assertIn("introduction: snow", self.cli("theme", "apply", "sample", "--dry-run"))
        self.assertFalse(self.intros)
        with self.assertRaisesRegex(ValueError, "Preview"):
            self.cli("theme", "apply", "sample", "--intro", "rain")
        self.cli("theme", "apply", "sample")
        self.assertEqual([x["style"] for x in self.intros], ["snow"])
        self.cli("undo")
        self.assertEqual(len(self.intros), 1)

    def test_palette_transition_once(self):
        self.cli("theme", "apply", "sample")
        self.cli("theme", "apply", "sample")
        self.assertEqual([x["style"] for x in self.intros], ["reveal"])

    def test_intro_scope(self):
        self.cli("wallpaper", "intro", "--style", "rain", "--dry-run")
        self.assertEqual(self.intros, [])
        self.cli("wallpaper", "intro", "--style", "rain")
        self.assertEqual(self.intros[0]["style"], "rain")
        self.assertFalse(self.calls)
        (self.theme.parent / "img.png").write_bytes(self.image.read_bytes())
        cli.save(self.theme, dict(cli.read(self.theme), wallpaper={"image": "img.png"}))
        self.cli("theme", "apply", "sample", "--intro", "none")
        self.assertEqual(len(self.intros), 1)
        self.cli("undo")
        self.cli("theme", "apply", "sample")
        self.assertEqual(self.intros[-1]["style"], "reveal")
        self.cli("theme", "apply", "sample")
        self.assertEqual(len(self.intros), 2)

    def test_single_display(self):
        self.cli("wallpaper", "set", str(self.image), "--display", "main")
        self.assertEqual([s["id"] for s in self.intros[0]["screens"]], [1])
        self.assertEqual(self.state["screens"][1], self.original["screens"][1])
        self.cli("undo")
        self.assertEqual(self.state, self.original)
        self.state["screens"][0]["wallpaper"] = None
        with self.assertRaisesRegex(ValueError, "unavailable"):
            self.cli("wallpaper", "set", str(self.image), "--all")
        self.assertEqual(len(self.calls), 2)


if __name__ == "__main__":
    unittest.main()
