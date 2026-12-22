"""Cue Direct. Translate a short recording into timed Simplified Chinese subtitles."""

import argparse
import json
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

from . import __version__
from .captions import checks, export, srt_summary
from .demo import demo
from .media import cast_list, ffmpeg_env, load_frames, load_job, prepare
from .remote import inspect_job, recover, send


def answer(path):
    text = path.read_text(encoding="utf-8-sig").strip()
    block = re.fullmatch(r"\x60{3}(?:json)?\s*\n(.*)\n\x60{3}", text, re.I | re.S)
    return json.loads(block[1] if block else text)


def run(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", action="version", version=f"Cue Direct {__version__}")
    commands = parser.add_subparsers(dest="action", required=True)

    def command(name, help_text, *paths):
        sub = commands.add_parser(name, help=help_text, description=help_text)
        for path in paths:
            sub.add_argument(path, type=Path)
        return sub

    command("doctor", "Check local prerequisites, without network or API access")
    sample = command("demo", "Compare real recordings in an offline, bilingual editor")
    sample.add_argument("--english", action="store_true", help="Open the demo with English controls")
    sample.add_argument(
        "--portable", action="store_true", help="Also write a one-file demo with inline media"
    )
    sample.add_argument("job", type=Path, nargs="?", default=Path("cue-direct-demo"))
    prep = command("prepare", "Extract one local clip without sending anything", "media", "job")
    prep.add_argument("--start", type=float, default=0, help="Offset in seconds")
    prep.add_argument("--duration", type=float, required=True, help="Clip length in seconds (max 600)")
    prep.add_argument("--language", default="the spoken language", help="Source, e.g. German")
    prep.add_argument("--dialogue", action="store_true", help="Emphasize exchanges and simultaneous voices")
    prep.add_argument("--cast", type=cast_list, help="Comma-separated public names for spelling hints")
    prep.add_argument(
        "--frames", action="store_true", help="Include 2 frames per second in JPEG sheets (max 90 s)"
    )
    prep.add_argument(
        "--readable", action="store_true", help="Condense filler and group very quick replies"
    )
    command("inspect", "Review prepared inputs and the exact request hash locally", "job")
    api = command("send", "Send once to the paid OpenAI Responses API", "job")
    api.add_argument(
        "--confirm-request-sha256", required=True, help="Use request_sha256 from inspect after review"
    )
    command("recover", "Export a completed response.json offline after an interruption", "job")
    finish = command("finish", "Import a UTF-8 answer locally and create subtitles/review.html", "job")
    finish.add_argument("json_file", nargs="?", type=Path, help="Default: JOB/answer.json")
    command("checks", "Extract local audio for names, numbers and uncertain cues", "job")
    command("compare", "Offline readability metrics for two plain SRT files", "before", "after")
    args = parser.parse_args(argv)
    if args.action == "doctor":
        ff = shutil.which("ffmpeg")
        version = ""
        if ff:
            try:
                proc = subprocess.run(
                    [ff, "-version"], env=ffmpeg_env(), capture_output=True, timeout=10, check=True
                )
                version = proc.stdout.decode(errors="replace").partition("\n")[0].strip()
            except (OSError, subprocess.SubprocessError):
                pass
        return dict(
            cue_direct=__version__,
            python=sys.version.split()[0],
            ffmpeg=ff,
            ffmpeg_version=version,
            ready_for_media=version.startswith("ffmpeg version"),
            ready_for_demo=True,
        )
    if args.action == "demo":
        return demo(args.job, english=args.english, portable=args.portable)
    if args.action == "compare":
        return dict(before=srt_summary(args.before), after=srt_summary(args.after))
    if args.action == "prepare":
        prepare(args)
    job = args.job
    meta, audio, prompt = load_job(job)
    if args.action in ("prepare", "inspect"):
        return inspect_job(job, meta, audio, prompt)
    if args.action == "send":
        result = send(job, args.confirm_request_sha256, meta, audio, prompt)
    else:
        load_frames(job, meta)
        if args.action == "checks":
            return checks(job, meta, audio)
        if args.action == "recover":
            result = recover(job, meta)
        else:
            result = export(job, answer(args.json_file or job / "answer.json"), meta)
    dest = job / "subtitles"
    return dict(
        **result,
        review_html=str((dest / "review.html").resolve()),
        srt=str(dest / "zh-cn.srt"),
        vtt=str(dest / "zh-cn.vtt"),
        source_timeline=[str(f) for f in sorted(dest.glob("zh-cn.source.*"))],
        next="Open review_html, then run cue-direct checks JOB for blind listening.",
    )


def main():
    try:
        print(json.dumps(run(), indent=2, ensure_ascii=True))
    except subprocess.CalledProcessError:
        sys.exit(
            "cue-direct: FFmpeg failed. Check the interval, audio stream and video availability for --frames."
        )
    except (
        ValueError,
        OSError,
        KeyError,
        TypeError,
        AttributeError,
        wave.Error,
        EOFError,
        OverflowError,
    ) as error:
        sys.exit(f"cue-direct: {error}")


if __name__ == "__main__":
    main()
