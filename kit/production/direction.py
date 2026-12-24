"""Multimodal control. Measured defaults are editable hypotheses. Never import image planes."""

import re, subprocess, math, colorsys
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
import design, spectacle, grand, analysis
from compiler import validate

WORDS = {
    "lance": "lance railgun rift railshot piercer",
    "lotus": "lotus flower floral rose blossom petals bloom",
    "storm": "storm lightning thunder electric bolts sword blades",
    "fire": "fire inferno flame burning lava ember solar",
    "ice": "frost ice snow frozen blizzard tornado vortex",
    "celestial": "celestial sun stars holy heaven heavenly divine column constellation",
    "wings": "wings feathers phoenix angel",
    "void": "void gravity singularity blackhole abyss portal hole shadow orb",
    "slash": "slash cleave crescent cut scythe",
    "water": "water tidal ocean wave tsunami",
    "aura": "aura energy power chi magic",
}
COLORS = {
    "violet": "842aff",
    "purple": "9c36ff",
    "blue": "348aff",
    "cyan": "29eaff",
    "turquoise": "25ffe2",
    "red": "ff2518",
    "gold": "ffc436",
    "golden": "ffba24",
    "white": "fffaff",
    "orange": "ff7414",
    "pink": "ff429b",
    "green": "31fd93",
    "emerald": "19ef88",
    "black": "240749",
    "silver": "97c6f9",
}


def frame(path, stamp):
    import io

    return Image.open(
        io.BytesIO(
            subprocess.check_output(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-ss",
                    str(stamp),
                    "-i",
                    str(path),
                    "-frames:v",
                    "1",
                    "-vcodec",
                    "png",
                    "-f",
                    "image2pipe",
                    "-",
                ]
            )
        )
    )


def measure(im, masks):
    im = ImageOps.contain(ImageOps.exif_transpose(im).convert("RGBA"), (400, 400))
    rgba = np.asarray(im, dtype=float) / 255
    rgb = rgba[:, :, :3]
    mx = rgb.max(2)
    sat = mx - rgb.min(2)
    h, w = mx.shape
    eligible = rgba[:, :, 3] > 0.2
    for rect in masks:
        eligible[analysis.box(rect, w, h)] = False
    weight = mx**2 * (0.16 + sat * 2) * eligible
    if weight.sum() < 0.01:
        raise ValueError("no visible reference content after masking")
    mask = (weight > max(0.016, np.quantile(weight[eligible], 0.85) * 0.59)) & eligible
    if not mask.any():
        mask = eligible
    y, x = np.nonzero(mask)
    intensity = weight[y, x] + 1.0e-6
    cx, cy = [float(np.average(k, weights=intensity)) for k in (x, y)]
    rx, ry = [float(np.percentile(k, 95) - np.percentile(k, 5) + 1) for k in (x, y)]
    angles = np.arctan2(y - cy, x - cx)
    radial = []
    for a in np.arange(-math.pi, math.pi, math.pi / 24):
        j = np.abs(np.angle(np.exp(1j * (angles - a)))) < 0.1
        radial.append(
            float(np.quantile(np.hypot((x[j] - cx) / rx, (y[j] - cy) / ry), 0.91)) if j.any() else 0.14
        )
    raw = rgb[mask]
    hue = [colorsys.rgb_to_hsv(*v)[0] for v in raw]
    counts = np.histogram(hue, bins=24, range=(0, 1), weights=intensity * (sat[mask] + 0.002))[0]
    base = (int(np.argmax(counts)) + 0.5) / 24

    def tone(k, t, v):
        return "".join("%02x" % round(c * 255) for c in colorsys.hsv_to_rgb(k % 1, t, v))

    palette = [tone(base, 0.79, 1), tone(base + 0.07, 0.32, 1), tone(base - 0.072, 0.94, 0.52)]
    if np.mean(sat[mask]) < 0.066:
        palette = ["a9d2ff", "fffefe", "403ee2"]
    return dict(
        center=[round(cx / w, 4), round(cy / h, 4)],
        bounds=[round(rx / w, 4), round(ry / h, 4)],
        aspect=round(rx / ry, 3),
        coverage=round(float(mask.mean()), 4),
        radial=[round(k, 3) for k in radial],
        palette=palette,
        hue=base,
    )


def special(s, family, tones):
    if family in design.FAMILIES:
        return
    # Replace the sample's helix and crystals. Keep the charge, impact and decay tracks.
    s["layers"] = [l for l in s["layers"] if l["mesh"] not in ("helix", "shard")]
    k = design.key
    h = s["hit"]
    end = s["duration"]
    c, b, g = tones

    def add(m, col, keys, power=2, rank=0, **kw):
        s["layers"].append(
            dict(
                id="Principal" + str(len(s["layers"])),
                mesh=m,
                kind="mesh",
                rank=rank,
                keys=keys,
                color=col,
                power=power,
                **kw,
            )
        )

    if family == "void":
        p = [0, 2.87, 0]
        add(
            "orb",
            "070311",
            [
                k(0.1, p, s=0.01),
                k(0.56 * h, p, s=1.94),
                k(h, p, s=0.42),
                k(h + 0.16, p, s=2.75),
                k(end, p, s=0.02, a=0),
            ],
            0.01,
        )
    for j in range(9):
        y = j * 0.35
        p = [0, 2.87 if family in ("void", "slash") else y, 0]
        m = "ribbon"
        r = [14 + j * 6, 40 * j, 6]
        sz = 2.31 + 0.15 * j
        if family == "wings":
            m = "wing"
            s["meshes"][m] = dict(shape=m, breadth=0.19, steps=24)
            for sign in (-1, 1):
                p = [sign * 0.28, 1.48, 0]
                add(
                    m,
                    [c, b, g][j % 3],
                    [
                        k(0.05 * j, p, s=0.01, a=0),
                        k(h * 0.6, p, [-90, sign * (25 + 10 * j), 0], [1.43, 1.7, 4.5 - 0.23 * j]),
                        k(h, p, [-96, sign * (37 + 10 * j), 0], 3.21),
                        k(end, p, [-93, sign * 96, 0], 5, 0),
                    ],
                    1.2,
                    j % 2,
                    material="silk",
                )
            continue
        if family == "water":
            m = "wave"
            s["meshes"][m] = dict(
                shape="wave", turns=0.75, noise=0.13, lift=0.41, curl=0.24, width=0.44, steps=104
            )
            r = [12, 37 * j, 14]
        if family == "slash":
            m = "cut"
            s["meshes"][m] = dict(shape="ribbon", turns=0.44, steps=96, width=0.19)
            r = [64, j * 18, 42]
            sz = 4.7 - 0.27 * j
        add(
            m,
            [c, b, g][j % 3],
            [
                k(0.04 * j, p, r, 0.01, 0),
                k(h * 0.58, p, r, sz, 0.9),
                k(h - 0.13, p, [r[0], r[1] + 180, r[2]], sz * 0.73, 0.8),
                k(h + 0.12, p, [r[0], r[1] + 319, r[2]], sz * 1.35),
                k(end, p, [r[0], r[1] + 459, r[2]], sz * 1.68, 0),
            ],
            2,
            j % 3,
            material="frost" if family == "water" else "rim",
        )


def compose(a, tmp, read):
    cfg = read(a.direction) if a.direction else {}
    # Resolve a studied shot by content, independent of its name or location.
    from phases import match

    reference, defaults = match(a.video)
    if reference:
        if a.text or a.image:
            defaults.pop("palette", None)
        if "window" in cfg:
            defaults.pop("hit", None)
        cfg = {**defaults, **cfg}
    text = a.text or ""
    tokens = re.findall(r"[\w-]+", text.lower())
    shots = []
    scan = None
    if a.video:
        scan = analysis.scan(a.video, tmp / "study", cfg)
        t0, t1 = scan["window"]
        frames = [t for t in scan["peakTimes"] if t0 < t < t1 - 0.06][:5] or [(t0 + t1) / 2]
        for t in frames:
            shots.append(measure(frame(a.video, t), cfg.get("masks", [])))
    for image in a.image:
        with Image.open(image) as im:
            shots.append(measure(im, cfg.get("imageMasks", [])))
    if not shots and not text and not cfg and not getattr(a, "weapon", None):
        raise ValueError("supply --video, --image, --text or --direction")
    look = shots[-1] if a.image else max(shots, key=lambda x: x["coverage"]) if shots else None
    import choreography

    plan = choreography.plan(a, cfg, scan)
    family = (
        a.family
        or cfg.get("family")
        or next((k for word in tokens for k, v in WORDS.items() if word in v.split()), None)
    )
    if (
        not a.family
        and not cfg.get("family")
        and (
            set(tokens) & {"lance", "railshot", "railgun"}
            or "ground beam" in text.lower()
            or "lane beam" in text.lower()
        )
    ):
        family = "lance"
    if (
        not family
        and scan
        and any(
            u[2] > 0.56 and v[2] < 0.17 and u[2] - v[2] > 0.45
            for u, v in zip(scan["timeline"], scan["timeline"][1:])
        )
    ):
        family = "slash"
    if not family:
        if look:
            hue = look["hue"]
            family = (
                "celestial"
                if 0.075 < hue < 0.2
                else "lotus"
                if 0.72 < hue < 0.96
                else "fire"
                if hue < 0.075 or hue >= 0.96
                else "ice"
                if look["aspect"] < 0.97
                else "storm"
                if hue > 0.55
                else "aura"
            )
        else:
            family = "aura"
    if not a.family and not cfg.get("family"):
        if plan["action"] == "slash":
            family = "slash"
        elif plan["element"] and plan["action"] != "prop" and family != "lance":
            family = plan["element"]
    if family not in WORDS:
        raise ValueError("choose a family or use a bespoke source JSON")
    colors = [COLORS[t] for t in tokens if t in COLORS]
    palette = cfg.get("palette") or (
        look["palette"].copy()
        if look
        else {"water": ["008aff", "a4fff6", "204abb"], "void": ["9f29ff", "eaa7ff", "320647"]}.get(family)
    )
    roles = cfg.get("imageRoles", [])
    if roles and len(roles) != len(a.image):
        raise ValueError("assign one role for each image")
    if "palette" in roles and not cfg.get("palette"):
        palette = shots[-len(a.image) + roles.index("palette")]["palette"].copy()
    base = family if family in design.FAMILIES else "ice"
    if colors and not cfg.get("palette"):
        palette = palette or ["9847ff", "ffe8fc", "430ca9"]
        palette[: min(3, len(colors))] = colors[:3]
    s = design.make(base, a.seed, a.style, text, palette)
    s["name"] = family.title() + "Cast"
    s["brief"] = text or family
    tones = list(dict.fromkeys(l["color"] for l in s["layers"])) + ["ffeacd", "702ab8"]
    if family == "slash":
        import slash

        slashPalette = {
            "fire": ["ff5008", "fff1ad", "a62b17"],
            "water": ["099bff", "efffff", "103ea5"],
            "void": ["323bbf", "cdfbff", "040426"],
        }.get(plan["element"])
        s = slash.make(
            a.seed, cfg.get("palette") or ([colors[0], "fff4dd", "5c0724"] if colors else slashPalette)
        )
        s["name"] = "CrossCut"
        s["brief"] = text or "crimson slash"
        tones = [s["layers"][j]["color"] for j in range(3)]
    elif family != "lance":
        special(s, family, tones[:3])
    tier = (
        a.tier
        or cfg.get("tier")
        or (
            "standard"
            if family == "slash" or {"subtle", "minimal", "small", "simple"} & set(tokens)
            else "mythic"
            if {"extravagant", "massive", "mythic", "huge", "ultimate", "epic", "insane"} & set(tokens)
            else "arena"
            if shots
            else "standard"
        )
    )
    scale = a.scale or cfg.get("scale") or (8 if tier == "mythic" else 6)
    if family == "lance":
        import lance

        chosen = cfg.get("palette") or (palette if a.image else None)
        if colors and not chosen:
            chosen = ["4555ff", "d5f3ff", "2725c9"]
            chosen[: min(3, len(colors))] = colors[:3]
            if len(colors) < 3:
                chosen[2] = "".join("%02x" % int(c * 0.54) for c in bytes.fromhex(colors[0]))
        s = lance.make(
            a.seed,
            chosen,
            getattr(a, "range_studs", None) or cfg.get("rangeStuds", 60),
            getattr(a, "lane_width", None) or cfg.get("laneWidth", 16),
            tier,
            a.density,
            a.style,
        )
        if text:
            s["brief"] = text
    elif tier != "standard":
        spectacle.apply(s, family, scale, a.density)
        if tier == "mythic":
            grand.amplify(s, family, tones[:3])
    else:
        scale = 1
    if plan["action"] and plan["action"] != "slash":
        plan["explicitColor"] = bool(colors or cfg.get("palette") or "palette" in roles)
        if not plan["explicitColor"]:
            palette = {
                "storm": ["597bff", "d3ffff"],
                "fire": ["ff530e", "ffe489"],
                "water": ["00aeff", "b2ffff"],
                "celestial": ["ffc444", "fff5ca"],
                "void": ["454fff", "bccdff"],
                "ice": ["75ccff", "dfffff"],
            }.get(plan["element"], ["52f9b7", "e5ffff"])
        s = choreography.make(
            plan, a.seed, a.style, text, tier, palette, a.scale or cfg.get("scale"), a.density
        )
        family = plan["prop"] or plan["action"]
        look = None
    elif family == "slash":
        choreography.direct_cut(s, plan)
    if look and len(a.image) > 1:
        look = dict(
            look,
            radial=np.mean([i["radial"] for i in shots[-len(a.image) :]], axis=0).tolist(),
            aspect=float(np.median([i["aspect"] for i in shots[-len(a.image) :]])),
        )
    if look and cfg.get("referenceShape", family not in ("slash", "lance")):
        # Fit an angular trace to a world-space coronet. This is geometric evidence, not a screenshot billboard.
        profile = np.array(look["radial"])
        from scipy.ndimage import gaussian_filter1d

        radii = np.clip(
            gaussian_filter1d(profile, 1.35, mode="wrap") / max(np.median(profile), 0.08), 0.51, 1.39
        )
        pts = [
            [float(r * math.cos(a)), 0.06 * math.sin(6 * a), float(r * math.sin(a))]
            for a, r in zip(np.linspace(-math.pi, math.pi, 48, endpoint=False), radii)
        ]
        s["meshes"]["trace"] = dict(shape="sweep", path=pts + [pts[0]], radii=[0.009] * 49, sides=4)
        h = s["hit"]
        d = s["duration"]
        for i in range(2):
            sz = scale * (3.72 + i * 0.28)
            k = design.key
            s["layers"].append(
                dict(
                    id="ReferenceTrace" + str(i),
                    mesh="trace",
                    kind="mesh",
                    power=2.2,
                    rank=i,
                    color=tones[i],
                    keys=[
                        k(0.05 * h, s=0.01, a=0),
                        k(0.54 * h, r=[0, 45 * i, 0], s=sz),
                        k(h, r=[0, 92 * i, 0], s=sz * 0.71),
                        k(d, r=[0, 174 * i, 0], s=sz * 1.68, a=0),
                    ],
                )
            )
        # Small bounded proportions to retain contact, scale and camera readability.
        height = float(np.clip(1.25 / max(0.25, look["aspect"]), 0.84, 1.22))
        for l in s["layers"]:
            for key in l["keys"]:
                key[1][1] *= height
                key[3][1] *= height
    end = a.duration or cfg.get("duration") or (t1 - t0 if scan else s["duration"])
    hit = a.hit or cfg.get("hit")
    if not hit:
        hit = s["hit"] * end / s["duration"]
        if scan and family != "lance":
            candidates = [
                (t - t0) * end / (t1 - t0) for t in scan["peakTimes"] if 0.22 < (t - t0) / (t1 - t0) < 0.95
            ]
            if candidates:
                hit = min(candidates, key=lambda t: abs(t - hit))
    design.remap(s, hit, end)
    if scan and cfg.get("followTrack") and not getattr(a, "fixed_view", False):
        track = scan["tracks"][cfg["followTrack"]]
        good = [row for row in track[::5] if row[-1] > 0.44]
        if len(good) < 2:
            raise ValueError("review track loss or supply anchorKeys")
        _, x, y, _ = good[0]
        span = cfg.get("screenStuds", 48)
        s.setdefault("anchorKeys", {})["Aura"] = [
            design.key((t - t0) * end / (t1 - t0), [(cx - x) * span, 0, (cy - y) * span])
            for t, cx, cy, _ in good
        ]
    for section in ("meshes", "anchorKeys", "markers"):
        s.setdefault(section, {}).update(cfg.get(section, {}))
    s["layers"].extend(cfg.get("layers", []))
    s["layers"] = [l for l in s["layers"] if l["id"] not in cfg.get("omit", [])]
    for layer in s["layers"]:
        layer.update(cfg.get("overrides", {}).get(layer["id"], {}))
    if a.card:
        target = next((l for l in s["layers"] if l["kind"] == "particles"), None)
        if target is None:
            raise ValueError("add a particle layer before binding a texture card")
        target["vault"] = a.card
    if "treatment" in cfg:
        s["treatment"] = cfg["treatment"]
    elif "treatment" not in s and set(tokens) & {
        "impact",
        "impacts",
        "shrapnel",
        "shatter",
        "explosion",
        "detonation",
    }:
        s["treatment"] = "impact"
    s["direction"] = dict(
        family=family,
        studiedReference=reference,
        tier=tier,
        images=[Path(x).name for x in a.image],
        video=Path(a.video).name if a.video else None,
        evidence=shots,
        description=text,
        guess=not (a.family or cfg.get("family")),
        hit=hit,
        duration=end,
    )
    s.setdefault("intent", plan)
    choreography.finish(s, cfg)
    if cfg.get("reuse"):
        import components

        components.mix(getattr(a, "vault", None), s, cfg["reuse"])
    if cfg.get("deform"):
        from deform import expand

        expand(s, cfg["deform"])
    validate(s)
    return s
