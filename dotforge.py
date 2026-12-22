"""DotForge: redraws any video in two-colour dots or ASCII characters.

Command line:  python dotforge.py input.mp4 output.mp4 --size laptop --color blue
"""
import argparse
import json
import subprocess

import cv2
import imageio_ffmpeg
import numpy as np

SIZES = {"laptop": (1920, 1080), "phone": (1080, 1920), "square": (1080, 1080)}
# Main dot colour for each theme (BGR). Highlights are always off-white.
COLORS = {"blue": (215, 175, 50), "pink": (170, 60, 240), "green": (90, 215, 80), "amber": (40, 150, 245), "white": (190, 190, 190)}
STYLES = ("dots", "ascii")
RAMP = " .:-=+*coaO08#%@"  # Dark to bright.
BACKGROUND, HIGHLIGHT = np.uint8((16, 10, 10)), np.uint8((228, 240, 244))


def bayer(n):
    """Standard ordered-dither matrix of size 2**n."""
    m = np.zeros((1, 1))
    for _ in range(n):
        m = np.block([[4 * m, 4 * m + 2], [4 * m + 3, 4 * m + 1]])
    return (m + .5) / m.size


def glyphs(w, h):
    """Draw each ramp character into a w x h tile, with values from 0 to 1."""
    tiles = []
    for ch in RAMP:
        big = np.zeros((h * 4, w * 4), np.uint8)
        scale = w * 4 / cv2.getTextSize("@", cv2.FONT_HERSHEY_SIMPLEX, 1, 1)[0][0]
        (tw, _), _ = cv2.getTextSize(ch, cv2.FONT_HERSHEY_SIMPLEX, scale, 1)
        cv2.putText(big, ch, ((w * 4 - tw) // 2, round(h * 2.9)), cv2.FONT_HERSHEY_SIMPLEX, scale, 255, max(2, w // 2), cv2.LINE_AA)
        tiles.append(cv2.resize(big, (w, h), interpolation=cv2.INTER_AREA))
    return np.float32(tiles) / 255


def to_grid(frame, cols, rows, aspect):
    """Crop the centre to the output shape and shrink it to one value per dot or character."""
    h, w = frame.shape[:2]
    cw, ch = min(w, round(h * aspect)), min(h, round(w / aspect))
    x, y = (w - cw) // 2, (h - ch) // 2
    g = cv2.cvtColor(frame[y:y + ch, x:x + cw], cv2.COLOR_BGR2GRAY)
    return np.float32(cv2.resize(g, (cols, rows), interpolation=cv2.INTER_AREA)) / 255


def analyse(path):
    """First pass: find the cuts and pick one exposure per shot, so nothing flickers."""
    cap, shots, prev, i = cv2.VideoCapture(path), [], None, 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        g = np.float32(cv2.resize(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY), (96, 54), interpolation=cv2.INTER_AREA)) / 255
        if prev is None or np.abs(g - prev).mean() > .11:
            shots.append({"start": i, "levels": [], "mid": []})
        shots[-1]["levels"].append(np.percentile(g, 98))
        shots[-1]["mid"].append(g.mean())
        prev, i = g, i + 1
    cap.release()
    if not i:
        raise ValueError("This file could not be read as a video.")
    return i, [(s["start"], max(.3, float(np.median(s["levels"]))), float(np.median(s["mid"])) > .33) for s in shots]


def render(src, dst, size="laptop", color="blue", dot=3, style="dots", shots=None, progress=lambda p: None):
    """Render src to dst. shots is an optional re-edit: [[first frame, last frame, speed], ...]."""
    width, height = SIZES[size]
    cell_w, cell_h = (dot, dot) if style == "dots" else (dot * 3, dot * 5)
    cols, rows = -(-width // cell_w), -(-height // cell_h)
    atlas = glyphs(cell_w, cell_h) if style == "ascii" else None
    total, scenes = analyse(src)
    starts = [s[0] for s in scenes]
    info = cv2.VideoCapture(src)
    fps = info.get(cv2.CAP_PROP_FPS) or 30
    info.release()
    if shots:
        order = [(int(f), n == 0) for a, b, speed in shots for n, f in enumerate(np.arange(a, min(b, total), speed))]
    else:
        order = [(f, f in starts) for f in range(total)]
    if not order:
        raise ValueError("The shot list does not match this video.")

    pattern = np.tile(bayer(2), (rows // 4 + 1, cols // 4 + 1))[:rows, :cols]
    yy, xx = np.mgrid[0:rows, 0:cols]
    vignette = np.float32(np.clip(1.25 - .75 * np.hypot((xx / cols - .5) * 1.5, yy / rows - .5), 0, 1))
    ink = np.uint8(COLORS[color])

    cmd = [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
           "-s", f"{width}x{height}", "-r", str(fps), "-i", "-"]
    if not shots:  # Keep the original sound when the timing is unchanged.
        cmd += ["-i", src, "-map", "0:v", "-map", "1:a?", "-c:a", "aac", "-shortest"]
    cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", "-movflags", "+faststart", dst]
    ff = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    cap, position, last, img, age = cv2.VideoCapture(src), 0, None, None, 9
    try:
        for n, (f, cut) in enumerate(order):
            if f != last:
                if f != position:
                    cap.set(cv2.CAP_PROP_POS_FRAMES, f)
                ok, frame = cap.read()
                position = f + 1
                if not ok:
                    break
                _, level, bright = scenes[np.searchsorted(starts, f, side="right") - 1]
                g = to_grid(frame, cols, rows, width / height)
                if bright:
                    g, level = .82 * g ** 1.12, 1
                g = g + .6 * (g - cv2.GaussianBlur(g, (0, 0), 1.3))
                light = np.clip((g - .025) / level, 0, 1) ** (.9 if bright else 1.05) * vignette
                if style == "dots":
                    img = np.empty((rows, cols, 3), np.uint8)
                    img[:] = BACKGROUND
                    img[light * 1.5 > pattern + .1] = ink
                    img[(light - .5) * 2.6 > pattern] = HIGHLIGHT
                    img = cv2.resize(img, (cols * dot, rows * dot), interpolation=cv2.INTER_NEAREST)
                else:
                    index = np.uint8(np.clip(light ** .8, 0, 1) * (len(RAMP) - 1) + .5)
                    mask = atlas[index].transpose(0, 2, 1, 3).reshape(rows * cell_h, cols * cell_w, 1)
                    tone = np.float32(np.where((light > .6)[..., None], HIGHLIGHT, ink))
                    tone = cv2.resize(tone, (cols * cell_w, rows * cell_h), interpolation=cv2.INTER_NEAREST)
                    img = np.uint8(BACKGROUND + (tone - BACKGROUND) * mask)
                img = np.ascontiguousarray(img[:height, :width])
                last = f
            age = 0 if cut and n else age + 1
            pic = np.roll(img, (9, -24) if age == 0 else (-3, 9), (0, 1)) if age < 2 else img  # A short jolt on cuts.
            ff.stdin.write(pic.tobytes())
            progress((n + 1) / len(order))
    finally:
        cap.release()
        ff.stdin.close()
        code = ff.wait()
    if code:
        raise RuntimeError("FFmpeg could not write the video.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Redraw any video in dots or ASCII characters.")
    p.add_argument("input")
    p.add_argument("output")
    p.add_argument("--style", choices=STYLES, default="dots")
    p.add_argument("--size", choices=SIZES, default="laptop")
    p.add_argument("--color", choices=COLORS, default="blue")
    p.add_argument("--dot", type=int, choices=(2, 3, 4, 5, 6), default=3, help="dot or character size")
    p.add_argument("--shots", help="JSON file with [[first frame, last frame, speed], ...] to re-cut the video")
    a = p.parse_args()
    cuts = None
    if a.shots:
        with open(a.shots, encoding="utf-8") as fh:
            cuts = json.load(fh)
    render(a.input, a.output, a.size, a.color, a.dot, a.style, cuts, lambda x: print(f"\r{x:4.0%}", end="", flush=True))
    print("\nSaved", a.output)
