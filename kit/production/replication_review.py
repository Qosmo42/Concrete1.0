"""Time-aligned comparisons of independently built FX. Reference translation is review-only."""

import subprocess
import numpy as np
from reconstruction import (
    cv,
    probe,
    times,
    frames,
    separate,
    mask_for,
    xywh,
    components_of,
    write,
    read,
    digest,
    register,
)

WEIGHTS = dict(
    silhouette=20,
    motion=20,
    timing=15,
    particles=12,
    palette=10,
    light=8,
    secondary=5,
    ground=5,
    impact=5,
)


def score(a, b, tol=0.001):
    return float(min(a + tol, b + tol) / max(a + tol, b + tol))


def center(cfg, t):
    pts = cfg.get("centres", [])
    if not pts:
        return 0.5, 0.5
    ts, x, y = zip(*pts)
    return np.interp(t, ts, x), np.interp(t, ts, y)


def features(img, base, mask, cfg, x, y):
    h, w = mask.shape
    fg, core, shade, gray = separate(img, base, mask, cfg)
    core = cv.warpAffine(
        core.astype("uint8"),
        np.float32([[1, 0, w * (0.5 - x)], [0, 1, h * (0.5 - y)]]),
        (w, h),
    )
    pts, lines, rings = components_of(core)
    bx, by, bw, bh = xywh(core)
    light = (gray > 195) & fg
    col = img[fg].mean(0) if fg.any() else np.zeros(3)
    return dict(
        width=bw,
        height=bh,
        centerX=bx,
        centerY=by,
        coverage=float(fg.mean()),
        ink=float(shade.mean()),
        highlights=float(light.mean()),
        bits=len(pts),
        brightness=float(gray[fg].mean() / 255) if fg.any() else 0,
        ground=float(fg[int(0.68 * h) :].mean()),
        secondary=float((fg & (gray < 140)).mean()),
        energy=float(core.mean()),
        color=col.tolist(),
    ), core


def compare(a, cfg):
    out = a.out
    if not 1 <= a.fps <= 120:
        raise ValueError("fps 1..120")
    W, H, rate, d = probe(a.video)
    ts = times(a.video)
    rs = times(a.render)
    start, end = cfg.get("window", [0, d])
    duration = end - start
    fps = min(a.fps, round(rate), round(probe(a.render)[2]))
    if len(rs) < 2 or fps <= 0 or duration <= 0:
        raise ValueError("Empty interval")
    if abs(rs[-1] - duration) > max(0.24, 2 / fps):
        raise ValueError("Match the effect window and render duration")
    beats = cfg.get("beats") or {
        f"Phase{i + 1}": [i * duration / 5, (i + 1) * duration / 5] for i in range(5)
    }
    if set(a.lock) - beats.keys():
        raise ValueError("Unknown lock")
    w = 544
    h = round(w * H / W / 2) * 2
    out.mkdir(parents=True)
    streams = [iter(frames(x)) for x in [a.video, a.render]]
    current = [None, None]
    idx = [-1, -1]
    base = [None, None]
    previous = None

    def get(j, t):
        values = [ts, rs][j]
        target = int(np.argmin(abs(values - t)))
        while idx[j] < target:
            current[j] = next(streams[j])
            idx[j] += 1
        return cv.resize(current[j], (w, h), interpolation=cv.INTER_AREA)

    def encoder(name, count):
        return subprocess.Popen(
            [
                "ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "bgr24",
                "-s",
                f"{w * count}x{h + 30}",
                "-r",
                str(fps),
                "-i",
                "-",
                "-an",
                "-vcodec",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "16",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(out / name),
            ],
            stdin=subprocess.PIPE,
        )

    def label(img, title):
        v = cv.copyMakeBorder(img, 30, 0, 0, 0, cv.BORDER_CONSTANT, value=(26, 16, 12))
        cv.putText(v, title, (13, 20), 0, 0.47, (228, 218, 209), 1, cv.LINE_AA)
        return v

    report = []
    pictures = []
    last = [None, None]
    movie = encoder("compare.mp4", 2)
    diff = encoder("diagnostics.mp4", 2)
    try:
        for i in range(round(duration * fps)):
            t = i / fps
            im = get(0, start + t)
            render = get(1, t)
            left = label(im, "SOURCE    %.3fs" % t)
            skip = any(l <= t < r for l, r in cfg.get("ignore", []))
            pair = np.hstack(
                [
                    left,
                    label(
                        render,
                        "FIXED VIEW    "
                        + ("Excluded from scoring" if skip else "%.3fs" % t),
                    ),
                ]
            )
            movie.stdin.write(pair.tobytes())
            if skip:
                previous = None
                diff.stdin.write(
                    label(
                        np.zeros((h, w * 2, 3), np.uint8),
                        "No comparable reference view",
                    ).tobytes()
                )
                continue
            pos = center(cfg, t)
            f = []
            m = []
            for j, img in enumerate([im, render]):
                local = (
                    cfg
                    if not j
                    else {
                        **cfg,
                        "roi": [0, 0, 1, 1],
                        "masks": [],
                        "occlusions": [],
                        **cfg.get("renderMask", {}),
                    }
                )
                mask = mask_for((h, w), local, t)
                gray = cv.cvtColor(img, cv.COLOR_BGR2GRAY)
                if base[j] is None:
                    base[j] = img.copy()
                elif not j and "keyRGB" not in local:
                    mat, conf = register(last[j], gray, mask)
                    if conf:
                        base[j] = cv.warpAffine(
                            base[j], mat, (w, h), borderMode=cv.BORDER_REPLICATE
                        )
                last[j] = gray
                x, y = pos if not j else cfg.get("renderCenter", [0.5, 0.5])
                z, bit = features(img, base[j], mask, local, x, y)
                f.append(z)
                m.append(bit)
            p, q = f
            mix = np.dstack([m[1], m[1], m[0]]) * 255
            heat = cv.applyColorMap(
                cv.absdiff(*[cv.GaussianBlur(x * 255, (11, 11), 2) for x in m]),
                cv.COLORMAP_INFERNO,
            )
            diff.stdin.write(
                np.hstack(
                    [
                        label(mix, "Source red   /   Render cyan   /   Both white"),
                        label(heat, "Core difference   %.3fs" % t),
                    ]
                ).tobytes()
            )
            if (
                min(
                    abs(t - k)
                    for k in cfg.get(
                        "reviewTimes", [(l + r) * 0.5 for l, r in beats.values()]
                    )
                )
                <= 0.49 / fps
            ):
                pictures.append(pair)
            inside = lambda z: z["energy"] > 0.0005
            if (
                not inside(p)
                and not inside(q)
                and max(p["coverage"], q["coverage"]) < 0.005
            ):
                continue

            def metric(k, tol):
                return score(p[k], q[k], tol)

            union = np.maximum(*m).sum()
            overlap = float(np.minimum(*m).sum() / union) if union else 0.0
            move = None
            if previous is not None:
                delta = [
                    np.array(
                        [x[k] - y[k] for k in ("width", "height", "centerX", "centerY")]
                    )
                    for x, y in zip(f, previous)
                ]
                move = float(np.exp(-np.linalg.norm(delta[0] - delta[1]) / 0.093))
            previous = f
            metrics = dict(
                silhouette=(
                    overlap * 2 + metric("width", 0.01) + metric("height", 0.01)
                )
                / 4,
                motion=move,
                timing=float(inside(p) == inside(q)) * metric("energy", 0.003),
                particles=metric("bits", 4),
                palette=float(
                    1 - np.mean(abs(np.array(p["color"]) - q["color"])) / 255
                ),
                light=(metric("highlights", 0.002) + metric("brightness", 0.1)) / 2,
                secondary=metric("secondary", 0.013),
                ground=metric("ground", 0.018),
                impact=metric("highlights", 0.001),
            )
            report.append(
                dict(
                    t=t,
                    sourceFrame=idx[0],
                    renderFrame=idx[1],
                    metrics=metrics,
                    reference=p,
                    render=q,
                )
            )
    finally:
        for proc in (movie, diff):
            proc.stdin.close()
            if proc.wait():
                raise ValueError("encoding failed")
    if not report:
        raise ValueError("No measurable effect. Inspect masks and ranges.")
    if pictures:
        cv.imwrite(str(out / "board.jpg"), np.vstack(pictures[:16]))
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(out / "compare.mp4"),
            "-vf",
            "setpts=4*PTS",
            "-r",
            str(fps),
            "-preset",
            "veryfast",
            "-pix_fmt",
            "yuv420p",
            str(out / "slow.mp4"),
        ],
        check=True,
    )
    phases = {}
    unseen = []
    for n, (l, r) in beats.items():
        parts = [row for row in report if l <= row["t"] < r]
        if not parts:
            unseen.append(n)
            continue
        means = {
            k: float(np.mean(v))
            for k in WEIGHTS
            if (v := [b["metrics"][k] for b in parts if b["metrics"][k] != None])
        }
        peak = max(parts, key=lambda b: b["reference"]["energy"])
        pts = round(
            sum(WEIGHTS[k] * v for k, v in means.items())
            * 100
            / sum(WEIGHTS[k] for k in means),
            2,
        )
        phases[n] = dict(
            renderTime=peak["t"],
            reference=peak["reference"],
            render=peak["render"],
            samples=len(parts),
            score=pts,
            metrics=means,
            review=[k for k, v in means.items() if v < 0.68],
            interval=[l, r],
        )
    if not phases:
        raise ValueError("No comparable phase")
    changes = {}
    veto = unseen + list(cfg.get("unresolved", []))
    for k, v in phases.items():
        if (
            min(v["metrics"].get(x, 1) for x in ("silhouette", "motion", "timing"))
            < 0.48
        ):
            veto.append(k)
    if a.previous:
        old = read(a.previous)
        if (
            old["referenceHash"] != digest(a.video)
            or old["fps"] != fps
            or old["beats"] != beats
        ):
            raise ValueError("Use identical reference, phases and comparison fps")
        changes = {
            k: round(v["score"] - old["phases"][k]["score"], 2)
            for k, v in phases.items()
            if k in old["phases"]
        }
        veto.extend(k for k in a.lock if changes.get(k, -100) < -1)
    write(out / "samples.json", report)
    result = dict(
        fps=fps,
        referenceHash=digest(a.video),
        renderHash=digest(a.render),
        beats=beats,
        phases=phases,
        weights=WEIGHTS,
        delta=changes,
        blocked=sorted(set(veto)),
        score=round(float(np.mean([p["score"] for p in phases.values()])), 2),
        review="Diagnostic only. Inspect defining forms, fine motion and depth by eye. Camera is excluded.",
    )
    write(out / "report.json", result)
    print(result["score"], changes, result["blocked"])
