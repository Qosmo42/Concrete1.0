#!/usr/bin/env python3
"""Capture the current Wayland selection, screen or clipboard and show the Orbit translation panel."""

from __future__ import annotations

import argparse
from dataclasses import replace
import re
import shutil
import sys

from orbit_translate.capture import (
    CaptureError,
    capture_clipboard,
    capture_primary,
    normalize_text,
    read_text_file,
)
from orbit_translate.config import ConfigError, default_config, load_config

SCREEN_MAX_CHARS = 1200
LANGUAGE_CODE = re.compile(r"^(?:auto|[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$")


def check_dependencies() -> int:
    """Check the runtime pieces without opening a GTK window."""

    missing = [command for command in ("wl-paste", "niri") if shutil.which(command) is None]
    if missing:
        print("缺少运行依赖: " + ", ".join(missing), file=sys.stderr)
        return 1

    try:
        import gi

        gi.require_version("Gdk", "3.0")
        gi.require_version("Gtk", "3.0")
        gi.require_version("GtkLayerShell", "0.1")
        from gi.repository import Gdk, Gtk, GtkLayerShell  # noqa: F401
    except ImportError:
        print("缺少 Python GTK 绑定: gi / PyGObject", file=sys.stderr)
        return 1
    except (ValueError, gi.RepositoryError):
        print("缺少 GTK3 / GtkLayerShell 运行时", file=sys.stderr)
        return 1

    print("依赖检查通过")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="orbit-translate.py",
        description="Capture and translate the current Wayland selection, screen or clipboard.",
    )
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument(
        "--settings",
        action="store_true",
        help="open the terminal channel settings before capture or GTK starts",
    )
    modes.add_argument(
        "--clipboard",
        action="store_true",
        help="translate the regular clipboard instead of the PRIMARY selection",
    )
    modes.add_argument(
        "--text-file",
        metavar="PATH",
        help="translate text read from PATH instead of a selection ('-' reads stdin)",
    )
    modes.add_argument(
        "--screen",
        action="store_true",
        help="screenshot the focused output, OCR it and translate the recognized text",
    )
    modes.add_argument(
        "--region",
        action="store_true",
        help="select a screen region with slurp, OCR it and translate the recognized text",
    )
    modes.add_argument(
        "--check-deps",
        action="store_true",
        help="check runtime dependencies without opening a window",
    )
    parser.add_argument(
        "--source",
        metavar="LANG",
        help="override the source language (use 'auto' for server-side detection)",
    )
    parser.add_argument(
        "--target",
        metavar="LANG",
        help="override the target language",
    )
    parser.add_argument(
        "--max-chars",
        metavar="N",
        type=int,
        help="override the configured text length limit",
    )
    parser.add_argument(
        "--config",
        metavar="PATH",
        help="settings configuration file (only valid with --settings)",
    )
    return parser


def _validate_args(parser: argparse.ArgumentParser, args: argparse.Namespace) -> None:
    if args.config and not args.settings:
        parser.error("--config is only valid with --settings")
    overrides = args.source is not None or args.target is not None or args.max_chars is not None
    if overrides and (args.settings or args.check_deps):
        parser.error("--source/--target/--max-chars are not valid with --settings or --check-deps")
    for option in ("source", "target"):
        value = getattr(args, option)
        if value is not None and not LANGUAGE_CODE.fullmatch(value):
            parser.error(f"--{option} 不是有效的语言代码: {value}")
    if args.max_chars is not None and not 1 <= args.max_chars <= 50000:
        parser.error("--max-chars 必须在 1 到 50000 之间")


def _apply_overrides(config, args: argparse.Namespace, screen_mode: bool):
    source = args.source
    if screen_mode and source is None:
        source = "auto"
    max_chars = config.max_chars
    if args.max_chars is not None:
        max_chars = args.max_chars
    elif screen_mode:
        max_chars = max(max_chars, SCREEN_MAX_CHARS)
    changes = {}
    if source is not None:
        changes["source"] = source
    if args.target is not None:
        changes["target"] = args.target
    if max_chars != config.max_chars:
        changes["max_chars"] = max_chars
    return replace(config, **changes) if changes else config


def _show_error(config, message: str) -> None:
    try:
        from orbit_translate.ui import show_message

        show_message(config, message)
        return
    except Exception:
        pass
    print(message, file=sys.stderr)


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    _validate_args(parser, args)

    if args.check_deps:
        return check_dependencies()

    if args.settings:
        if not sys.stdin.isatty() or not sys.stdout.isatty():
            print("--settings requires an interactive terminal (TTY).", file=sys.stderr)
            return 2
        from orbit_translate.tui import run_settings_tui

        return run_settings_tui(args.config)

    try:
        config = load_config()
    except ConfigError as exc:
        from orbit_translate.ui import show_message

        show_message(default_config(), f"配置错误\n{exc}")
        return 1

    screen_mode = args.screen or args.region
    config = _apply_overrides(config, args, screen_mode)

    title = "屏幕翻译" if screen_mode else "划词翻译"
    if screen_mode:
        from orbit_translate.screen import capture_screen, ocr_image

        try:
            png = capture_screen(region=args.region)
        except CaptureError as exc:
            _show_error(config, str(exc))
            return 1
        if png is None:
            return 0
        try:
            selected_text = normalize_text(
                ocr_image(png),
                config.max_chars,
                empty_message="没有识别到文字",
            )
        except CaptureError as exc:
            _show_error(config, str(exc))
            return 1
    elif args.text_file is not None:
        try:
            selected_text = read_text_file(args.text_file, config.max_chars)
        except CaptureError as exc:
            _show_error(config, str(exc))
            return 1
    else:
        # --clipboard is an explicit request, so capture_primary = false does not block it.
        if not args.clipboard and not config.capture_primary:
            from orbit_translate.ui import show_message

            show_message(config, "已关闭 Primary Selection 捕获")
            return 1

        capture = capture_clipboard if args.clipboard else capture_primary
        try:
            selected_text = capture(
                timeout_ms=config.capture_timeout_ms,
                max_chars=config.max_chars,
            )
        except CaptureError as exc:
            from orbit_translate.ui import show_message

            show_message(config, str(exc))
            return 1

    # Network requests do not need GTK: start them before importing it and
    # building the window, and buffer results until the window attaches.
    prestarted = None
    if any(provider.enabled for provider in config.providers):
        from orbit_translate.engine import ProviderEngine, ResultRelay

        relay = ResultRelay()
        engine = ProviderEngine(
            tuple(provider for provider in config.providers if provider.enabled),
            selected_text,
            config.source,
            config.target,
            config.request_timeout_ms,
            config.max_parallel,
            relay,
        ).start()
        prestarted = (engine, relay)

    from orbit_translate.ui import TranslationWindow

    window = TranslationWindow(config, selected_text, prestarted=prestarted, title=title)
    window.start()

    from gi.repository import Gtk

    Gtk.main()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
