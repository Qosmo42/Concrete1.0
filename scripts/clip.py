#!/usr/bin/env python3
"""Make a single bilingual MP4 and SRT from ordered English interview clips."""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from importlib.metadata import version
from pathlib import Path

from filelock import FileLock, Timeout

from media import FONT, check_renderer, duration, js_runtime, prepare, render, samples
from translate import PROVIDERS, parse_translation, save_json, settings, translate


def seconds(value):
    if not re.fullmatch(r"(?:\d+:){0,2}\d+(?:\.\d+)?", value):
        raise ValueError(f"Invalid timestamp {value!r}. Use seconds, MM:SS or HH:MM:SS.")
    parts = value.split(":")
    if any(float(p) >= 60 for p in parts[1:]):
        raise ValueError(f"Invalid timestamp {value!r}")
    total = 0
    for part in parts:
        total = total * 60 + float(part)
    if not math.isfinite(total):
        raise ValueError("Invalid timestamp")
    return total


def spec(source, start, end):
    start = seconds(start)
    end = None if end == "end" else seconds(end)
    if end is not None and end <= start:
        raise ValueError("Clip end must follow start")
    clip = {"source": source, "start": start, "end": end}
    if not source.startswith(("https://", "http://")):
        path = Path(source).expanduser().resolve(strict=True)
        if not path.is_file():
            raise ValueError(f"Not a video file: {source}")
        clip.update(source=str(path), size=path.stat().st_size, modified=path.stat().st_mtime_ns)
    return clip


def group_words(words):
    """Split on speech boundaries, using word timestamps instead of proportional time."""
    phrase = ""
    end = 0
    for word in words:
        token = word.word.strip()
        if not token:
            continue
        if phrase and (word.start - end > .65 or word.end - start > 5
                       or len(phrase) + len(token) > 63
                       or (len(phrase) > 24 and phrase.endswith((".", "?", "!", ",")))):
            yield start, end, phrase
            phrase = ""
        if not phrase:
            start = word.start
        phrase += word.word if phrase else token
        end = word.end
    if phrase:
        yield start, end, phrase


def transcribe(model, part):
    segments, _ = model.transcribe(samples(part, 16000), language="en", word_timestamps=True, vad_filter=True)
    words = (word for segment in segments for word in segment.words)
    cues = []
    limit = duration(part)
    for a, b, text in group_words(words):
        a = round(max(a, cues[-1]["end"] if cues else 0), 3)
        b = round(min(b, limit), 3)
        if b <= a:
            if cues:
                cues[-1]["en"] += " " + text
            continue
        cues.append({"start": a, "end": b, "en": text, "zh": ""})
    if not cues:
        raise ValueError(f"No speech detected in {part.name}. Check clip boundaries and audio.")
    return cues


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def assemble(job, parts):
    combined = []
    elapsed = 0
    model = None
    for index, (clip, part) in enumerate(zip(job["clips"], parts), 1):
        if not part.exists():
            print(f"Preparing clip {index}/{len(parts)}", flush=True)
            prepare(clip, job["height"], part)
        cache = part.with_suffix(".json")
        if not cache.exists():
            from faster_whisper import WhisperModel
            if model is None:
                model = WhisperModel(job["whisper"], device="cpu", compute_type="int8", cpu_threads=4)
            print(f"Transcribing clip {index}/{len(parts)}", flush=True)
            save_json(cache, transcribe(model, part))
        for cue in read(cache):
            for key in ("start", "end"):
                cue[key] = round(cue[key] + elapsed, 3)
            combined.append({"id": len(combined) + 1, **cue})
        elapsed += duration(part)
    return combined


def validate(cues, limit):
    if not isinstance(cues, list) or not cues:
        raise ValueError("Expected a non-empty list of subtitle cues")
    previous = 0
    for i, cue in enumerate(cues, 1):
        if not isinstance(cue, dict) or cue.get("id") != i:
            raise ValueError(f"Expected consecutive cue ID {i}")
        start, end = cue.get("start"), cue.get("end")
        if (not all(isinstance(t, (int, float)) and math.isfinite(t) for t in (start, end))
                or not previous <= start < end <= limit + .001 or round(start * 100) == round(end * 100)):
            raise ValueError(f"Invalid, overlapping or out-of-range time at ID {i}")
        previous = end
        text = cue.get("en")
        if not isinstance(text, str) or not text.strip() or "\n" in text or "\r" in text:
            raise ValueError(f"Expected one English line at ID {i}")
    return {str(c["id"]): c["en"] for c in cues}


def run(args):
    out = args.out.resolve()
    work = out / ".work"
    manifest = work / "job.json"
    timeline = out / "cues.json"
    if args.clip:
        clips = [spec(*item) for item in args.clip]
        job = {"clips": clips, "height": args.height, "whisper": args.whisper}
        if manifest.exists():
            if read(manifest) != job:
                raise ValueError("Inputs, ranges or transcription settings changed. Choose another --out.")
        else:
            if any(p.name != ".lock" for p in out.iterdir()):
                raise ValueError("Choose an empty output directory for a new project")
            work.mkdir()
            save_json(manifest, job)
    elif manifest.exists():
        job = read(manifest)
    else:
        raise ValueError("Supply one or more --clip SOURCE START END ranges")
    parts = [work / f"part-{i:03}.mkv" for i in range(len(job["clips"]))]
    needs_preparation = not timeline.exists() or not all(p.exists() for p in parts)
    if args.render and needs_preparation:
        raise ValueError("Missing timeline or media. Run the preparation command before --render.")
    if needs_preparation:
        original = assemble(job, parts)
        if not timeline.exists():
            save_json(timeline, original)
    cues = read(timeline)
    english = validate(cues, sum(duration(p) for p in parts))
    if args.provider:
        translated = translate(english, work, args.provider, args.model)
        for cue in cues:
            cue["zh"] = translated[str(cue["id"])]
        save_json(timeline, cues)
    elif not args.render:
        pending = sum(not str(cue.get("zh") or "").strip() for cue in cues)
        if pending:
            print(f"Fill {pending} missing zh entries in {timeline}, then run with --out and --render.")
        else:
            print(f"All {len(cues)} cues have translations. Use --out and --render to export again.")
        return
    candidate = {str(c["id"]): c.get("zh") for c in cues}
    zh = parse_translation(json.dumps(candidate), english)
    rows = [(c["start"], c["end"], zh[str(c["id"])], c["en"]) for c in cues]
    render(parts, rows, work, out)
    print(f"Verified {len(cues)} cues. Output: {out / 'bilingual.mp4'} and {out / 'bilingual.srt'}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--clip", nargs=3, action="append", metavar=("SOURCE", "START", "END"),
                        help="Repeat in playback order. END may be 'end'.")
    parser.add_argument("--out", type=Path, help="New project folder or an existing run to resume")
    parser.add_argument("--whisper", default="small", help="Local faster-whisper model name or path")
    parser.add_argument("--height", type=int, choices=[720, 1080], default=720)
    parser.add_argument("--model", help="Translation model ID for the chosen provider")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--provider", choices=PROVIDERS, help="Opt in to automatic translation")
    mode.add_argument("--render", action="store_true", help="Render reviewed cues.json without an API")
    mode.add_argument("--check", action="store_true", help="Test dependencies, codec and Chinese font")
    args = parser.parse_args()
    if args.model and not args.provider:
        parser.error("--model requires --provider")
    if args.provider:
        settings(args.provider, args.model)
    check_renderer()
    if args.check:
        for name in ("faster-whisper", "av", "yt-dlp", "imageio-ffmpeg"):
            print(name, version(name))
        print("H.264 + libass + CJK:", FONT)
        print("JavaScript runtime:", js_runtime() or "missing (needed for YouTube)")
        return
    if not args.out:
        parser.error("--out is required")
    args.out.mkdir(parents=True, exist_ok=True)
    with FileLock(str(args.out / ".lock"), timeout=0):
        run(args)


if __name__ == "__main__":
    try:
        main()
    except Timeout:
        sys.exit("This project is already running. Wait for it or use a different directory.")
    except (OSError, RuntimeError, ValueError) as exc:
        sys.exit(f"Error: {exc}")
