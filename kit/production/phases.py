"""Review matched phases in screen space. Only compare like cameras on the same normalized crop."""

import json, hashlib, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps
import numpy as np
from analysis import box, probe
from scipy.ndimage import binary_opening

STUDIES = Path(__file__).resolve().parents[2] / "knowledge/references"


def match(video):
    if not video:
        return None, {}
    p = Path(video)
    digest = None
    for path in sorted(STUDIES.glob("*.json")):
        study = json.loads(path.read_text(encoding="utf8"))
        if study.get("sourceBytes") != p.stat().st_size:
            continue
        if digest is None:
            with p.open("rb") as h:
                digest = hashlib.file_digest(h, "sha256").hexdigest()
        if study.get("sha256") == digest:
            return path.stem, study
    return None, {}


def at(p, t):
    data = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-ss",
            str(max(t, 0)),
            "-i",
            str(p),
            "-an",
            "-frames:v",
            "1",
            "-vf",
            "scale=512:-2:flags=area",
            "-f",
            "image2pipe",
            "-vcodec",
            "png",
            "-",
        ]
    )
    import io

    if not data:
        raise ValueError(f"No frame at {t:.3f} in {p}")
    return Image.open(io.BytesIO(data)).convert("RGB")


def footprint(image, base, roi, ignore):
    im = np.asarray(image, dtype=float)
    b = np.asarray(base, dtype=float)
    h, w = im.shape[:2]
    allowed = np.zeros((h, w), bool)
    allowed[box(roi, w, h)] = True
    for r in ignore:
        allowed[box(r, w, h)] = False
    if not allowed.any():
        raise ValueError("empty review region")
    diff = im - b
    # Account for a global exposure change. An object can be ink-dark as well as luminous.
    change = abs(diff - np.median(diff[allowed], axis=0))
    field = (change.max(2) > 49) & allowed
    clean = binary_opening(field, np.ones((2, 2), bool))
    y, x = np.nonzero(clean)
    if not x.size:
        return dict(width=0, height=0, centerX=0, centerY=0, coverage=0, highlights=0, ink=0)
    extent = lambda a: float(np.percentile(a, 98) - np.percentile(a, 2))
    values = [
        extent(x) / w,
        extent(y) / h,
        x.mean() / w,
        y.mean() / h,
        clean.sum() / allowed.sum(),
        (clean & (im.min(2) > 183)).sum() / allowed.sum(),
        (clean & (im.max(2) < 70)).sum() / allowed.sum(),
    ]
    return dict(
        zip(
            ["width", "height", "centerX", "centerY", "coverage", "highlights", "ink"],
            [round(float(n), 4) for n in values],
        )
    )


def surface_detail(image, base, roi, ignore):
    """Compare the pattern *inside* the outline, including detached one-pixel sparks."""
    from scipy.ndimage import label, gaussian_filter, distance_transform_edt

    rgb = np.asarray(image, dtype=float)
    h, w = rgb.shape[:2]
    valid = np.zeros((h, w), bool)
    valid[box(roi, w, h)] = True
    for area in ignore:
        valid[box(area, w, h)] = False
    if not valid.any():
        raise ValueError("detail region excluded by masks")
    luma = rgb @ [0.21, 0.72, 0.07]
    drift = rgb - np.asarray(base, dtype=float)
    changed = (abs(drift - np.median(drift[valid], axis=0)).max(axis=2) > 34) & valid
    high = luma - gaussian_filter(luma, 1.9)

    # Retain disconnected marks but reject isolated codec noise.
    def flecks(sign):
        groups, _ = label(changed & (high * sign > 32), np.ones((3, 3)))
        sizes = np.bincount(groups.ravel())[1:]
        return int(((sizes >= 2) & (sizes <= 22)).sum())

    def ratio(mask):
        return round(float((changed & mask).sum() / valid.sum()), 5)

    # Measure spill outside the bright core separately from clipped pixels.
    # Skip sparse marks and subtract broad camera/exposure drift per channel.
    core = changed & (luma > 173)
    lift = None
    if core.sum() >= 6:
        dist = distance_transform_edt(~core) * (720 / h)
        collar = (dist > 2) & (dist <= 9) & valid
        if collar.sum() >= 30:
            delta = drift[collar] - np.median(drift[valid], axis=0)
            lift = round(float(np.percentile(delta.max(axis=1), 60)), 2)
    stripes = changed & (luma > 151)
    crossings = np.count_nonzero(stripes[1:] & ~stripes[:-1], axis=0)
    return dict(
        haloLift=lift,
        lightFlecks=flecks(1),
        darkFlecks=flecks(-1),
        whiteFill=ratio(rgb.min(axis=2) > 203),
        darkFill=ratio(luma < 44),
        brightBands=round(float(np.percentile(crossings[valid.any(axis=0)], 80)), 2),
    )


def sample_plan(span, impact):
    """Provisional review times. Inspect the edit and explicitly name real beats when known."""
    if not 0 < impact < span:
        raise ValueError("impact must be inside the comparison window")
    rest = span - impact
    return dict(
        anticipation=impact * 0.19,
        ignite=impact * 0.32,
        charge=impact * 0.65,
        hold=impact * 0.93,
        flash=impact,
        shot=impact + 0.07 * rest,
        wake=impact + 0.27 * rest,
        residue=impact + 0.69 * rest,
    )


def compare(reference, render, out, cfg):
    refinfo, renderinfo = probe(reference), probe(render)
    start, end = cfg.get("window", [0, refinfo[-1]])
    if not 0 <= start < end <= refinfo[-1] + 0.04:
        raise ValueError("check the comparison window")
    times = cfg.get("phases") or {
        k: (end - start) * t
        for k, t in [
            ("anticipation", 0.14),
            ("charge", 0.32),
            ("before", 0.46),
            ("impact", 0.50),
            ("wake", 0.63),
            ("clear", 0.92),
        ]
    }
    roi = cfg.get("reviewRegion", [0, 0, 1, 1])
    masks = cfg.get("masks", [])
    refbase = at(reference, start + cfg.get("baseline", 0.01))
    ourbase = at(render, cfg.get("renderBaseline", 0.01))
    ratio = refbase.height / refbase.width
    gap = 14
    cw = 448
    ch = round(cw * ratio)
    width = cw * 2 + gap * 3
    step = ch + 46
    board = Image.new("RGB", (width, 92 + len(times) * step), "#0c1324")
    pen = ImageDraw.Draw(board)

    def font(sz, bold=False):
        try:
            return ImageFont.truetype("arialbd.ttf" if bold else "arial.ttf", sz)
        except OSError:
            return ImageFont.load_default()

    pen.text((gap, 12), cfg.get("title", "Reference comparison"), font=font(24, True), fill="#f2f6ff")
    pen.text((gap, 55), "REFERENCE", font=font(16, True), fill="#89b2ff")
    pen.text((cw + gap * 2, 55), "BLENDER", font=font(16, True), fill="#89b2ff")
    report = {}
    warnings = []
    if abs(ourbase.width / ourbase.height - refbase.width / refbase.height) > 0.08:
        warnings.append("Match camera aspect before judging footprints.")
    for i, (name, t) in enumerate(times.items()):
        rt = start + t
        ot = cfg.get("renderPhases", {}).get(name, t)
        if not start <= rt < end or not 0 <= ot < renderinfo[-1]:
            raise ValueError(
                f"{name} is outside the selected clip. Set phases and renderPhases to local seconds."
            )
        ref, ours = at(reference, rt), at(render, ot)
        metrics = [footprint(img, base, roi, masks) for img, base in [(ref, refbase), (ours, ourbase)]]
        a, b = metrics
        notes = []
        for field in ["width", "height", "centerX", "centerY"]:
            if (
                abs(a[field] - b[field]) > cfg.get("maxFrameDelta", 0.14)
                and max(a["coverage"], b["coverage"]) > 0.015
            ):
                notes.append(f"{field} differs by {abs(a[field] - b[field]):.0%} of the frame")
        if abs(a["coverage"] - b["coverage"]) > max(0.065, 0.62 * a["coverage"]):
            notes.append("check foreground area")
        if abs(a["highlights"] - b["highlights"]) > max(0.026, a["highlights"] * 0.84):
            notes.append("check white core and rim lighting")
        if abs(a["ink"] - b["ink"]) > max(0.019, a["ink"] * 0.68):
            notes.append("check dark silhouette")
        region = cfg.get("detailRegions", {}).get(name, roi)
        left = surface_detail(ref, refbase, region, masks)
        right = surface_detail(ours, ourbase, region, masks)
        for field in ("lightFlecks", "darkFlecks"):
            if abs(left[field] - right[field]) > max(14, 0.75 * left[field]):
                notes.append(f"check detached marks {field} ({left[field]} vs {right[field]})")
        if name in cfg.get("glowPhases", []) and (left["haloLift"] or 0) >= 20:
            if right["haloLift"] is None or right["haloLift"] < left["haloLift"] * 0.48:
                notes.append("check glow outside bright cores at matched exposure")
        if abs(left["brightBands"] - right["brightBands"]) > 2:
            notes.append("check separate bright bands or duplicate trails")
        if right["whiteFill"] - left["whiteFill"] > max(0.028, 0.75 * left["whiteFill"]):
            notes.append("check blown highlights inside the silhouette")
        report[name] = dict(
            sourceTime=rt,
            renderTime=ot,
            reference=a,
            render=b,
            review=notes,
            detail=dict(region=region, reference=left, render=right),
        )
        y = 87 + i * step
        pen.text((gap, y), f"{name.upper()}   /   {rt:.2f} s", font=font(16, True), fill="#eff5ff")
        pen.text((gap * 2 + cw, y), f"{ot:.2f} s", font=font(16), fill="#b3c6ed")
        for j, img in enumerate((ref, ours)):
            board.paste(ImageOps.pad(img, (cw, ch), color="#060911"), (gap + j * (cw + gap), y + 26))
    # Check the change between beats. The overall footprint can be right
    # while the charge contracts early or a projectile travels backwards.
    for first, last in [("ignite", "charge"), ("charge", "hold"), ("flash", "shot"), ("shot", "wake")]:
        if first not in report or last not in report:
            continue
        for field in ("width", "height", "centerX", "centerY"):
            changes = [
                report[last][who][field] - report[first][who][field] for who in ("reference", "render")
            ]
            if abs(changes[0] - changes[1]) > cfg.get("maxMotionDelta", 0.18):
                report[last]["review"].append(
                    f"check {first} to {last} {field} change ({changes[0]:+.0%} vs {changes[1]:+.0%})"
                )
    if cfg.get("estimatedPhases"):
        warnings.append(
            "Estimated phases. Verify the impact and cut boundaries before accepting this comparison."
        )
    out = Path(out)
    out.mkdir(parents=True, exist_ok=False)
    board.save(out / "comparison.jpg", quality=94, subsampling=0)
    result = dict(
        phases=report,
        globalReview=warnings,
        limit="Heuristic deltas from clean frames. Flecks are small contrast regions, not particle counts. Inspect motion, camera movement, ground alignment and silhouette by eye.",
    )
    (out / "phases.json").write_text(json.dumps(result, indent=2), encoding="utf8")
    return result
