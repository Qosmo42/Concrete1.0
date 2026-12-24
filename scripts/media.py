"""Local media preparation and verification shared by the CLI and clip matcher."""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import av
import imageio_ffmpeg
import numpy as np

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
DEFAULT_FONT = {"darwin": "Heiti SC", "win32": "Microsoft YaHei"}.get(sys.platform, "Noto Sans CJK SC")
LOCAL_FONT = Path(__file__).resolve().parents[1] / ".fonts" / "NotoSansCJKsc-Regular.otf"
FONT = os.getenv("VIDEO_FONT", "Noto Sans CJK SC" if LOCAL_FONT.is_file() else DEFAULT_FONT)


def js_runtime():
    # Agents invoke the venv interpreter directly, without activating its PATH.
    search = str(Path(sys.executable).parent) + os.pathsep + os.environ.get("PATH", "")
    for name, minimum in (("deno", (2, 3)), ("node", (22, 0))):
        path = shutil.which(name, path=search)
        if path:
            result = subprocess.run([path, "--version"], capture_output=True, text=True)
            version = re.search(r"(\d+)\.(\d+)", result.stdout)
            if result.returncode == 0 and version and tuple(map(int, version.groups())) >= minimum:
                return f"{name}:{path}"
    return None


def subtitle_filter(folder, filename):
    if not LOCAL_FONT.is_file():
        return f"ass={filename}"
    # Relative filter paths also work with Windows drive letters and apostrophes.
    fonts = folder / "fonts"
    fonts.mkdir(exist_ok=True)
    dest = fonts / LOCAL_FONT.name
    if not dest.exists():
        shutil.copyfile(LOCAL_FONT, dest)
    return f"ass={filename}:fontsdir=fonts"


def ffmpeg(*args, cwd=None, check_fonts=False):
    level = "info" if check_fonts else "error"
    result = subprocess.run([FFMPEG, "-nostdin", "-y", "-hide_banner", "-xerror", "-loglevel", level, *args],
                            cwd=cwd, capture_output=True, text=True, errors="replace")
    if result.returncode:
        raise RuntimeError(result.stderr[-1200:])
    if check_fonts and re.search("failed to find any fallback|fontselect: failed|no usable font", result.stderr, re.I):
        raise RuntimeError(f"Missing subtitle glyphs. Install a CJK font and set VIDEO_FONT to its family name ({FONT}).")


def check_renderer():
    with TemporaryDirectory() as tmp:
        write_ass(Path(tmp) / "test.ass", [(0, 1, "中文字幕测试", "Subtitle test")])
        ffmpeg("-f", "lavfi", "-i", "color=s=320x180:d=0.1", "-vf", subtitle_filter(Path(tmp), "test.ass"),
               "-frames:v", "1", "-c:v", "libx264", "-f", "null", "-", cwd=tmp, check_fonts=True)


def duration(path):
    with av.open(str(path)) as media:
        if not media.streams.video or not media.streams.audio or not media.duration:
            raise ValueError(f"Expected video and audio with a known duration: {path.name}")
        return media.duration / av.time_base


def samples(path, rate):
    raw = subprocess.check_output([FFMPEG, "-nostdin", "-v", "error", "-i", str(path),
                                   "-vn", "-ac", "1", "-ar", str(rate), "-f", "f32le", "-"])
    return np.frombuffer(raw, dtype="<f4")


def download(url, start, end, height, folder):
    fmt = (f"bv[height<={height}][ext=mp4]+ba[language^=en]/"
           f"bv[height<={height}][ext=mp4]+ba/b[height<={height}]/best")
    cmd = [sys.executable, "-m", "yt_dlp", "--ignore-config", "--no-playlist", "--no-progress",
           "--ffmpeg-location", FFMPEG, "-f", fmt, "--merge-output-format", "mp4",
           "--downloader-args", "ffmpeg:-loglevel error", "--retries", "3", "-o", "source.%(ext)s"]
    runtime = js_runtime()
    if runtime:
        cmd += ["--js-runtimes", runtime]
    if end is not None:
        cmd += ["--download-sections", f"*{start:.3f}-{end:.3f}"]
    result = subprocess.run([*cmd, "--", url], cwd=folder, capture_output=True, text=True, errors="replace")
    files = [p for p in folder.glob("source.*") if p.suffix in (".mp4", ".mkv", ".webm", ".mov")]
    if result.returncode or len(files) != 1:
        reason = re.sub(r"https?://\S+", "[URL]", result.stderr[-600:])
        raise RuntimeError(f"Download failed. Update yt-dlp[default], check Node/Deno, or use a local file. {reason}")
    return files[0]


def prepare(clip, height, dest):
    source, start, end = clip["source"], clip["start"], clip["end"]
    with TemporaryDirectory(dir=dest.parent) as folder:
        tmp = Path(folder)
        media = Path(source)
        seek = start
        if source.startswith(("https://", "http://")):
            media = download(source, start, end, height, tmp)
            if end is not None:
                seek = 0
        available = duration(media) - seek
        seconds = available if end is None else end - start
        if available <= 0 or seconds > available + 0.10:
            raise ValueError(f"Requested {seconds:.2f}s, only {available:.2f}s available")
        if seek == 0 and start > 0 and end is not None and available > seconds + 1:
            raise ValueError("Downloader returned an unexpected time range. Use a local source.")
        width = height * 16 // 9
        frames = round(seconds * 30)
        if frames < 1:
            raise ValueError("Clip shorter than one frame")
        vf = (f"fps=30,scale={width}:{height}:force_original_aspect_ratio=decrease:force_divisible_by=2,"
              f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p")
        af = "loudnorm=I=-18:TP=-1.5:LRA=11,aresample=48000,apad"
        output = tmp / "part.mkv"
        ffmpeg("-ss", str(seek), "-i", str(media), "-t", str(frames / 30),
               "-map", "0:v:0", "-map", "0:a:0", "-vf", vf, "-af", af,
               "-ac", "2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17",
               "-c:a", "pcm_s16le", str(output))
        verify(output, frames / 30)
        output.replace(dest)


def verify(path, expected):
    if abs(duration(path) - expected) > 0.10:
        raise ValueError("Unexpected output duration")
    with av.open(str(path)) as media:
        ends = {"video": 0, "audio": 0}
        for packet in media.demux(video=0, audio=0):
            if packet.pts is not None:
                stop = float((packet.pts + (packet.duration or 0)) * packet.time_base)
                ends[packet.stream.type] = max(ends[packet.stream.type], stop)
        if any(abs(end - expected) > 0.12 for end in ends.values()):
            raise ValueError(f"Incomplete audio or video track: {ends}")


def timestamp(seconds, ass=False):
    scale = 100 if ass else 1000
    whole, fraction = divmod(round(seconds * scale), scale)
    minutes, secs = divmod(whole, 60)
    hours, mins = divmod(minutes, 60)
    if ass:
        return f"{hours}:{mins:02}:{secs:02}.{fraction:02}"
    return f"{hours:02}:{mins:02}:{secs:02},{fraction:03}"


def safe_text(text):
    return text.replace("\\", "＼").replace("{", "｛").replace("}", "｝")


def write_ass(path, rows):
    if any(char in FONT for char in ",\n\r"):
        raise ValueError("VIDEO_FONT must be a single font family")
    content = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720
ScaledBorderAndShadow: yes
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Main,{FONT},40,&H00FFFFFF,&H00FFFFFF,&H00141414,&H88000000,0,0,0,0,100,100,0,0,1,2.4,0,2,50,50,32,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    events = []
    for a, b, zh, en in rows:
        text = safe_text(zh) + r"\N{\fs30}" + safe_text(en)
        events.append(f"Dialogue: 0,{timestamp(a, True)},{timestamp(b, True)},Main,,0,0,0,,{text}")
    path.write_text(content + "\n".join(events) + "\n", encoding="utf-8")


def render(parts, rows, work, out):
    write_ass(work / "subs.ass", rows)
    srt = "\n".join(f"{i}\n{timestamp(a)} --> {timestamp(b)}\n{zh}\n{en}\n"
                    for i, (a, b, zh, en) in enumerate(rows, 1))
    (work / "stage.srt").write_text(srt, encoding="utf-8")
    (work / "parts.txt").write_text("".join(f"file '{p.name}'\n" for p in parts), encoding="utf-8")
    ffmpeg("-f", "concat", "-safe", "1", "-i", "parts.txt", "-vf", subtitle_filter(work, "subs.ass"),
           "-c:v", "libx264", "-crf", "20", "-maxrate", "4500k", "-bufsize", "8500k", "-preset", "fast",
           "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "stage.mp4", cwd=work, check_fonts=True)
    verify(work / "stage.mp4", sum(duration(p) for p in parts))
    ffmpeg("-i", "stage.mp4", "-f", "null", "-", cwd=work)
    for ext in ("mp4", "srt"):
        (work / f"stage.{ext}").replace(out / f"bilingual.{ext}")
