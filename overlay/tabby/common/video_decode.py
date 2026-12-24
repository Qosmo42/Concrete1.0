# SPDX-License-Identifier: AGPL-3.0-only
"""Bounded CFR MP4 reader. Only server-generated file names reach the decoder."""

import shutil
import base64
import binascii
import json
import os
import tempfile
import threading
import subprocess as sp
from fractions import Fraction
from pathlib import Path
import numpy as np


def executable(name):
    if os.name == "nt":
        name += ".exe"
    override = os.environ.get("GLIMMER_FFMPEG_DIR")
    binary = Path(override) / name if override else shutil.which(name)
    if not binary or not Path(binary).is_file():
        raise ValueError("Install FFmpeg and ffprobe or set GLIMMER_FFMPEG_DIR")
    return str(Path(binary).resolve())


LIMIT = 32 * 1024**2
PREFIX = "data:video/mp4;base64,"


def unpack(url):
    if not url.startswith(PREFIX) or len(url) > len(PREFIX) + 4 * ((LIMIT + 2) // 3):
        raise ValueError("Expected inline base64 MP4, up to 32 MiB")
    try:
        raw = base64.b64decode(url[len(PREFIX) :], validate=True)
    except (ValueError, binascii.Error):
        raise ValueError("Malformed base64 video") from None
    if len(raw) > LIMIT or raw[4:8] != b"ftyp":
        raise ValueError("Expected ISO MP4 with ftyp header")
    return raw


def run(name, args, limit, cancel):
    if cancel.is_set():
        raise ValueError("Cancelled")
    p = sp.Popen(
        [executable(name), "-v", "error", "-max_alloc", "134217728", *args],
        stdin=sp.DEVNULL,
        stdout=sp.PIPE,
        stderr=sp.DEVNULL,
        creationflags=getattr(sp, "CREATE_NO_WINDOW", 0),
        shell=False,
    )
    done = threading.Event()

    def guard():
        for _ in range(300):
            if done.wait(0.1):
                return
            if cancel.is_set():
                break
        if p.poll() is None:
            p.kill()

    guard_thread = threading.Thread(target=guard, daemon=True)
    guard_thread.start()
    try:
        data = p.stdout.read(limit + 1)
        if len(data) > limit:
            raise ValueError("Video decoder budget exceeded")
        if p.wait() != 0 or cancel.is_set():
            raise ValueError("Invalid video or decoder timeout")
        return data
    finally:
        done.set()
        if p.poll() is None:
            p.kill()
        p.wait()
        p.stdout.close()
        guard_thread.join()


def indices(n, rate, fps, cap):
    count = max(2, min(int(n * fps / rate), n, cap) // 2 * 2)
    return np.linspace(0, n - 1, count, dtype=np.float64).astype(np.int64).tolist()


def decode(raw, fps, cap, remaining, cancel):
    # Seekable input is required when the MP4 sample tables follow the media data.
    with tempfile.TemporaryDirectory(prefix="glimmer-video-") as folder:
        path = Path(folder) / "clip.mp4"
        path.write_bytes(raw)
        source = [
            "-protocol_whitelist",
            "file",
            "-f",
            "mov",
            "-enable_drefs",
            "0",
            "-use_absolute_path",
            "0",
            "-threads",
            "2",
            "-max_pixels",
            "2073600",
            "-i",
            str(path),
        ]
        fields = "stream=codec_name,width,height,time_base,avg_frame_rate,nb_frames,duration,sample_aspect_ratio:stream_side_data=rotation"
        meta = json.loads(
            run(
                "ffprobe",
                ["-select_streams", "v:0", "-show_entries", fields, "-of", "json", *source],
                65536,
                cancel,
            )
        )
        s = meta["streams"][0]
        w, h, n = int(s["width"]), int(s["height"]), int(s["nb_frames"])
        rate = Fraction(s["avg_frame_rate"])
        tick = Fraction(s["time_base"])
        if (
            s["codec_name"] != "h264"
            or s.get("sample_aspect_ratio", "1:1") not in ("1:1", "N/A")
            or any(x.get("rotation") for x in s.get("side_data_list", []))
        ):
            raise ValueError("Use square-pixel H.264 MP4, upright without rotation metadata")
        if (
            not 1 <= n <= 3660
            or not 1 <= rate <= 60
            or not 0 < tick <= 1
            or n / rate > 61
            or not 56 <= min(w, h) <= max(w, h) <= 1920
            or max(w, h) > 8 * min(w, h)
            or w * h > 2073600
            or n * w * h > 900_000_000
        ):
            raise ValueError("Video exceeds 61 s, 60 fps, resolution or decoded pixel budget")
        selected = indices(n, float(rate), fps, min(120, cap))
        stride = w * h * 3
        if len(selected) > remaining or len(selected) * stride > 192 * 1024**2:
            raise ValueError("Exceeds 120 sampled frames per request or 192 MiB RGB per clip")
        # Verify presentation timing, actual frame count and shape before sampling.
        meta = json.loads(
            run(
                "ffprobe",
                [
                    "-select_streams",
                    "v:0",
                    "-read_intervals",
                    "%+#3661",
                    "-show_entries",
                    "frame=best_effort_timestamp,width,height",
                    "-of",
                    "json",
                    *source,
                ],
                2 * 1024**2,
                cancel,
            )
        )
        frames = meta["frames"]
        if len(frames) != n or any((x["width"], x["height"]) != (w, h) for x in frames):
            raise ValueError("Frame count or dimensions changed")
        pts = [x["best_effort_timestamp"] for x in frames]
        if any(b <= a for a, b in zip(pts, pts[1:])) or any(
            abs((p - pts[0]) * tick - i / rate) > tick for i, p in enumerate(pts)
        ):
            raise ValueError("Variable frame rate is unsupported; export constant frame rate MP4")
        take = sorted(set(selected))
        # All filter parameters are generated from verified integer frame indices.
        filt = "select=" + "+".join(f"eq(n\\,{i})" for i in take)
        rgb = run(
            "ffmpeg",
            [
                "-nostdin",
                "-xerror",
                "-noautorotate",
                *source,
                "-map",
                "0:v:0",
                "-an",
                "-sn",
                "-dn",
                "-vf",
                filt,
                "-fps_mode",
                "passthrough",
                "-frames:v",
                str(len(take)),
                "-threads",
                "2",
                "-pix_fmt",
                "rgb24",
                "-f",
                "rawvideo",
                "pipe:1",
            ],
            stride * len(take),
            cancel,
        )
        if len(rgb) != stride * len(take):
            raise ValueError("Short video decode")
        pixels = np.frombuffer(rgb, np.uint8).reshape(-1, h, w, 3)
        if n == 1:
            pixels = np.repeat(pixels, 2, axis=0)
        return pixels, selected, float(rate)
