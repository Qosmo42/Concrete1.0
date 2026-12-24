#!/usr/bin/env python3
"""
Batch Short-Form Video Variant Generator

What it does:
- Scans an INPUT folder for videos
- Detects each video's duration automatically
- Creates several alternate edits depending on source length
- Converts/crops everything to vertical 1080x1920
- Preserves audio
- Writes finished MP4 files to OUTPUT

Requirements:
- Python 3.9+
- FFmpeg and ffprobe installed and available in your PATH

Usage:
1. Put this script in a folder.
2. Create an INPUT folder next to it.
3. Put your source videos into INPUT.
4. Run:
       python3 video_variant_generator.py
5. Finished clips appear in OUTPUT.

Notes:
- The script never stretches clips beyond their actual duration.
- The alternate edits are intended as legitimate variations
  (different openings, endings, crops, and framing).
"""

from __future__ import annotations

import json
import math
import shutil
import subprocess
import sys
from pathlib import Path


# ============================================================
# CONFIGURATION
# ============================================================

INPUT_DIR = Path("INPUT")
OUTPUT_DIR = Path("OUTPUT")

# Maximum number of variants per source video
MIN_VARIANTS = 2
MAX_VARIANTS = 4

# The script randomly chooses between MIN_VARIANTS and MAX_VARIANTS
# alternate edits for each source video.

# Vertical short-form output resolution
OUTPUT_WIDTH = 1080
OUTPUT_HEIGHT = 1920

# Set to None if you want FFmpeg to preserve source FPS
OUTPUT_FPS = 30

# H.264 output settings
VIDEO_CODEC = "libx264"
CRF = 18
PRESET = "medium"

# Audio output
AUDIO_CODEC = "aac"
AUDIO_BITRATE = "192k"

# Accepted file types
VIDEO_EXTENSIONS = {
    ".mp4",
    ".mov",
    ".m4v",
    ".mkv",
    ".webm",
}

# Small framing changes for alternate versions
ENABLE_ZOOM_VARIANTS = True

# If False, original source files are never re-encoded into a "full" variant.
# Leave True for consistent output settings and naming.
CREATE_FULL_VARIANT = True


# ============================================================
# SYSTEM HELPERS
# ============================================================

def check_dependency(program: str) -> None:
    if shutil.which(program) is None:
        print(f"\nERROR: '{program}' was not found.")
        print("Install FFmpeg and make sure both ffmpeg and ffprobe")
        print("are available from your Terminal/Command Prompt.")
        sys.exit(1)


def run_command(command: list[str], capture_stdout: bool = False) -> subprocess.CompletedProcess:
    print("\n$", " ".join(f'"{part}"' if " " in part else part for part in command))

    result = subprocess.run(
        command,
        stdout=subprocess.PIPE if capture_stdout else None,
        stderr=subprocess.PIPE,
        text=True,
    )

    if result.returncode != 0:
        print("\nCOMMAND FAILED")
        if result.stderr:
            print(result.stderr)
        raise RuntimeError("FFmpeg/FFprobe command failed.")

    return result


# ============================================================
# VIDEO INSPECTION
# ============================================================

def ffprobe_json(path: Path, entries: str, select_streams: str | None = None) -> dict:
    command = [
        "ffprobe",
        "-v", "error",
    ]

    if select_streams is not None:
        command += ["-select_streams", select_streams]

    command += [
        "-show_entries", entries,
        "-of", "json",
        str(path),
    ]

    result = run_command(command, capture_stdout=True)
    return json.loads(result.stdout)


def get_duration(path: Path) -> float:
    data = ffprobe_json(path, "format=duration")

    duration = float(data["format"]["duration"])

    if not math.isfinite(duration) or duration <= 0:
        raise ValueError(f"Could not determine duration for {path.name}")

    return duration


def get_video_dimensions(path: Path) -> tuple[int, int]:
    data = ffprobe_json(
        path,
        "stream=width,height",
        select_streams="v:0",
    )

    stream = data["streams"][0]
    return int(stream["width"]), int(stream["height"])


def has_audio_stream(path: Path) -> bool:
    data = ffprobe_json(
        path,
        "stream=index",
        select_streams="a:0",
    )
    return bool(data.get("streams"))


# ============================================================
# EDIT GENERATION
# ============================================================

def make_variants(duration: float) -> list[dict]:
    """
    Create 2–4 alternate edits based on the actual duration.

    The original/full clip is deliberately NOT exported.

    The edits are conservative and duration-aware:
    - shorter clips get smaller trims
    - longer clips (~59 sec) get several useful alternate timings
    - every output remains shorter than the source
    """

    import random

    possible: list[dict] = []

    # --------------------------------------------------------
    # Very short clips: under 15 sec
    # --------------------------------------------------------
    if duration < 15:
        if duration >= 5:
            possible.append({
                "name": "alt_open",
                "start": min(0.50, duration * 0.05),
                "end": duration,
                "zoom": 1.03,
            })

        if duration >= 7:
            possible.append({
                "name": "alt_end",
                "start": 0.0,
                "end": max(3.0, duration - min(0.60, duration * 0.05)),
                "zoom": 1.05,
            })

        if duration >= 9:
            possible.append({
                "name": "alt_both",
                "start": min(0.35, duration * 0.035),
                "end": max(4.0, duration - min(0.50, duration * 0.04)),
                "zoom": 1.04,
            })

        # For very short clips, use whatever valid alternatives exist.
        return possible[:max(1, min(MAX_VARIANTS, len(possible)))]

    # --------------------------------------------------------
    # 15–30 sec
    # --------------------------------------------------------
    elif duration < 30:
        possible = [
            {
                "name": "alt_open",
                "start": min(0.75, duration * 0.045),
                "end": duration,
                "zoom": 1.03,
            },
            {
                "name": "alt_end",
                "start": 0.0,
                "end": max(8.0, duration - min(1.0, duration * 0.045)),
                "zoom": 1.05,
            },
            {
                "name": "alt_both",
                "start": min(0.50, duration * 0.03),
                "end": max(8.0, duration - min(0.75, duration * 0.035)),
                "zoom": 1.04,
            },
            {
                "name": "tight",
                "start": min(1.0, duration * 0.055),
                "end": max(8.0, duration - min(1.25, duration * 0.05)),
                "zoom": 1.06,
            },
        ]

    # --------------------------------------------------------
    # 30–45 sec
    # --------------------------------------------------------
    elif duration < 45:
        possible = [
            {
                "name": "alt_open",
                "start": min(1.25, duration * 0.04),
                "end": duration,
                "zoom": 1.03,
            },
            {
                "name": "alt_end",
                "start": 0.0,
                "end": max(12.0, duration - min(1.75, duration * 0.045)),
                "zoom": 1.05,
            },
            {
                "name": "alt_both",
                "start": min(0.75, duration * 0.025),
                "end": max(12.0, duration - min(1.25, duration * 0.035)),
                "zoom": 1.04,
            },
            {
                "name": "tight",
                "start": min(1.50, duration * 0.045),
                "end": max(12.0, duration - min(2.0, duration * 0.05)),
                "zoom": 1.06,
            },
        ]

    # --------------------------------------------------------
    # 45+ sec
    # Designed around your normal ~59-second clips.
    # --------------------------------------------------------
    else:
        possible = [
            {
                "name": "alt_open",
                "start": min(1.50, duration * 0.03),
                "end": duration,
                "zoom": 1.03,
            },
            {
                "name": "alt_end",
                "start": 0.0,
                "end": max(15.0, duration - min(2.0, duration * 0.035)),
                "zoom": 1.05,
            },
            {
                "name": "alt_both",
                "start": min(1.0, duration * 0.025),
                "end": max(15.0, duration - min(1.50, duration * 0.03)),
                "zoom": 1.04,
            },
            {
                "name": "tight",
                "start": min(2.0, duration * 0.04),
                "end": max(15.0, duration - min(2.50, duration * 0.045)),
                "zoom": 1.06,
            },
        ]

    # Keep only edits whose end is actually after their start.
    valid = [
        v for v in possible
        if v["end"] - v["start"] >= 3.0
    ]

    # Randomize which 2–4 variants are produced so the same source
    # does not always get exactly the same set.
    count = min(MAX_VARIANTS, len(valid))

    if count >= MIN_VARIANTS:
        count = random.randint(MIN_VARIANTS, count)

    random.shuffle(valid)

    selected = valid[:count]

    # Give stable sequential names after selection.
    for index, variant in enumerate(selected, start=1):
        variant["name"] = f"v{index:02d}_{variant['name']}"

    return selected


# ============================================================
# VIDEO FILTERS
# ============================================================

def build_video_filter(zoom: float) -> str:
    """
    Convert any source aspect ratio into a vertical 1080x1920 output.

    Behavior:
    - scales image until it completely fills the canvas
    - center crops
    - optionally adds a subtle tighter crop for alternate variants
    """

    if not ENABLE_ZOOM_VARIANTS:
        zoom = 1.0

    if zoom <= 1.001:
        return (
            f"scale={OUTPUT_WIDTH}:{OUTPUT_HEIGHT}:"
            f"force_original_aspect_ratio=increase,"
            f"crop={OUTPUT_WIDTH}:{OUTPUT_HEIGHT}"
        )

    cropped_width = round(OUTPUT_WIDTH / zoom)
    cropped_height = round(OUTPUT_HEIGHT / zoom)

    # x/y are centered automatically
    return (
        f"scale={OUTPUT_WIDTH}:{OUTPUT_HEIGHT}:"
        f"force_original_aspect_ratio=increase,"
        f"crop={cropped_width}:{cropped_height},"
        f"scale={OUTPUT_WIDTH}:{OUTPUT_HEIGHT}"
    )


# ============================================================
# RENDERING
# ============================================================

def render_variant(
    source: Path,
    destination: Path,
    start: float,
    end: float,
    zoom: float,
    source_has_audio: bool,
) -> None:

    clip_length = end - start

    if clip_length <= 0.1:
        raise ValueError("Calculated clip duration is too short.")

    video_filter = build_video_filter(zoom)

    command = [
        "ffmpeg",
        "-y",

        # Seek before decoding for speed
        "-ss", f"{start:.3f}",

        "-i", str(source),

        "-t", f"{clip_length:.3f}",

        "-vf", video_filter,

        "-c:v", VIDEO_CODEC,
        "-preset", PRESET,
        "-crf", str(CRF),

        # Better compatibility for phones / social platforms
        "-pix_fmt", "yuv420p",
    ]

    if OUTPUT_FPS is not None:
        command += [
            "-r", str(OUTPUT_FPS),
        ]

    if source_has_audio:
        command += [
            "-c:a", AUDIO_CODEC,
            "-b:a", AUDIO_BITRATE,
        ]
    else:
        command += [
            "-an",
        ]

    command += [
        "-movflags", "+faststart",
        str(destination),
    ]

    run_command(command)


# ============================================================
# PER-FILE PROCESSING
# ============================================================

def process_video(source: Path) -> int:
    print("\n" + "=" * 72)
    print(f"PROCESSING: {source.name}")

    duration = get_duration(source)
    width, height = get_video_dimensions(source)
    audio_present = has_audio_stream(source)

    print(f"Duration:   {duration:.2f} sec")
    print(f"Resolution: {width}x{height}")
    print(f"Audio:      {'yes' if audio_present else 'no'}")

    variants = make_variants(duration)

    count = 0

    for variant in variants:
        start = max(0.0, min(float(variant["start"]), duration))
        end = max(start + 0.1, min(float(variant["end"]), duration))
        zoom = float(variant["zoom"])

        filename = f"{source.stem}_{variant['name']}.mp4"
        destination = OUTPUT_DIR / filename

        print(
            f"\nCreating: {filename}\n"
            f"  Start: {start:.2f} sec\n"
            f"  End:   {end:.2f} sec\n"
            f"  Length:{end - start:.2f} sec\n"
            f"  Zoom:  {zoom:.2f}x"
        )

        render_variant(
            source=source,
            destination=destination,
            start=start,
            end=end,
            zoom=zoom,
            source_has_audio=audio_present,
        )

        count += 1

    return count


# ============================================================
# MAIN
# ============================================================

def main() -> None:
    print("Batch Short-Form Video Variant Generator")
    print("----------------------------------------")

    check_dependency("ffmpeg")
    check_dependency("ffprobe")

    INPUT_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    videos = sorted(
        path
        for path in INPUT_DIR.iterdir()
        if path.is_file() and path.suffix.lower() in VIDEO_EXTENSIONS
    )

    if not videos:
        print("\nNo source videos were found.")
        print(f"Put videos into:\n  {INPUT_DIR.resolve()}")
        print("\nThen run the script again.")
        return

    print(f"\nFound {len(videos)} source video(s).")
    print(f"Variants per source: {MIN_VARIANTS}-{MAX_VARIANTS} (full source is not exported)")
    print(f"Output folder: {OUTPUT_DIR.resolve()}")

    failures: list[tuple[str, str]] = []
    rendered_count = 0

    for source in videos:
        try:
            rendered_count += process_video(source)
        except Exception as exc:
            failures.append((source.name, str(exc)))
            print("\nFAILED:")
            print(f"  {source.name}")
            print(f"  {exc}")

    print("\n" + "=" * 72)
    print("BATCH COMPLETE")
    print(f"Source videos: {len(videos)}")
    print(f"Rendered clips: {rendered_count}")
    print(f"Failures:       {len(failures)}")

    if failures:
        print("\nFailed source files:")
        for filename, reason in failures:
            print(f"  - {filename}: {reason}")


if __name__ == "__main__":
    main()
