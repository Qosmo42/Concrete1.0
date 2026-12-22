"""Command line interface for karaoke-captions."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile

from . import __version__
from .ass import Style, build_ass
from .srt import format_srt, parse_srt

Ffmpeg = os.environ.get("FFMPEG", "ffmpeg")


def _find_ffmpeg() -> str:
    if shutil.which(Ffmpeg):
        return Ffmpeg
    raise SystemExit(
        "ffmpeg not found. Install it (https://ffmpeg.org) or set FFMPEG to its path.\n"
        "On Debian/Ubuntu: sudo apt install ffmpeg  |  macOS: brew install ffmpeg  |  "
        "Windows: winget install Gyan.FFmpeg"
    )


def _style_from_args(a: argparse.Namespace) -> Style:
    return Style(
        font=a.font,
        size=a.size,
        color=a.color,
        highlight=a.highlight,
        outline_color=a.outline_color,
        outline=a.outline,
        position=a.position,
        margin_v=a.margin_v,
        uppercase=a.uppercase,
        max_words=a.words_per_line,
        max_chars=a.max_chars,
    )


def cmd_burn(a: argparse.Namespace) -> int:
    ffmpeg = _find_ffmpeg()
    style = _style_from_args(a)

    if a.transcribe:
        from .transcribe import transcribe_words

        cues = transcribe_words(a.video, model_size=a.model, language=a.lang)
    elif a.srt:
        with open(a.srt, "r", encoding="utf-8-sig") as f:
            cues = parse_srt(f.read())
        if not cues:
            raise SystemExit(f"no cues found in {a.srt}")
    else:
        raise SystemExit("give an SRT file (-s) or use --transcribe")

    a.video = os.path.abspath(a.video)
    if a.srt:
        a.srt = os.path.abspath(a.srt)
    if a.fontsdir:
        a.fontsdir = os.path.abspath(a.fontsdir)
    if a.export_srt:
        a.export_srt = os.path.abspath(a.export_srt)
    out = a.output or os.path.splitext(a.video)[0] + "-captioned.mp4"
    out = os.path.abspath(out)
    with tempfile.TemporaryDirectory() as tmp:
        ass_path = os.path.join(tmp, "caps.ass")
        with open(ass_path, "w", encoding="utf-8") as f:
            f.write(build_ass(cues, style, a.mode))
        fontsdir = a.fontsdir
        if fontsdir is None:
            from .fonts import font_path

            cached = font_path(a.font)
            fontsdir = os.path.dirname(cached) if cached else None
        vf = f"ass=filename=caps.ass"
        if fontsdir:
            d = fontsdir.replace("\\", "/").replace(":", "\\:")
            vf += f":fontsdir='{d}'"
        cmd = [ffmpeg, "-y", "-i", a.video, "-vf", vf, "-c:a", "copy", out]
        proc = subprocess.run(cmd, cwd=tmp, capture_output=True, text=True)
        if proc.returncode != 0:
            sys.stderr.write(proc.stderr[-3000:])
            raise SystemExit(f"ffmpeg failed with exit code {proc.returncode}")
    if a.export_srt:
        with open(a.export_srt, "w", encoding="utf-8") as f:
            f.write(format_srt(cues))
    print(f"wrote {out}")
    return 0


def cmd_srt(a: argparse.Namespace) -> int:
    """Convert transcription output or an SRT into clean, wrapped SRT."""
    if a.transcribe:
        from .transcribe import transcribe_words

        cues = transcribe_words(a.input, model_size=a.model, language=a.lang)
    else:
        with open(a.input, "r", encoding="utf-8-sig") as f:
            cues = parse_srt(f.read())
    print(format_srt(cues), end="")
    return 0


def cmd_fonts(a: argparse.Namespace) -> int:
    from .fonts import known_fonts, install_font

    if a.install:
        for name in a.install:
            path = install_font(name)
            print(f"installed {name} -> {path}")
    else:
        for name in known_fonts():
            print(name)
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="karaoke-cap",
        description="Burn word-by-word karaoke captions onto a video with ffmpeg.",
    )
    sub = p.add_subparsers(dest="cmd", required=True)

    burn = sub.add_parser("burn", help="burn captions into a video")
    burn.add_argument("video")
    burn.add_argument("-s", "--srt", help="subtitle file (.srt)")
    burn.add_argument("-o", "--output", help="output video path")
    burn.add_argument("-m", "--mode", default="karaoke",
                      choices=["karaoke", "pop", "static"],
                      help="karaoke fill (default), one-word pop, or static lines")
    burn.add_argument("--transcribe", action="store_true",
                      help="transcribe with faster-whisper instead of an SRT (needs [asr] extra)")
    burn.add_argument("--model", default="small", help="whisper model size (with --transcribe)")
    burn.add_argument("--lang", default=None, help="spoken language code, e.g. hi (with --transcribe)")
    burn.add_argument("--font", default="Patrick Hand")
    burn.add_argument("--size", type=int, default=64)
    burn.add_argument("--color", default="#FFFFFF", help="base caption colour")
    burn.add_argument("--highlight", default="#FFE14D", help="karaoke/pop highlight colour")
    burn.add_argument("--outline-color", default="#000000")
    burn.add_argument("--outline", type=float, default=4.0)
    burn.add_argument("--position", default="bottom", choices=["bottom", "middle", "top"])
    burn.add_argument("--margin-v", type=int, default=120)
    burn.add_argument("--words-per-line", type=int, default=4)
    burn.add_argument("--max-chars", type=int, default=26)
    burn.add_argument("--uppercase", action="store_true")
    burn.add_argument("--fontsdir", default=None, help="directory with .ttf files")
    burn.add_argument("--export-srt", default=None, help="also write the timed SRT used")
    burn.set_defaults(func=cmd_burn)

    srt = sub.add_parser("srt", help="print cleaned SRT (optionally transcribe first)")
    srt.add_argument("input")
    srt.add_argument("--transcribe", action="store_true")
    srt.add_argument("--model", default="small")
    srt.add_argument("--lang", default=None)
    srt.set_defaults(func=cmd_srt)

    fonts = sub.add_parser("fonts", help="list or install known Google fonts")
    fonts.add_argument("--install", nargs="*", metavar="NAME")
    fonts.set_defaults(func=cmd_fonts)

    p.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
