"""Tests for Orbit Translate OCR screen/region input and text-file mode."""

import contextlib
import importlib.util
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

_REPO = Path(__file__).resolve().parent.parent
_TOOLS = _REPO / "configs" / "noctalia" / "tools"
if str(_TOOLS) not in sys.path:
    sys.path.insert(0, str(_TOOLS))

from orbit_translate.capture import CaptureError, normalize_text, read_text_file
from orbit_translate.config import AppConfig, ProviderConfig
from orbit_translate import screen


def _load_entry():
    spec = importlib.util.spec_from_file_location(
        "orbit_translate_entry_under_test", _TOOLS / "orbit-translate.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class TestCaptureScreen(unittest.TestCase):
    def test_focused_output_is_used_for_fullscreen(self):
        calls = []

        def runner(args, **kwargs):
            calls.append(args)
            if args[:3] == ["niri", "msg", "-j"]:
                return SimpleNamespace(
                    returncode=0,
                    stdout=json.dumps({"name": "eDP-1"}).encode(),
                    stderr=b"",
                )
            return SimpleNamespace(returncode=0, stdout=b"PNGDATA", stderr=b"")

        png = screen.capture_screen(region=False, runner=runner)
        self.assertEqual(png, b"PNGDATA")
        self.assertEqual(calls[0], ["niri", "msg", "-j", "focused-output"])
        self.assertEqual(calls[1], ["grim", "-o", "eDP-1", "-"])

    def test_falls_back_to_all_outputs_without_niri(self):
        calls = []

        def runner(args, **kwargs):
            calls.append(args)
            if args[0] == "niri":
                raise FileNotFoundError("niri")
            return SimpleNamespace(returncode=0, stdout=b"PNG", stderr=b"")

        self.assertEqual(screen.capture_screen(region=False, runner=runner), b"PNG")
        self.assertEqual(calls[-1], ["grim", "-"])

    def test_region_uses_slurp_geometry(self):
        calls = []

        def runner(args, **kwargs):
            calls.append(args)
            if args[0] == "slurp":
                return SimpleNamespace(returncode=0, stdout=b"10,20 300x400\n", stderr=b"")
            return SimpleNamespace(returncode=0, stdout=b"PNG", stderr=b"")

        self.assertEqual(screen.capture_screen(region=True, runner=runner), b"PNG")
        self.assertEqual(calls[1], ["grim", "-g", "10,20 300x400", "-"])

    def test_region_cancel_returns_none(self):
        def runner(args, **kwargs):
            if args[0] == "slurp":
                return SimpleNamespace(returncode=1, stdout=b"", stderr=b"Aborted.")
            raise AssertionError("grim must not run after cancel")

        self.assertIsNone(screen.capture_screen(region=True, runner=runner))

    def test_missing_screenshot_tool(self):
        def runner(args, **kwargs):
            if args[0] == "niri":
                raise FileNotFoundError("niri")
            raise FileNotFoundError("grim")

        with self.assertRaises(CaptureError) as ctx:
            screen.capture_screen(region=False, runner=runner)
        self.assertIn("grim", str(ctx.exception))


class TestOcrImage(unittest.TestCase):
    def test_success_passes_png_on_stdin_and_returns_text(self):
        seen = {}

        def runner(args, **kwargs):
            seen["args"] = args
            seen["input"] = kwargs["input"]
            return SimpleNamespace(returncode=0, stdout="  Hello world\n".encode(), stderr=b"")

        text = screen.ocr_image(b"PNG", runner=runner)
        self.assertEqual(text, "Hello world")
        self.assertEqual(seen["args"], ["ocr", "--lang", "chi_sim+eng", "-"])
        self.assertEqual(seen["input"], b"PNG")

    def test_no_text_exit_code_three(self):
        def runner(args, **kwargs):
            return SimpleNamespace(returncode=3, stdout=b"", stderr=b"")

        with self.assertRaises(CaptureError) as ctx:
            screen.ocr_image(b"PNG", runner=runner)
        self.assertIn("没有识别到", str(ctx.exception))

    def test_error_exit_code_two_keeps_detail(self):
        def runner(args, **kwargs):
            return SimpleNamespace(returncode=2, stdout=b"", stderr=b"bad lang\n")

        with self.assertRaises(CaptureError) as ctx:
            screen.ocr_image(b"PNG", runner=runner)
        self.assertIn("bad lang", str(ctx.exception))

    def test_missing_ocr_binary(self):
        def runner(args, **kwargs):
            raise FileNotFoundError("ocr")

        with self.assertRaises(CaptureError) as ctx:
            screen.ocr_image(b"PNG", runner=runner)
        self.assertIn("ocr", str(ctx.exception))

    def test_ocr_timeout(self):
        def runner(args, **kwargs):
            raise subprocess.TimeoutExpired(args, screen.OCR_TIMEOUT_S)

        with self.assertRaises(CaptureError) as ctx:
            screen.ocr_image(b"PNG", runner=runner)
        self.assertIn("超时", str(ctx.exception))


class TestTextFile(unittest.TestCase):
    def test_reads_file_and_truncates(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "ocr.txt"
            path.write_text("  abcdef  \n", encoding="utf-8")
            self.assertEqual(read_text_file(str(path), 10), "abcdef")
            self.assertEqual(read_text_file(str(path), 5), "ab...")

    def test_reads_stdin(self):
        with mock.patch.object(sys, "stdin", io.StringIO("from stdin")):
            self.assertEqual(read_text_file("-", 50), "from stdin")

    def test_missing_file_and_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            missing = Path(tmp) / "missing.txt"
            with self.assertRaises(CaptureError):
                read_text_file(str(missing), 50)
            empty = Path(tmp) / "empty.txt"
            empty.write_text("  \n", encoding="utf-8")
            with self.assertRaises(CaptureError) as ctx:
                read_text_file(str(empty), 50)
            self.assertIn("没有读取到文本", str(ctx.exception))

    def test_normalize_text_default_message_unchanged(self):
        with self.assertRaises(CaptureError) as ctx:
            normalize_text("  ", 10)
        self.assertIn("选中文本", str(ctx.exception))


class TestCliOverrides(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.entry = _load_entry()

    def parse(self, *argv):
        parser = self.entry.build_parser()
        args = parser.parse_args(list(argv))
        self.entry._validate_args(parser, args)
        return args

    def test_screen_mode_defaults_to_auto_and_raises_limit(self):
        config = AppConfig(source="en", target="zh-CN", max_chars=400)
        args = self.parse("--screen")
        result = self.entry._apply_overrides(config, args, True)
        self.assertEqual(result.source, "auto")
        self.assertEqual(result.target, "zh-CN")
        self.assertEqual(result.max_chars, 1200)

    def test_explicit_overrides_win(self):
        config = AppConfig(source="en", target="zh-CN", max_chars=400)
        args = self.parse("--region", "--source", "ja", "--target", "zh-CN", "--max-chars", "50")
        result = self.entry._apply_overrides(config, args, True)
        self.assertEqual(result.source, "ja")
        self.assertEqual(result.max_chars, 50)

    def test_text_file_is_a_mode(self):
        args = self.parse("--text-file", "file.txt")
        self.assertEqual(args.text_file, "file.txt")
        config = AppConfig(source="en", target="zh-CN", max_chars=400)
        result = self.entry._apply_overrides(config, args, False)
        self.assertEqual(result.source, "en")
        self.assertEqual(result.max_chars, 400)

    def test_modes_are_mutually_exclusive(self):
        parser = self.entry.build_parser()
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            parser.parse_args(["--screen", "--region"])

    def test_invalid_language_and_range(self):
        parser = self.entry.build_parser()
        for argv in (
            ["--screen", "--source", "bad code"],
            ["--screen", "--max-chars", "0"],
        ):
            args = parser.parse_args(argv)
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                self.entry._validate_args(parser, args)

    def test_overrides_rejected_with_settings(self):
        parser = self.entry.build_parser()
        args = parser.parse_args(["--settings", "--source", "ja"])
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            self.entry._validate_args(parser, args)

    def test_provider_config_unchanged(self):
        provider = ProviderConfig("deepl-free", "DeepL 免费", "deepl", True)
        config = AppConfig(source="en", target="zh-CN", max_chars=400, providers=(provider,))
        args = self.parse("--screen")
        result = self.entry._apply_overrides(config, args, True)
        self.assertEqual(result.providers, (provider,))


if __name__ == "__main__":
    unittest.main()
