"""Offline film measurements. Coordinates in decoded image fractions, times in seconds.
No source image is used as rendered geometry. See knowledge/replication.md.
"""

import sys, os, json, hashlib, subprocess, math, shutil, tempfile
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import median_filter
from analysis import box, probe
from compiler import write, validate, compile_spec, PROFILES
import vault, components

try:
    import cv2 as cv
except ImportError:
    sys.path.append(
        str(
            Path.home()
            / ".codex/skill-resources"
            / ("kyronix-video-py%d%d" % sys.version_info[:2])
        )
    )
    import cv2 as cv
cv.setNumThreads(3)
EVIDENCE_FORMAT = "3.0.0"  # Keep raw frame caches valid across recipe-only changes.


def read(file):
    return json.loads(Path(file).read_text(encoding="utf-8-sig"))


def digest(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def times(file):
    raw = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "frame=best_effort_timestamp_time",
            "-of",
            "csv=p=0",
            str(file),
        ]
    )
    ts = np.array(
        [
            float(s.split(b",")[0])
            for s in raw.splitlines()
            if s and s.split(b",")[0] not in (b"", b"N/A")
        ]
    )
    if not len(ts):
        raise ValueError("No usable presentation times")
    return ts - ts[0]


def frames(file):
    cap = cv.VideoCapture(str(file))
    try:
        if not cap.isOpened():
            raise ValueError("Cannot decode " + str(file))
        while True:
            ok, img = cap.read()
            if not ok:
                break
            yield img
    finally:
        cap.release()


def xywh(a):
    y, x = np.where(a)
    h, w = a.shape
    if not len(x):
        return [0.0] * 4
    l, r = np.percentile(x, [1, 99])
    t, b = np.percentile(y, [1, 99])
    return [
        round(float(q), 5)
        for q in ((l + r) / 2 / w, (t + b) / 2 / h, (r - l + 1) / w, (b - t + 1) / h)
    ]


def mask_for(shape, cfg, t):
    h, w = shape
    valid = np.zeros(shape, np.uint8)
    valid[box(cfg.get("roi", [0, 0, 1, 1]), w, h)] = 1
    for r in cfg.get("masks", []):
        valid[box(r, w, h)] = 0
    for region in cfg.get("occlusions", []):
        if region["start"] <= t < region["end"]:
            valid[box(region["rect"], w, h)] = 0
    if not valid.any():
        raise ValueError("no valid region")
    return valid


def register(prev, gray, valid):
    ident = np.eye(2, 3, dtype=np.float32)
    if prev is None:
        return ident, 0.0
    pts = cv.goodFeaturesToTrack(prev, 170, 0.015, 6, mask=valid)
    if pts is None or len(pts) < 9:
        return ident, 0.0
    q, st, err = cv.calcOpticalFlowPyrLK(
        prev, gray, pts, None, winSize=(13, 13), maxLevel=2
    )
    ok = (st.flatten() > 0) & (err.flatten() < 22)
    if sum(ok) < 8:
        return ident, 0.0
    m, inliers = cv.estimateAffinePartial2D(pts[ok], q[ok], ransacReprojThreshold=1.5)
    if m is None or not 0.86 < np.hypot(*m[0, :2]) < 1.16 or inliers.mean() < 0.43:
        return ident, 0.0
    return m, round(float(inliers.mean()), 3)


def separate(img, bg, valid, cfg):
    gray = cv.cvtColor(img, cv.COLOR_BGR2GRAY)
    change = cv.absdiff(img, bg).max(2)
    dx = gray.astype("int16") - cv.cvtColor(bg, cv.COLOR_BGR2GRAY)
    if "keyRGB" in cfg:
        rgb = np.array(list(bytes.fromhex(cfg["keyRGB"]))[::-1], float)
        rgb /= max(1, rgb.max())
        main = img[:, :, rgb.argmax()].astype("float32")
        chroma = np.max(img.astype("float32") - main[:, :, None] * rgb, axis=2)
        sat = (main > cfg.get("floor", 52)) & (chroma < main * 0.69)
        pure = (main > cfg.get("hot", 195)) & (img.min(2) > cfg.get("white", 100))
        fg = (sat | pure) & (valid > 0)
        core = (pure | (sat & (main > 222))) & fg
    else:
        fg = (change > cfg.get("delta", 38)) & (valid > 0)
        core = ((dx > 65) | (dx < -58) | ((change > 85) & (gray > 100))) & fg
    shadow = (dx < -39) & (valid > 0)
    return fg, core, shadow, gray


def components_of(core):
    h, w = core.shape
    n, lab, stats, centers = cv.connectedComponentsWithStats(core.astype("uint8"))
    small = []
    large = []
    circles = []
    for k in (1 + np.argsort(-stats[1:, 4]))[:600]:
        x, y, a, b, size = map(int, stats[k])
        if size < max(4, w * h * 0.000085):
            small.append(
                [
                    round(v, 5)
                    for v in (
                        float(centers[k, 0] / w),
                        float(centers[k, 1] / h),
                        float(size / (w * h)),
                    )
                ]
            )
        elif size > max(3, w * h * 0.00013):
            pts = cv.findNonZero((lab[y : y + b, x : x + a] == k).astype("uint8"))
            (cx, cy), (sx, sy), ang = cv.minAreaRect(pts)
            if sy > sx:
                sx, sy, ang = sy, sx, ang + 90
            large.append(
                [
                    round(float(v), 5)
                    for v in (
                        (cx + x) / w,
                        (cy + y) / h,
                        sx / w,
                        sy / w,
                        ang % 180,
                        size / (a * b),
                    )
                ]
            )
            if 0.64 < a / b < 1.5 and a > w * 0.032 and size / (a * b) < 0.67:
                circles.append([(cx + x) / w, (cy + y) / h, (a + b) / (4 * w)])
    return small[:240], large[:12], circles[:5]


def measure(img, bg, prev, valid, cfg, t):
    fg, core, shadow, gray = separate(img, bg, valid, cfg)
    h, w = fg.shape
    small, large, circles = components_of(core)
    mot = float(np.mean(cv.absdiff(gray, prev)[valid > 0])) if prev is not None else 0
    peaks = (gray > 213) & (valid > 0)
    color = (
        np.percentile(img[fg][:, ::-1], 60, axis=0).astype(int).tolist()
        if fg.any()
        else [0, 0, 0]
    )
    center = xywh(core) if core.sum() > 5 else xywh(fg)
    line = any(a[2] > max(a[3] * 5, 0.04) for a in large)
    cls = []
    if line:
        cls.append("streak_or_edge")
    if circles:
        cls.append("ring")
    if len(small) > 3:
        cls.append("flecks")
    if shadow.mean() > 0.005:
        cls.append("shadow")
    if (fg & ~core).mean() > 0.03:
        cls.append("haze_or_solid")
    if peaks.mean() > 0.28 or mot > 44:
        cls.append("flash_or_cut")
    if not cls and fg.mean() > 0.02:
        cls.append("body")
    return (
        dict(
            t=round(float(t), 6),
            bbox=center,
            area=round(float(fg.mean()), 6),
            core=round(float(core.mean()), 6),
            dark=round(float(shadow.mean()), 6),
            white=round(float(peaks.mean()), 6),
            motion=round(mot, 3),
            color=color,
            roles=cls,
            strokes=large,
            circles=circles,
            points=small,
        ),
        core,
        fg,
        shadow,
    )


def follow(rows):
    tracks = []
    active = []
    for r in rows:
        pts = r["points"]
        seen = set()
        new = []
        if active and pts:
            tree = cKDTree(np.asarray(pts)[:, :2])
            for k in active:
                sample = tracks[k][-1]
                q = np.array(sample[1:3])
                if len(tracks[k]) > 1:
                    q += q - np.array(tracks[k][-2][1:3])
                dist, idx = tree.query(q)
                if dist < 0.045 and idx not in seen:
                    tracks[k].append([r["t"], *pts[idx]])
                    seen.add(idx)
                    new.append(k)
        for idx, p in enumerate(pts):
            if idx not in seen:
                new.append(len(tracks))
                tracks.append([[r["t"], *p]])
        active = new
    keep = [p for p in tracks if len(p) > 2]
    metrics = []
    for track in keep:
        data = np.array(track)
        dt = np.diff(data[:, 0])
        if min(dt) <= 0:
            continue
        v = np.diff(data[:, 1:3], axis=0) / dt[:, None]
        acc = np.diff(v, axis=0) / dt[1:, None]
        metrics.append(
            dict(
                start=track[0][0],
                end=track[-1][0],
                lifetime=round(track[-1][0] - track[0][0], 5),
                speed=round(float(np.median(np.linalg.norm(v, axis=1))), 4),
                acceleration=np.median(acc, axis=0).round(4).tolist(),
                path=track,
            )
        )
    return metrics


def schedule(rows, fps):
    n = len(rows)
    motion = np.array([q["motion"] for q in rows])
    area = np.array([q["core"] for q in rows])
    impulse = np.r_[0, abs(np.diff(area))]
    fast = (motion > max(8, np.percentile(motion, 85))) | (
        impulse > max(0.006, np.percentile(impulse, 90))
    )
    fast = cv.dilate(
        fast.astype("uint8").reshape(-1, 1), np.ones((5, 1), np.uint8)
    ).ravel()
    selected = []
    nextT = -1
    for i, r in enumerate(rows):
        hz = (
            fps
            if fast[i] or "flash_or_cut" in r["roles"]
            else 30
            if r["motion"] > 3
            else 15
            if r["core"] > 0.0003
            else 5
        )
        if hz >= fps or r["t"] >= nextT - 1e-5 or i == n - 1:
            selected.append(i)
            nextT = r["t"] + 1 / hz
    return selected


def chapter(rows, fps):
    cuts = [i for i, r in enumerate(rows) if r["motion"] > 48 and i > 1]
    flash = [i for i in cuts if i < len(rows) - 1 and rows[i + 1]["motion"] > 37]
    active = np.array(
        [r["core"] > 0.0005 or len(r["strokes"]) > 0 for r in rows], np.uint8
    )
    active = cv.morphologyEx(
        active[:, None], cv.MORPH_CLOSE, np.ones((max(1, int(0.16 * fps)), 1), np.uint8)
    )[:, 0]
    ed = np.diff(np.r_[0, active, 0])
    intervals = [
        (int(i), int(j))
        for i, j in zip(np.where(ed == 1)[0], np.where(ed == -1)[0])
        if j - i >= 2
    ]
    return dict(active=intervals, cuts=cuts, impactCandidates=flash)


def tile(images, cols=4):
    h, w = images[0].shape[:2]
    canvas = np.zeros((math.ceil(len(images) / cols) * (h + 23), w * cols, 3), np.uint8)
    for i, im in enumerate(images):
        x = (i % cols) * w
        y = (i // cols) * (h + 23)
        canvas[y : y + h, x : x + w] = im
    return canvas


def study(file, out, cfg, exact=False, cache=None):
    file = Path(file)
    out = Path(out)
    w, h, fps, duration = probe(file)
    target = cfg.get("width", 576 if exact else 384)
    if not 128 <= target <= 1280:
        raise ValueError("study width 128..1280")
    key = hashlib.sha256(
        (digest(file) + EVIDENCE_FORMAT + json.dumps([cfg, exact], sort_keys=True)).encode()
    ).hexdigest()
    cached = Path(cache) / key if cache else None
    if (
        cached
        and (cached / "complete.json").is_file()
        and all(
            (cached / p).is_file()
            for p in ("timeline.json", "study.json", "particles.json", "frames.jpg")
        )
    ):
        shutil.copytree(cached, out)
        return read(out / "study.json")
    out.mkdir(parents=True, exist_ok=False)
    ts = times(file)
    start, end = cfg.get("window", [0, duration])
    if not 0 <= start < end <= duration + 0.05:
        raise ValueError("bad window")
    indices = np.where((ts >= start) & (ts < end))[0]
    if len(indices) < 2:
        raise ValueError("window too short")
    wid = target
    hei = round(target * h / w)
    prev = bg = None
    rows = []
    proxies = []
    anchors = {}
    tracks = cfg.get("tracks", {})
    replay = []
    thumbs = []
    for idx, frame in enumerate(frames(file)):
        if idx < indices[0]:
            continue
        if idx > indices[-1]:
            break
        t = float(ts[idx] - start)
        img = cv.resize(frame, (wid, hei), interpolation=cv.INTER_AREA)
        gray = cv.cvtColor(img, cv.COLOR_BGR2GRAY)
        valid = mask_for((hei, wid), cfg, t)
        if prev is None:
            bg = img.copy()
            for name, rect in tracks.items():
                ys, xs = box(rect, wid, hei)
                anchors[name] = [gray[ys, xs].copy(), xs.start, ys.start]
        mat, conf = register(prev, gray, valid)
        if conf > 0:
            bg = cv.warpAffine(bg, mat, (wid, hei), borderMode=cv.BORDER_REPLICATE)
            prev = cv.warpAffine(prev, mat, (wid, hei), borderMode=cv.BORDER_REPLICATE)
        row, core, fg, dark = measure(img, bg, prev, valid, cfg, t)
        row.update(
            frame=int(idx), camera=mat.round(5).tolist(), confidence=conf, tracks={}
        )
        for name, entry in anchors.items():
            patch, x, y = entry
            ph, pw = patch.shape
            xi = max(0, x - 20)
            yi = max(0, y - 20)
            zone = gray[yi : y + ph + 20, xi : x + pw + 20]
            _, confidence, _, (xx, yy) = cv.minMaxLoc(
                cv.matchTemplate(zone, patch, cv.TM_CCOEFF_NORMED)
            )
            if confidence > 0.5:
                entry[1:] = [xx + xi, yy + yi]
            row["tracks"][name] = [
                round((entry[1] + pw * 0.5) / wid, 5),
                round((entry[2] + ph * 0.5) / hei, 5),
                round(confidence, 3),
            ]
        rows.append(row)
        if len(rows) % max(1, round(fps / 5)) == 1 or fps < 8:
            stamp = cv.resize(gray, (24, 14)).astype("float32")
            if len(thumbs) > 10 and stamp.std() > 15:
                diff = np.mean(
                    np.abs(np.stack([v[1] for v in thumbs[-260:-8]]) - stamp),
                    axis=(1, 2),
                )
                if min(diff) < 4 and np.mean(abs(thumbs[-1][1] - stamp)) > 4:
                    replay.append([thumbs[-260:-8][int(diff.argmin())][0], idx])
            thumbs.append([idx, stamp])
        if len(rows) % max(1, math.ceil(len(indices) / 32)) == 1 or len(indices) <= 32:
            show = cv.resize(img, (320, round(320 * h / w)))
            cv.putText(
                show,
                "F%d %.3fs" % (idx, t),
                (5, 16),
                0,
                0.43,
                (90, 255, 210),
                1,
                cv.LINE_AA,
            )
            proxies.append(show)
        if row["motion"] > 65 and cfg.get("resetAtCuts") and not row["white"] > 0.35:
            bg = img.copy()
        prev = gray
    if len(rows) != len(indices):
        raise ValueError("incomplete decode, check input")
    pick = schedule(rows, fps)
    phases = chapter(rows, fps)
    stats = follow(rows)
    # A second sequential pass retains true source resolution for detail measurements.
    priority = set(pick)
    crops = set(
        sorted(
            priority,
            key=lambda i: rows[i]["motion"] + rows[i]["white"] * 20,
            reverse=True,
        )[:6]
    )
    crops.update(int(v) for v in np.linspace(0, len(rows) - 1, 8))
    priority.update(crops)
    details = out / "detail"
    details.mkdir()
    boards = []
    for idx, img in enumerate(frames(file)):
        i = idx - int(indices[0])
        if i >= len(rows):
            break
        if i not in priority:
            continue
        r = rows[i]
        cx, cy, bw, bh = r["bbox"]
        if bw <= 0:
            cx, cy, bw, bh = 0.5, 0.5, 1, 1
        x0 = max(0, int((cx - bw * 0.62) * w))
        x1 = min(w, int((cx + bw * 0.62) * w) + 2)
        y0 = max(0, int((cy - bh * 0.62) * h))
        y1 = min(h, int((cy + bh * 0.62) * h) + 2)
        roi = img[y0:y1, x0:x1]
        valid = mask_for((h, w), cfg, r["t"])[y0:y1, x0:x1]
        lum = cv.cvtColor(roi, cv.COLOR_BGR2GRAY)
        lum[valid == 0] = 0
        edges = cv.Canny(lum, 60, 142)
        local = lum.astype("float32") - cv.GaussianBlur(lum, (9, 9), 2)
        r["detail"] = dict(
            rect=[x0, y0, x1, y1],
            edges=round(float(edges.mean() / 255), 6),
            brightPins=int(((local > 42) & (lum > 148)).sum()),
            inkPins=int((local < -44).sum()),
        )
        if i in crops:
            cv.imwrite(str(details / ("frame%06d.png" % idx)), roi)
            band = np.zeros_like(roi)
            band[:, :, 1] = edges
            band[local > 42] = (0, 200, 255)
            band[local < -44] = (245, 135, 65)
            boards.append(cv.resize(band, (280, 140)))
    cv.imwrite(str(out / "frames.jpg"), tile(proxies))
    cv.imwrite(str(out / "edges.png"), tile(boards))
    write(out / "timeline.json", rows)
    write(
        out / "particles.json",
        dict(
            tracks=stats,
            units="Projected frame fractions and seconds. Connected dots can split, merge or be scene features. Lifetime is observed visibility.",
            peakCount=max(len(r["points"]) for r in rows),
        ),
    )
    from collections import Counter

    votes = Counter(k for r in rows for k in r["roles"])
    info = dict(
        file=file.name,
        sha256=digest(file),
        window=[start, end],
        duration=end - start,
        fps=fps,
        size=[w, h],
        frames=len(rows),
        detailFrames=len(priority),
        detailIndices=sorted(priority),
        possibleReplays=replay[:20],
        phases=phases,
        roles=dict(votes),
        tracks=len(stats),
        cacheKey=key,
        limitations=[
            "Foreground, role and depth estimates require visual confirmation.",
            "Frame indices in events are zero-based within the window. Strokes may be moving meshes, beams or trails.",
        ],
    )
    write(out / "study.json", info)
    write(out / "complete.json", dict(version=EVIDENCE_FORMAT))
    if cached and not cached.exists():
        cached.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=cached.parent) as temp:
            copy = Path(temp) / "study"
            shutil.copytree(out, copy)
            if not cached.exists():
                copy.rename(cached)
    return info


def apply_evidence(src, info, rows, cfg, out):
    """Bind reviewed evidence to a mesh, a burst, or a hand-traced impact drawing."""
    from design import key
    from arsenal import Solid
    from rift_gate import pipe

    scale = cfg.get("screenStuds", 30)
    aspect = info["size"][1] / info["size"][0]
    measured = []

    def local(x, y, d, center):
        return [(x - center[0]) * scale, (center[1] - y) * scale * aspect, d]

    for item in cfg.get("bindings", []):
        layer = next(l for l in src["layers"] if l["id"] == item["layer"])
        t0, t1 = item.get("interval", [0, info["duration"]])
        valid = [
            z
            for z in rows
            if t0 <= z["t"] <= t1
            and not any(a <= z["t"] < b for a, b in cfg.get("ignore", []))
        ]
        if not valid:
            raise ValueError("No evidence for " + layer["id"])
        if layer["kind"] == "particles":
            # Do not infer every bright dot is a separate particle. Fit visible tracks only.
            paths = read(out / "particles.json")["tracks"]
            subset = [p for p in paths if t0 <= p["start"] <= t1 and p["speed"] > 0.002]
            if not subset:
                raise ValueError("No sustained moving specks in requested interval")
            speed = [q["speed"] * scale for q in subset]
            lifetime = [q["lifetime"] for q in subset]
            layer.update(
                count=int(
                    np.clip(
                        np.percentile([len(q["points"]) for q in valid], 90), 1, 500
                    )
                ),
                speedMin=float(np.percentile(speed, 15)),
                speed=float(np.percentile(speed, 90)),
                lifetimeMin=float(np.percentile(lifetime, 20)),
                lifetime=float(np.percentile(lifetime, 90)),
            )
        elif layer["kind"] == "mesh":
            keys = []
            center = item.get("center", [0.5, 0.5])
            if item.get("follow") and not item.get("relativeTo"):
                raise ValueError(
                    "Object motion needs a tracked world anchor relativeTo"
                )
            for row in valid:
                cx, cy, w, h = row["bbox"]
                if w <= 0 or h <= 0:
                    continue
                pos = list(item.get("origin", [0, 3, 0]))
                if item.get("follow"):
                    x, y, good = row["tracks"][item["follow"]]
                    a, b, stable = row["tracks"][item["relativeTo"]]
                    if min(good, stable) < 0.55:
                        continue
                    pos = (
                        np.asarray(pos) + local(x, y, item.get("depth", 0), [a, b])
                    ).tolist()
                angle = item.get("angle", 0)
                if item.get("stroke") and row["strokes"]:
                    _, _, w, th, axis, _ = row["strokes"][0]
                    h = max(th, 0.001) / aspect
                    angle = 180 - axis
                    if keys:
                        angle += 180 * round((keys[-1][2][2] - angle) / 180)
                width, height = item.get("meshSpan", [2, 2])
                size = [
                    max(0.001, w * scale / width),
                    max(0.001, h * aspect * scale / height),
                    item.get("thickness", 1),
                ]
                keys.append(key(row["t"], pos, [0, 0, angle], size, 1))
            if len(keys) < 2:
                raise ValueError("Insufficient confident motion samples")
            layer["keys"] = keys
        else:
            raise ValueError("Bind a mesh or emitter")
        measured.append(layer["id"])
    for item in cfg.get("impactArt", []):
        # Pressure samples are normalized original drawing coordinates. Time is a native frame range.
        first, last = item["frames"]
        if not 0 <= first <= last < len(rows):
            raise ValueError("Invalid drawing frame span")
        t0 = rows[first]["t"]
        t1 = rows[last + 1]["t"] if last + 1 < len(rows) else info["duration"]
        obj = Solid()
        for line in item["lines"]:
            if len(line) < 2:
                raise ValueError("Stroke needs two points")
            pipe(
                obj,
                [
                    (
                        *local(
                            x, y, item.get("depth", 0), item.get("center", [0.5, 0.5])
                        ),
                        max(0.002, pressure * scale),
                    )
                    for x, y, pressure in line
                ],
                5,
            )
        n = item["id"]
        src["meshes"][n] = obj.json()
        src["layers"].append(
            dict(
                id=n,
                kind="mesh",
                mesh=n,
                essential=True,
                color=item.get("color", "fff4e6"),
                power=item.get("power", 3),
                keys=[
                    key(t0, item.get("origin", [0, 3, 0])),
                    key(t1 - 0.00002, item.get("origin", [0, 3, 0])),
                ],
            )
        )
        measured.append(n)
    if measured:
        src["evidenceLayers"] = measured
