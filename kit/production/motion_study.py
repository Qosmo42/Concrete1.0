"""Camera translation, regional flow, phase boundaries and bounded visual revisions."""

import numpy as np
from scipy.ndimage import uniform_filter
from copy import deepcopy
from pathlib import Path
import json


def movement(previous, lum, mask, t):
    blank = [round(t, 5)] + [0] * 9
    if previous is None or lum.shape[0] < 4:
        return blank
    # Phase correlation estimates an integer camera translation. Reject large cuts.
    a = lum - lum.mean()
    b = previous - previous.mean()
    x = np.fft.rfft2(a) * np.conj(np.fft.rfft2(b))
    corr = np.fft.irfft2(x / np.maximum(1e-7, abs(x)), s=a.shape, axes=(0, 1))
    sy, sx = np.unravel_index(corr.argmax(), corr.shape)
    h, w = lum.shape
    if sy > h // 2:
        sy -= h
    if sx > w // 2:
        sx -= w
    if abs(sx) > w * 0.15 or abs(sy) > h * 0.15 or corr.max() < 0.07:
        sx = sy = 0
    diff = lum - np.roll(previous, (sy, sx), (0, 1))
    keep = mask & np.roll(mask, (sy, sx), (0, 1))
    if sx > 0:
        keep[:, :sx] = False
    if sy > 0:
        keep[:sy, :] = False
    if sx < 0:
        keep[:, sx:] = False
    if sy < 0:
        keep[sy:, :] = False
    y, z = np.where(keep & (abs(diff) > 24))
    if len(y) < 8:
        return blank
    gy, gx = np.gradient(uniform_filter(lum, 3))
    den = gx * gx + gy * gy + 36
    dx, dy = [np.clip((-diff * g / den)[y, z], -3, 3) for g in (gx, gy)]
    X = z - z.mean()
    Y = y - y.mean()
    turn = (X * dy - Y * dx) / (np.hypot(X, Y) + 1)
    return [
        round(float(v), 5)
        for v in (
            t,
            sx,
            sy,
            z.mean() / w,
            y.mean() / h,
            len(y) / keep.size,
            (np.ptp(z) + 1) / w,
            (np.ptp(y) + 1) / h,
            np.mean(dy),
            np.mean(turn),
        )
    ]


def suggest(scan):
    f = np.array(scan["flow"])
    q = f[f[:, 5] > 0.025]
    if len(q) < 4:
        return "inspect"
    aspect = np.median(q[:, 6] / np.maximum(0.01, q[:, 7]))
    if np.median(abs(q[:, 9])) > 0.21 and aspect < 1.24:
        return "tornado"
    if aspect < 0.43:
        return "column"
    if aspect > 2.45:
        return "slash"
    return "inspect"


def revise(source, report, locks=()):
    # Local key edits only. Avoid changing contact locations or the model itself.
    candidate = deepcopy(source)
    phases = report["phases"]
    protected=[v["interval"] for n,v in phases.items() if n in locks and "interval" in v]
    keep = [v["renderTime"] for n, v in phases.items() if n in locks or not v["review"]]
    changes = []
    for n, row in phases.items():
        if n in locks or not row["review"]:
            continue
        t = row["renderTime"]
        a, b = row["reference"], row["render"]
        gain = float(np.clip((a["highlights"] + 0.003) / (b["highlights"] + 0.003), 0.8, 1.16))
        ratio = [float(np.clip((a[k] + 0.08) / (b[k] + 0.08), 0.88, 1.12)) for k in ("width", "height")]
        for l in candidate["layers"]:
            if (
                l.get("essential")
                or l.get("finish")
                or l["kind"] != "mesh"
                or l.get("anchor") == "Ground"
                or l["id"].startswith("Warning")
            ):
                continue
            keys = l["keys"]
            for i, k in enumerate(keys):
                if abs(k[0] - t) > 0.155:
                    continue
                if any(keys[max(0, i - 1)][0] <= q <= keys[min(len(keys) - 1, i + 1)][0] for q in keep):
                    continue
                if any(keys[max(i-1,0)][0]<=end and keys[min(len(keys)-1,i+1)][0]>=start for start,end in protected):continue
                old = deepcopy(k)
                k[3] = [k[3][0] * ratio[0], k[3][1] * ratio[1], k[3][2]]
                if l["power"] > 1:
                    k[4] = min(1, k[4] * gain)
                if old != k:
                    changes.append([n, l["id"], k[0]])
    return candidate, changes


def score(report):
    return {
        n: sum(
            abs(r["reference"][k] - r["render"][k])
            for k in ("width", "height", "centerX", "centerY", "highlights", "ink", "coverage")
        )
        for n, r in report["phases"].items()
    }


def refine(args):
    import subprocess, sys, phases
    from compiler import write

    cfg = json.loads(Path(args.direction).read_bytes())
    build = Path(args.build)
    out = args.out
    out.mkdir(parents=True, exist_ok=False)
    original = phases.compare(args.video, build / "preview.mp4", out / "baseline", cfg)
    candidate, changes = revise(json.loads((build / "source.json").read_bytes()), original, args.lock)
    write(out / "candidate.json", candidate)
    write(out / "changes.json", changes)
    if not changes or args.draft:
        return
    opt = json.loads((build / "compiled.json").read_bytes())
    cmd = [
        sys.executable,
        "-I",
        str(Path(__file__).resolve().parents[1] / "forge.py"),
        "build",
        str(out / "candidate.json"),
        "--movie",
        "--profile",
        opt["profile"],
        "--out",
        str(out / "trial"),
    ]
    for key in ("aim", "distance", "width", "samples", "fps"):
        cmd += ["--" + key, str(opt["render"][key])]
    if args.blender:
        cmd += ["--blender", args.blender]
    if args.vault:
        cmd += ["--vault", args.vault]
    subprocess.run(cmd, check=True)
    after = phases.compare(args.video, out / "trial/preview.mp4", out / "after", cfg)
    a, b = score(original), score(after)
    passable = sum(b.values()) < sum(a.values()) and all(b[k] <= a[k] + 0.002 for k in a)
    write(
        out / "decision.json",
        dict(
            before=a, after=b, improved=passable, action="review candidate" if passable else "keep original"
        ),
    )
