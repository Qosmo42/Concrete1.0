"""Heart sprites and the seamless, looping multi-colour heart animation (shared by assets and result cards)."""
from __future__ import annotations

import math
import os
import random
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from functools import lru_cache
from typing import Callable, List, Optional, Sequence, Tuple

from PIL import Image, ImageDraw, ImageFilter

from . import hearts as H


def heart_points(cx: float, cy: float, size: float, n: int = 90) -> List[Tuple[float, float]]:
    pts = []
    for k in range(n):
        t = 2 * math.pi * k / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((cx + x * size / 34, cy - y * size / 34))
    return pts


def shade(c: Tuple[int, int, int], k: float) -> Tuple[int, int, int]:
    return tuple(max(0, min(255, int(v * k))) for v in c)  # type: ignore[return-value]


@lru_cache(maxsize=512)
def heart_sprite(rgb: Tuple[int, int, int], size: int) -> Image.Image:
    """A glossy heart with a soft outline (so even the white heart stays visible)."""
    ss = 4
    S = size * ss
    im = Image.new("RGBA", (S + 8 * ss, S + 8 * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    cx = cy = (S + 8 * ss) / 2
    outline = (225, 170, 200, 255) if sum(rgb) > 690 else shade(rgb, 0.68) + (255,)
    d.polygon(heart_points(cx, cy, S * 1.06), fill=outline)
    d.polygon(heart_points(cx, cy, S * 0.94), fill=rgb + (255,))
    d.ellipse([cx - S * 0.30, cy - S * 0.30, cx - S * 0.10, cy - S * 0.15], fill=(255, 255, 255, 150))
    d.ellipse([cx - S * 0.04, cy - S * 0.34, cx + S * 0.04, cy - S * 0.27], fill=(255, 255, 255, 120))
    return im.resize(((S + 8 * ss) // ss, (S + 8 * ss) // ss), Image.LANCZOS)


@dataclass(frozen=True)
class HeartSpec:
    x: float          # 0..1 horizontal anchor
    p0: float         # 0..1 starting progress along the rise
    size: int         # px at 480px wide
    loops: int        # rises per animation loop (integer, so the loop is seamless)
    sway: float       # px horizontal sway
    color0: float     # colour phase offset (0..N)
    fixed_y: Optional[float] = None   # if set (0..1) the heart stays put and just pulses


def default_hearts(seed: int, count: int = 11, avoid: Optional[Tuple[float, float]] = None) -> List[HeartSpec]:
    """Floating hearts, kept mostly in the side margins so they don't cover the characters' faces."""
    rng = random.Random(seed)
    out: List[HeartSpec] = []
    for i in range(count):
        if avoid is None:   # hearts float BEHIND the characters, so use the whole width
            x = 0.05 + 0.90 * ((i + rng.uniform(0.1, 0.9)) / count)
            x = (x * 7.0) % 0.90 + 0.05   # spread evenly but not in order
        else:
            side = rng.random() < 0.5
            x = rng.uniform(0.04, avoid[0]) if side else rng.uniform(avoid[1], 0.96)
        out.append(HeartSpec(x=x, p0=(i / count + rng.uniform(-0.03, 0.03)) % 1.0, size=rng.randint(20, 40),
                             loops=rng.choice((1, 1, 2)), sway=rng.uniform(6, 16),
                             color0=(i * H.N / count) % H.N))
    return out


def draw_hearts(frame: Image.Image, t: float, specs: Sequence[HeartSpec]) -> None:
    """Paste every heart for loop-time t in [0,1). All motion/colour is periodic in t, so frame N == frame 0."""
    w, h = frame.size
    k = w / 480.0
    for s in specs:
        size = max(8, int(s.size * k))
        pulse = 1 + 0.10 * math.sin(2 * math.pi * (2 * t + s.color0 / H.N))
        color = H.color_at(s.color0 + t * H.N)       # exactly one full 10-colour cycle per loop
        if s.fixed_y is not None:
            alpha, y = 1.0, h * s.fixed_y
        else:
            p = (s.p0 - s.loops * t) % 1.0           # rises; wraps seamlessly
            y = (h + 2 * size) * (1 - p) - size
            alpha = max(0.0, min(1.0, p / 0.12, (1 - p) / 0.12))
        x = w * s.x + s.sway * k * math.sin(2 * math.pi * (t * 1 + s.color0 / H.N))
        spr = heart_sprite(tuple(color), max(8, int(size * pulse)))
        if alpha < 1.0:
            spr = spr.copy()
            a = spr.getchannel("A").point(lambda v: int(v * alpha))
            spr.putalpha(a)
        frame.alpha_composite(spr, (int(x - spr.width / 2), int(y - spr.height / 2)))


def build_frames(
    bg: Image.Image,
    fg: Image.Image,
    specs: Sequence[HeartSpec],
    n_frames: int = 60,
    front: Optional[Callable[[Image.Image, float], None]] = None,
) -> List[Image.Image]:
    """frame(t) = background + floating hearts (behind) + foreground (characters/panel) + optional front effects."""
    frames = []
    bg, fg = bg.convert("RGBA"), fg.convert("RGBA")
    for f in range(n_frames):
        t = f / n_frames
        fr = bg.copy()
        draw_hearts(fr, t, specs)
        fr.alpha_composite(fg)
        if front:
            front(fr, t)
        frames.append(fr)
    return frames


def orbit_hearts(cx: float, cy: float, rx: float, ry: float, count: int = 10, size: int = 26):
    """A ring of hearts that orbits once per loop, each cycling through the 10 colours."""
    def overlay(frame: Image.Image, t: float) -> None:
        k = frame.width / 480.0
        for i in range(count):
            a = 2 * math.pi * (i / count + t) - math.pi / 2
            color = H.color_at(i * H.N / count + t * H.N)
            spr = heart_sprite(tuple(color), max(8, int(size * k * (0.8 + 0.25 * math.sin(a + math.pi / 2)))))
            frame.alpha_composite(spr, (int(cx * frame.width + math.cos(a) * rx * frame.width - spr.width / 2),
                                        int(cy * frame.height + math.sin(a) * ry * frame.height - spr.height / 2)))
    return overlay


def heartbeat(cx: float, cy: float, size: int = 66, beats: int = 4, ring_hearts: int = 8):
    """A big lub-dub beating heart with ripples, circled by a small ring of colour-cycling hearts (love-theme loader).
    Periodic in t (an integer number of beats per loop) so the video loops seamlessly."""
    def overlay(frame: Image.Image, t: float) -> None:
        k = frame.width / 480.0
        u = (t * beats) % 1.0
        beat = 1 + 0.22 * math.exp(-((u - 0.07) / 0.05) ** 2) + 0.13 * math.exp(-((u - 0.27) / 0.05) ** 2)
        px, py = cx * frame.width, cy * frame.height
        # two ripples per beat, expanding and fading
        layer = Image.new("RGBA", frame.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer, "RGBA")
        for off in (0.0, 0.5):
            v = (u + off) % 1.0
            pts = heart_points(px, py, size * k * (0.95 + 1.25 * v))
            d.line(pts + [pts[0]], fill=(255, 110, 165, int(170 * (1 - v) ** 1.5)), width=max(2, int(4 * k)), joint="curve")
        frame.alpha_composite(layer)
        # the ring of small hearts
        for i in range(ring_hearts):
            a = 2 * math.pi * (i / ring_hearts + t) - math.pi / 2
            spr = heart_sprite(tuple(H.color_at(i * H.N / ring_hearts + t * H.N)), max(8, int(20 * k)))
            frame.alpha_composite(spr, (int(px + math.cos(a) * size * k * 1.45 - spr.width / 2),
                                        int(py + math.sin(a) * size * k * 0.95 - spr.height / 2)))
        # the heart itself: red <-> pink with the beat
        f = min(1.0, (beat - 1) / 0.22)
        col = tuple(round(a + (b - a) * f) for a, b in zip((240, 70, 110), (255, 40, 80)))
        spr = heart_sprite(col, max(12, int(size * k * beat)))
        frame.alpha_composite(spr, (int(px - spr.width / 2), int(py - spr.height / 2)))
    return overlay


def frames_to_gif(frames: List[Image.Image], target, duration_ms: int = 100, colors: int = 160) -> None:
    """Quantise every frame with ONE shared palette (no colour flicker, smaller file) and save an endless GIF."""
    rgb = [f.convert("RGB") for f in frames]
    # build the palette from a few evenly spaced frames so all heart colours are represented
    probe = Image.new("RGB", (rgb[0].width, rgb[0].height * 4))
    for i, k in enumerate((0, len(rgb) // 4, len(rgb) // 2, 3 * len(rgb) // 4)):
        probe.paste(rgb[k], (0, i * rgb[0].height))
    pal = probe.quantize(colors=colors, method=Image.MEDIANCUT, dither=Image.NONE)
    q = [f.quantize(palette=pal, dither=Image.NONE) for f in rgb]
    q[0].save(target, format="GIF", save_all=True, append_images=q[1:], duration=duration_ms,
              loop=0, optimize=False, disposal=1)


def find_ffmpeg() -> Optional[str]:
    """ffmpeg binary if available (env FFMPEG_BIN wins), else None -> GIF fallback."""
    return os.getenv("FFMPEG_BIN") or shutil.which("ffmpeg")


def frames_to_mp4(frames: List[Image.Image], target: str, fps: int, ffmpeg: str, crf: int = 22) -> None:
    """Encode frames as an endless-loop-friendly H.264 mp4 without audio (Telegram plays it like a GIF)."""
    w, h = frames[0].size
    w, h = w - w % 2, h - h % 2
    cmd = [ffmpeg, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", str(fps),
           "-i", "-", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-pix_fmt", "yuv420p",
           "-movflags", "+faststart", str(target)]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        for fr in frames:
            proc.stdin.write(fr.convert("RGB").crop((0, 0, w, h)).tobytes())
        proc.stdin.close()
        err = proc.stderr.read().decode(errors="replace")
        proc.stderr.close()
        if proc.wait(timeout=60) != 0:
            raise RuntimeError(f"ffmpeg failed: {err[-300:]}")
    except Exception:
        proc.kill()
        raise


def encode_animation(frames: List[Image.Image], fps: int = 10, ffmpeg: Optional[str] = None) -> Tuple[bytes, str]:
    """-> (bytes, filename). mp4 when ffmpeg exists (smaller, smoother), otherwise an endless GIF."""
    ffmpeg = ffmpeg if ffmpeg is not None else find_ffmpeg()
    if ffmpeg:
        try:
            with tempfile.TemporaryDirectory() as tmp:
                path = os.path.join(tmp, "card.mp4")
                frames_to_mp4(frames, path, fps, ffmpeg)
                with open(path, "rb") as fh:
                    return fh.read(), "flames.mp4"
        except Exception:
            pass  # fall through to GIF
    import io
    buf = io.BytesIO()
    frames_to_gif(frames, buf, duration_ms=int(1000 / fps), colors=128)
    return buf.getvalue(), "flames.gif"
