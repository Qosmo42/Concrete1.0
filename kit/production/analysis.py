"""Streaming low resolution pass. All times are seconds. Masks and tracking boxes are normalized xywh."""

import json, subprocess, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
from scipy.signal import find_peaks


def box(coords, w, h):
    x, y, a, b = coords
    if min(x, y) < 0 or min(a, b) <= 0 or x + a > 1.001 or y + b > 1.001:
        raise ValueError("invalid xywh")
    return (
        slice(int(y * h), max(int(y * h) + 1, round((y + b) * h))),
        slice(int(x * w), max(int(x * w) + 1, round((x + a) * w))),
    )


def ffmpeg_binary():
    import shutil
    if shutil.which("ffmpeg"):
        return "ffmpeg"
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def probe(path):
    import shutil
    if not shutil.which("ffprobe"):
        import imageio_ffmpeg
        reader = imageio_ffmpeg.read_frames(str(path))
        try:
            meta = next(reader)
            return (*meta["size"], meta["fps"], meta["duration"])
        finally:
            reader.close()
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,avg_frame_rate:format=duration",
        "-of",
        "json",
        str(path),
    ]
    info = json.loads(subprocess.check_output(cmd))
    stream = info["streams"][0]
    a, b = map(float, stream["avg_frame_rate"].split("/"))
    return stream["width"], stream["height"], a / max(b, 1), float(info["format"]["duration"])


def scan(path, out=None, options=None):
    cfg = options or {}
    srcW, srcH, fps, duration = probe(path)
    rate = min(fps or 30, cfg.get("rate", 60))
    w = 192
    h = round(w * srcH / srcW)
    start, end = cfg.get("window", [0, duration])
    if not 0 <= start < end <= duration + 0.03:
        raise ValueError("window outside clip")
    cmd = [
        ffmpeg_binary(),
        "-v",
        "error",
        "-ss",
        str(start),
        "-i",
        str(path),
        "-t",
        str(end - start),
        "-an",
        "-vf",
        f"fps={rate},scale={w}:{h}:flags=area,format=rgb24",
        "-f",
        "rawvideo",
        "-",
    ]
    mask = np.ones((h, w), bool)
    for m in cfg.get("masks", []):
        mask[box(m, w, h)] = False
    if not mask.any():
        raise ValueError("empty frame mask")
    pixels = mask.sum()
    points = cfg.get("tracks", {})
    tracks = {}
    from motion_study import movement

    flow = []
    prev = None
    timeline = []
    smalls = []
    colors = []
    samples = []
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as p:
        while True:
            b = p.stdout.read(w * h * 3)
            if not b:
                break
            rgb = np.frombuffer(b, np.uint8).reshape(h, w, 3)
            lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
            lum[~mask] = 0
            mx = rgb.max(2)
            bright = (mx > 221) & mask
            diff = np.abs(lum - prev) if prev is not None else lum * 0
            t = start + len(timeline) / rate
            for key, rect in points.items():
                if key not in tracks:
                    roi = box(rect, w, h)
                    tracks[key] = [roi, lum[roi].copy(), []]
                (ys, xs), patch, log = tracks[key]
                if log:
                    from scipy.signal import fftconvolve

                    ph, pw = patch.shape
                    a = max(0, ys.start - 10)
                    c = max(0, xs.start - 10)
                    zone = lum[a : ys.stop + 10, c : xs.stop + 10]
                    diff2 = (
                        fftconvolve(zone**2, np.ones(patch.shape), "valid")
                        - 2 * fftconvolve(zone, patch[::-1, ::-1], "valid")
                        + (patch**2).sum()
                    )
                    y, x = np.unravel_index(np.argmin(diff2), diff2.shape)
                    loss = math.sqrt(max(0, float(diff2.min()) / patch.size))
                    if loss < 52:
                        ys = slice(a + y, a + y + ph)
                        xs = slice(c + x, c + x + pw)
                        tracks[key][0] = (ys, xs)
                    tracks[key][1] = patch if loss > 22 else 0.92 * patch + 0.08 * lum[ys, xs]
                    conf = round(max(0, 1 - loss / 52), 3)
                else:
                    conf = log[-1][-1] if log else 1
                log.append(
                    [
                        round(t, 4),
                        round((xs.start + xs.stop) / 2 / w, 4),
                        round((ys.start + ys.stop) / 2 / h, 4),
                        conf,
                    ]
                )
            weight = (lum - 120).clip(min=0) + diff * 0.6
            y, x = np.nonzero(weight > 4)
            center = (
                [float(np.average(v, weights=weight[y, x])) for v in [x / w, y / h]] if x.size else [0.5, 0.5]
            )
            timeline.append(
                [
                    round(t, 4),
                    round(float(diff.sum() / pixels), 3),
                    round(float(bright.sum() / pixels), 5),
                    *[round(v, 4) for v in center],
                ]
            )
            if (len(timeline) - 1) % max(1, int(rate // 5)) == 0:
                smalls.append(lum[::8, ::8].astype(np.uint8))
                samples.append(len(timeline) - 1)
                colors.extend(rgb[bright | ((mx > 100) & mask)][::31].tolist()[:300])
            flow.append(movement(prev, lum, mask, t))
            prev = lum
        if p.wait():
            raise ValueError("ffmpeg could not decode the input")
    if len(timeline) < 2:
        raise ValueError("clip is too short")
    tt, mot, light, _, _ = np.array(timeline).T
    smooth = gaussian_filter(light, sigma=max(0.5, 0.04 * rate))
    peaks = find_peaks(
        smooth, distance=max(1, int(rate * 0.45)), prominence=max(0.003, np.ptp(light) * 0.06)
    )[0].tolist()
    if light.max() > 0.001:
        peaks.append(int(light.argmax()))
    cuts = find_peaks(mot, distance=max(1, int(rate * 0.38)), height=max(np.median(mot) * 6, 12))[0]
    events = sorted(set(peaks), key=lambda j: -light[j])[:10]
    repeats = []
    if len(smalls) > 15:
        mats = np.array(smalls, dtype=np.float32)
        for j in range(10, len(samples) - 2):
            errs = np.mean(abs(mats[: j - 9] - mats[j]), axis=(1, 2))
            m = int(errs.argmin())
            if (
                float(np.mean(abs(mats[m : m + 3] - mats[j : j + 3]))) < 6
                and np.mean(abs(mats[m] - mats[j - 3])) > 9
            ):
                repeats.append([float(tt[samples[m]]), float(tt[samples[j]])])
    selection = set(np.linspace(0, len(tt) - 1, 7).astype(int)) | set(events) | set(cuts[:5])
    palette = []
    if colors:
        colors = np.array(colors)
        hist = np.histogramdd(colors, bins=8, range=[[0, 256]] * 3)[0]
        for j in np.argsort(-hist.ravel())[:6]:
            if hist.ravel()[j]:
                palette.append("".join(f"{16 + 32 * i:02x}" for i in np.unravel_index(j, hist.shape)))
    swatch = np.array(colors if len(colors) else [[0, 0, 0]])
    mean = swatch.mean(axis=0)
    style = (
        "elemental-fire"
        if mean[0] > 1.35 * mean[2]
        else "cool-magic"
        if mean[2] > 1.35 * mean[0]
        else "luminous"
        if light.max() > 0.18
        else "muted"
    )
    record = dict(
        file=Path(path).name,
        sourceFPS=fps,
        sampleFPS=rate,
        duration=duration,
        window=[start, end],
        palette=palette,
        styleHint=style,
        masks=cfg.get("masks", []),
        peakTimes=sorted(float(tt[i]) for i in events),
        cutOrFlashCandidates=tt[cuts].tolist(),
        possibleRepeats=repeats[:12],
        times=[float(tt[i]) for i in sorted(selection)],
        tracks={k: v[-1] for k, v in tracks.items()},
        columns=["time", "meanMotion", "brightFraction", "focusX", "focusY"],
        timeline=timeline,
        flow=flow,
        flowColumns="seconds cameraX cameraY centreX centreY changedArea width height verticalFlow rotation".split(),
    )
    if out:
        out = Path(out)
        out.mkdir(exist_ok=False, parents=True)
        (out / "analysis.json").write_text(json.dumps(record), encoding="utf8")
        view = Image.new("RGB", (w * 4, (h + 19) * math.ceil(len(selection) / 4)), "#151922")
        draw = ImageDraw.Draw(view)
        for j, i in enumerate(sorted(selection)):
            fr = subprocess.check_output(
                [
                    ffmpeg_binary(),
                    "-v",
                    "error",
                    "-ss",
                    str(max(0, min(tt[i], duration - 1.2 / (fps or 30)))),
                    "-i",
                    str(path),
                    "-frames:v",
                    "1",
                    "-vf",
                    f"scale={w}:{h},format=rgb24",
                    "-f",
                    "rawvideo",
                    "-",
                ]
            )
            if not fr:
                continue
            x = j % 4 * w
            y = j // 4 * (h + 19)
            view.paste(Image.frombytes("RGB", (w, h), fr), (x, y))
            draw.text((x + 4, y + h + 2), f"{tt[i]:.3f}s", fill="white")
        view.save(out / "timeline.jpg", quality=93)
    return record
