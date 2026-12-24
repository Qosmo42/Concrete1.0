"""Rift Lance. Local -Z lane, locked before the shot. Timings in seconds, dimensions in studs."""

from math import sin, cos, tau, pi
import random
from design import key as K


def surface(g, grid, n):
    """Shared UV parameterization. X across the lane, Y vertical and -Z downrange."""
    shape = g["shape"]
    if shape == "brush":

        def brush(u, w):
            a = u * 4.07
            # Ink tapers at both ends and breaks into teeth on the outer boundary.
            tail = sin(pi * u) ** 0.78
            r = 0.90 + 0.085 * sin(a * 3) + 0.042 * cos(14 * a) + 0.09 * u
            r += w * tail * (0.106 + 0.026 * sin(25 * a) + 0.19 * max(0, cos(11 * a)) ** 12)
            r -= (1 - w) * tail * (0.16 + 0.047 * sin(36 * a))
            return [r * cos(a), 0.045 * sin(a * 4) + (0.008 + tail * 0.174) * w - 0.02, r * sin(a)]

        grid(n, 3, brush)
    elif shape == "flick":

        def flick(u, w):
            a = u * 2.42
            r = 0.76 + 0.17 * sin(a * 0.93) + 0.08 * sin(8 * a) + 0.032 * cos(19 * a)
            r += w * (0.004 + sin(pi * u) ** 0.56 * (0.061 + 0.05 * sin(13 * a)))
            return [r * cos(a), 0.08 * sin(4 * a) + w * 0.049, r * sin(a)]

        grid(n, 2, flick)
    elif shape == "stamp":
        # Extruded four-point burst with a scalloped, stepped outline.
        def stamp(u, w):
            a = tau * u
            r = (1 + 0.07 * sin(7 * a) + 0.042 * cos(15 * a)) / (abs(sin(a)) + abs(cos(a)))
            r *= 1 - w * g.get("width", 1) * 0.994
            return [1 - 0.08 * w, r * sin(a), r * cos(a)]

        grid(n, 3, stamp, False, True)
    elif shape == "dustbank":
        # Clusters of overlapping puffs share one draw mesh per bank.
        rng = random.Random(g["seed"])
        for i in range(16):
            x, y, z = rng.uniform(-0.28, 0.28), rng.uniform(0, 0.54), rng.uniform(-0.95, 0.95)
            r = rng.uniform(0.14, 0.55) * (1 - 0.33 * y)

            def puff(u, v):
                a = tau * u
                b = (v - 0.5) * 3.11
                q = r * (1 + 0.19 * sin(4 * a) * cos(b))
                return [x + q * cos(a) * cos(b), y + q * sin(b), z + q * sin(a) * cos(b)]

            grid(8, 5, puff, False, True)
    elif shape == "screenprint":
        # A single mesh per tapered bank of halftone marks, visible from both sides.
        for side in (-1, 1):
            for j in range(10):
                for i in range(4):
                    radius = 0.044 * (1 - 0.64 * abs(j - 4.5) / 5) * (1 - 0.14 * i)

                    def spot(u, v):
                        a = tau * u
                        return [
                            side * (0.68 + 0.18 * sin(j * 0.36) + 0.02 * v),
                            0.76 + 0.104 * i + radius * v * sin(a),
                            -0.20 - 0.054 * j + 0.51 * radius * v * cos(a),
                        ]

                    grid(7, 1, lambda u, v: spot(u, 0.03 + 0.97 * v), False, True)
    elif shape == "inkjet":
        # Longitudinal blade, rather than a closed cylinder. Stripe edges
        # zigzag along the axis, then peel into separate hook-shaped fragments.
        def jet(u, w):
            envelope = 0.021 + sin(pi * u) ** 0.74
            zig = 0.57 * sin(7 * u) + 0.22 * sin(16 * u) + 0.081 * sin(44 * u) + 0.031 * sin(75 * u)
            bend = 0.1 * sin(3 * u) + 0.11 * cos(15 * u)
            vane = zig * 0.95 + w * (0.09 + 0.17 * sin(8 * u + 0.9) ** 2 + 0.14 * max(0, sin(23 * u)) ** 7)
            return [(bend + 0.21 * w) * envelope, vane * envelope, -u]

        grid(n, 3, jet)
    elif shape == "nib":
        # Cutout ink and its razor edge share exactly the same torn contour.
        def nib(u, v):
            a = (u - 0.5) * 3.31 + pi / 2
            t = sin(pi * u) ** 0.64
            r = 1 + 0.04 * sin(4 * a) + 0.051 * sin(8 * a) + 0.026 * cos(14 * a)
            depth = 0.021 + 0.24 * t + 0.36 * max(0, sin(16 * a)) ** 7 * t
            inner = g.get("inset", 0)
            stripe = inner + g.get("width", 1) * v
            r -= depth * stripe * 0.59
            taper = sin(pi * u) ** 0.77
            return [
                r * cos(a),
                r * sin(a),
                0.035 * sin(2 * a) + 0.043 * cos(a) + stripe * (0.05 + 0.48 * depth) * taper,
            ]

        grid(n, 3, nib)
    elif shape == "plume":

        def streak(u, v):
            a = u * g.get("twist", 3.82) + 0.49 * sin(u * 12) + 0.085 * sin(27 * u)
            thickness = 0.009 + sin(pi * u) ** 0.5 * (0.39 + 0.16 * sin(u * 31) + 0.048 * cos(73 * u))
            a += thickness * (v - 0.5) * g.get("width", 1.65)
            r = (0.62 + 0.52 * sin(pi * u) ** 0.62 + 0.16 * sin(21 * u) + 0.07 * sin(47 * u)) * (
                1 - 0.97 * u**6
            )
            return [cos(a) * r, sin(a) * r, -u]

        grid(n, 3, streak)
    elif shape == "spear":

        def lance(u, v):
            a = tau * v
            r = (0.43 + 0.61 * sin(pi * u) ** 0.6 + 0.042 * sin(u * 43 + a * 3)) * (1 - 0.98 * u**10)
            return [cos(a) * r, sin(a) * r, -u]

        grid(n, 10, lance, True)
    elif shape == "split":

        def scar(u, v):
            h = sin(pi * u) ** 0.68
            edge = 0.013 + h * (0.68 + 0.24 * cos(18 * u) + 0.16 * cos(u * 83) + 0.13 * sin(u * 99))
            return [(v - 0.5) * edge + 0.039 * sin(42 * u), 0.005 * sin(v * pi), -u]

        grid(n, 2, scar)


def prioritize(layers):
    import re

    limits = {
        "Rotor": (5, 7, 13),
        "Spall": (0, 2, 6),
        "Splinter": (1, 2, 6),
        "BrushSpike": (1, 3, 6),
        "InkBlade": (2, 3, 7),
        "Quill": (0, 1, 6),
        "Rake": (0, 2, 7),
        "Hatch": (0, 2, 6),
        "Flash": (2, 3, 6),
        "Corona": (1, 2, 5),
        "Coil": (1, 2, 3),
        "Braid": (3, 5, 9),
        "Eject": (3, 6, 13),
        "Native": (0, 3, 6),
        "Speed": (0, 2, 5),
        "Fallout": (0, 2, 7),
        "Plume": (0, 0, 2),
        "Billow": (1, 3, 5),
        "Rebound": (4, 6, 11),
        "Crest": (4, 7, 13),
        "Impact": (2, 5, 10),
        "Chevron": (0, 0, 4),
        "ChargeDust": (0, 1, 2),
        "Charge": (4, 6, 9),
        "Ignite": (1, 2, 4),
        "Contact": (0, 1, 1),
    }
    for prefix, counts in limits.items():
        rows = [l for l in layers if re.fullmatch(prefix + r"\d+", l["id"])]
        ordered = []
        for rank in range(4):
            opts = [l for l in rows if l["rank"] == rank]
            while opts:
                # Alternate lane ends to avoid cropping the trail on smaller devices.
                ordered.append(opts.pop(0 if len(ordered) % 2 == 0 else -1))
        for i, l in enumerate(ordered):
            l["rank"] = max(l["rank"], sum(i >= x for x in counts))


def make(seed=17, tones=None, span=60, width=16, tier="arena", density=1, style="auto"):
    if not 15 <= span <= 180 or not 5 <= width <= 40 or not 0.1 <= density <= 3:
        raise ValueError("range must be 15..180, lane width 5..40 and density .1..3")
    rng = random.Random(seed)
    ink = "020425"
    sky, hot, deep = tones or ["4555ff", "d5f3ff", "2725c9"]
    if style == "auto":
        style = "anime"
    gain = {"realistic": 0.68, "dark": 0.8, "painterly": 0.83, "sci-fi": 1.17}.get(style, 1)
    size = min(1, width / 16)
    h = 3.17 * size
    center = [0, h, 0]
    meshes = dict(
        dots=dict(shape="screenprint"),
        blast=dict(shape="stamp", steps=56),
        border=dict(shape="stamp", width=0.164, steps=56),
        dust=dict(shape="dustbank", seed=seed + 372),
        brush=dict(shape="brush", steps=112),
        flick=dict(shape="flick", steps=74),
        jet=dict(shape="inkjet", steps=92),
        spear=dict(shape="spear", steps=36),
        plume=dict(shape="plume", steps=86),
        filament=dict(shape="plume", twist=-9.6, width=0.48, steps=81),
        hook=dict(shape="nib", steps=101),
        edge=dict(shape="nib", width=0.21, steps=101),
        cut=dict(shape="cut", width=0.09, bend=0.047, steps=32),
        wheel=dict(shape="ribbon", noise=0.08, curl=0.062, lift=0.055, turns=0.71, width=0.21, steps=77),
        wire=dict(shape="ring", width=0.014, sides=4, steps=54),
        ring=dict(shape="ring", width=0.033, sides=5, steps=48),
        scar=dict(shape="split", steps=106),
        knife=dict(shape="blade", sides=4),
        stone=dict(shape="stone", sides=6),
        orb=dict(shape="orb", steps=16),
        sparks=dict(shape="field", seed=seed, pattern="ash", size=0.016, count=int(128 * density)),
        burst=dict(shape="field", seed=seed + 37, pattern="burst", size=0.014, count=int(87 * density)),
        glints=dict(shape="field", seed=seed + 14, pattern="stars", size=0.012, count=int(69 * density)),
        crack=dict(shape="bolt", width=0.043, sides=4, steps=23, seed=seed),
        rail=dict(shape="sweep", path=[[0, 0.004, 0], [0, 0.004, -1]], radii=[1, 0.66], sides=5),
        haze=dict(shape="disc", uv="polar", steps=40),
    )
    layers = []

    def add(group, m, c, pow, keys, rank=0, kind="mesh", **opts):
        if tier == "standard" and rank > 1:
            return
        layers.append(
            dict(
                id=group + str(len(layers)),
                kind=kind,
                mesh=m,
                color=c,
                keys=keys,
                rank=rank,
                power=pow * gain,
                **opts,
            )
        )

    # Surface warning stays connected across its entire authored width.
    start = min(8.3 * size, 0.15 * span)
    for j, (c, breadth, power) in enumerate([(ink, 0.092, 0.14), (deep, 0.047, 0.89), (sky, 0.037, 7.9)]):
        m = "etch" + str(j)
        meshes[m] = dict(shape="warning", width=breadth)
        p = [0, 0.072 + 0.033 * j, -start]

        def paint(t, f, a):
            return K(t, p, s=[width * 0.49, 1, (span - start) * f], a=a)

        add(
            "Guide",
            m,
            c,
            power,
            [
                paint(0.22, 0.04, 0),
                paint(0.37, 0.99, 1 if j == 0 else 0.17),
                paint(0.52, 1, 0.95 if not j else 0.39),
                paint(1.23, 1, 0.92),
                paint(2.22, 1, 1),
                paint(2.69, 1, 0.42),
                paint(2.96, 1, 0),
            ],
            int(j == 2),
            anchor="Ground",
        )

    def patch(m, mode, count, offset):
        meshes[m] = dict(shape="scatter", mode=mode, count=max(8, int(count * density)), seed=seed + offset)

    patch("spin", "spin", 58, 34)
    patch("spatter", "spray", 34, 64)
    patch("splash", "wake", 41, 13)
    patch("chips", "spall", 22, 72)
    meshes["talon"] = dict(shape="scythe", width=0.185, steps=58)
    meshes["lip"] = dict(shape="scythe", width=0.115, steps=58)
    meshes["stain"] = dict(shape="remnant", steps=46)

    # One broad bed of rotating ink, blue cavities, then intermittent hot tips.
    for j in range(6):
        m = "whorl" + str(j)
        meshes[m] = dict(
            shape="eddy",
            count=[5, 4, 5, 5, 4, 3][j],
            steps=28,
            width=[0.78, 0.73, 0.62, 0.54, 0.62, 0.47][j],
            seed=seed + 41 + j,
        )
        r = size * [27.8, 23.1, 26.1, 23.1, 17.2, 21.6][j]

        def whirl(t, turn, f, b):
            return K(
                t,
                [0, 0.33 + j * 0.22, 0],
                [1.6, turn * (1 + 0.034 * j) + j * 44, -2.5],
                [r * f, r * f * (0.82 if j in (0, 2) else 0.53), r * f],
                b,
            )

        add(
            "Charge",
            m,
            [ink, sky, ink, hot, sky, hot][j],
            [0.07, 1.71, 0.065, 0.81, 1.68, 0.9][j],
            [
                whirl(0.545, 0, 0.03, 0),
                whirl(0.703, 70, 0.43, 0.82),
                whirl(1.056, 218, 1, 1),
                whirl(1.47, 373, 0.99, 0.95),
                whirl(1.94, 561, 1.03, 1),
                whirl(2.24, 698, 1, 1),
                whirl(2.48, 796, 1.13, 0),
            ],
            0 if j < 4 else 1,
            material=["inkWash", "undertow", "inkWash", "corona", "undertow", "corona"][j],
            fallbackAlpha=[0.43, 0.27, 0.37, 0.13, 0.22, 0.1][j],
            radiant=j in (1, 3, 4, 5),
        )
    for j in range(8):
        t = 0.548 + 0.211 * j
        p = [0, 1.67, 0]
        add(
            "Rotor",
            "whorl" + str((j % 3) + 1),
            [sky, ink, hot][j % 3],
            [2.12, 0.07, 1.55][j % 3],
            [
                K(t, p, s=1, a=0),
                K(t + 0.15, p, [4, j * 53, 6], [12, 10, 12], 0.71),
                K(t + 0.31, p, [2, j * 53 + 72, 3], [19, 15, 19], 0.59),
                K(t + 0.43, p, [3, j * 53 + 123, 2], [22, 16, 22], 0),
            ],
            j % 3,
            material=["undertow", "inkWash", "corona"][j % 3],
            radiant=j % 3 != 1,
            fallbackAlpha=0.13,
        )
    for i in range(8):
        a = i * tau / 14
        p = [5 * cos(a), 0.85, 5 * sin(a)]
        tilt = 13 + 39 * rng.random()
        dest = [p[0] * 1.53, rng.uniform(7, 15) * size, p[2] * 1.53]
        rot = [0, i * 360 / 14, tilt]
        t = 0.56 + i * 0.028
        add(
            "Splinter",
            "cut",
            ink if i % 3 else hot,
            0.15 if i % 3 else 4,
            [
                K(t, p, rot, 0.01, 0),
                K(t + 0.19, dest, rot, [5.4, 0.84, 1.23]),
                K(t + 0.48, dest, rot, 0.06, 0),
                K(1.72 + i * 0.022, p, rot, 0.01, 0),
                K(1.94 + i * 0.022, dest, rot, [4.6, 1.4, 1]),
                K(2.48, dest, rot, 0.04, 0),
            ],
            i % 3,
        )
    add(
        "Focus",
        "orb",
        hot,
        6,
        [
            K(0.53, center, s=0.03, a=0),
            K(0.83, center, s=1.25 * size),
            K(2.08, center, s=1.34 * size),
            K(2.21, center, s=1.04 * size),
            K(2.33, center, s=4.4 * size),
            K(2.52, center, s=0.04, a=0),
        ],
    )
    # Local near-vertical vortex with staggered depths around the casting hand.
    # CastHand follows the hand while the floor tell and downrange wake stay locked.
    for j in range(6):
        m = "handArc" + str(j)
        meshes[m] = dict(
            shape="orbitCut",
            steps=38,
            phase=seed * 0.06 + j * 2.1,
            width=[0.42, 0.32, 0.18, 0.12, 0.28, 0.28][j],
            pitch=[0.21, -0.19, 0.73, 0.66, -0.42, 0.56][j],
            sweep=[5.7, 5.3, 4.86, 4.1, 4.68, 4.23][j],
        )
        radius = [2.88, 2.37, 5.6, 6.4, 4.3, 3.91][j] * size

        def spiral(t, phase, f, a):
            spin = phase * (1 + 0.032 * j) * (-1 if j in (2, 4) else 1) + j * 69
            return K(
                t,
                [0, 0, 0],
                [16 * sin(phase * 0.008 + j), [68, 75, 41, 93, -55, -38][j], spin],
                f * radius,
                a,
            )

        add(
            "Palm",
            m,
            [ink, hot, ink, sky, ink, hot][j],
            [0.091, 3.6, 0.12, 2.2, 0.079, 2.6][j],
            [
                spiral(0.52, 0, 0.19, 0),
                spiral(0.63, 62, 0.81, 0.96),
                spiral(0.82, 171, 1.1, 1),
                spiral(1.05, 298, 1.16, 1),
                spiral(1.33, 444, 1, 0.92),
                spiral(1.66, 594, 0.85, 0.84),
                spiral(1.96, 750, 1.08, 1),
                spiral(2.20, 888, 0.87, 1),
                spiral(2.29, 961, 0.45, 0.93),
                spiral(2.43, 1075, 1.54, 0),
            ],
            (0 if j < 2 else 2),
            material="cutInk" if j % 2 == 0 else "cutFlare",
            radiant=j % 2 == 1,
            anchor="CastHand",
            fallbackAlpha=0.18,
        )
    meshes["sickle"] = dict(shape="handCurl", steps=46)
    meshes["nib"] = dict(shape="inkNeedle", steps=10)
    for i in range(4):
        rad = [3.17, 2.87, 5.31, 4.81][i] * size
        keys = []
        for t, f, a in [
            (0.53, 0.16, 0),
            (0.67, 0.84, 1),
            (0.86, 1.09, 1),
            (1.1, 1, 0.96),
            (1.4, 0.89, 0.97),
            (1.8, 1.12, 0.93),
            (2.18, 0.92, 1),
            (2.34, 0.77, 0),
        ]:
            keys.append(
                K(
                    t,
                    [0.32, 0.15, 0],
                    [
                        14 * cos(t * 6 + i),
                        [78, 74, -61, -54][i],
                        (t - 0.53) * (484 if i < 2 else -355) + i * 81,
                    ],
                    rad * f,
                    a,
                )
            )
        add(
            "Iris",
            "sickle",
            ink if i % 2 == 0 else sky,
            0.1 if i % 2 == 0 else 2.67,
            keys,
            i // 2,
            anchor="CastHand",
        )
    for i in range(9):
        reach = [12.9, 9, 7.3, 12.6, 6, 11, 9, 13, 8][i] * size
        angle = [-43, 38, 66, 13, -83, -69, 51, -8, 31][i]
        keys = []
        for start in [0.546 + 0.04 * i, 1.38 + 0.066 * i]:
            for dt, f, a in [(0.0, 0.07, 0), (0.11, 0.94, 1), (0.21, 1, 0.96), (0.42, 0.048, 0)]:
                keys.append(
                    K(
                        start + dt,
                        [0.28, 0.52, 0],
                        [angle + dt * 31, 8 * i, 4 * i - 19],
                        [reach * f, reach * f, reach * f],
                        a,
                    )
                )
        add(
            "Flick",
            "nib",
            ink,
            0.085,
            keys,
            2 if i < 3 else (4 if tier == "mythic" and i >= 4 else 3),
            anchor="CastHand",
        )
    # A short, scalloped flash before the full shaft. Each face has a lit rim.
    for side in (-1, 1):
        for j in range(2):
            pos = [0, h + 1.88 * size, -span * 0.251]
            rot = [0, 0, 0 if side > 0 else 180]
            x = (10 + 0.18 * j) * size
            add(
                "Stamp",
                "border" if j else "blast",
                hot if j else sky,
                4.5 if j else 2.21,
                [
                    K(2.245, pos, rot, 0.02, 0),
                    K(2.283, pos, rot, [x, 5.21 * size, 0.166 * span], 0.99),
                    K(2.323, pos, rot, [x, 6.68 * size, 0.231 * span], 0.98),
                    K(2.379, [0, h + 1.8 * size, -0.52 * span], rot, [x, 5.03 * size, 0.32 * span], 0),
                ],
                1,
            )
    # Speed-line panel across the leading edge.
    for j in range(12):
        p = [3.1, h + (0.5 - j / 16) * 11, -span * 0.05]
        length = rng.uniform(0.157, 0.39) * span
        r = [0, 90, 0]
        add(
            "Hatch",
            "cut",
            ink if j % 3 else sky,
            0.11 if j % 3 else 2.4,
            [
                K(2.232, p, r, 0.01, 0),
                K(2.296, [p[0], p[1], -span * 0.45], r, [length, 1.9, 1]),
                K(2.38, [p[0], p[1], -span * 0.77], r, [length, 2.2, 1]),
                K(2.49, [p[0], p[1], -span * 0.94], r, 0.14, 0),
            ],
            1 + j % 2,
        )
    for a in (0, 180):
        add(
            "Print",
            "dots",
            hot,
            4.15,
            [
                K(2.258, center, [0, 0, a], 0.01, 0),
                K(2.299, center, [0, 0, a], [8 * size, 7.7 * size, 0.43 * span]),
                K(2.344, center, [0, 0, a], [10 * size, 8.8 * size, 0.64 * span], 0.95),
                K(2.409, center, [0, 0, a], [13 * size, 11 * size, 0.93 * span], 0),
            ],
            2,
        )

    # Upright launch seal peels off while the projectile keeps travelling.
    for j in range(3):
        m = "gate" + str(j)
        meshes[m] = dict(shape="gate", width=[1, 0.74, 0.36][j], steps=83)

        def open_gate(t, r, a):
            return K(t, [0, h * 1.49, -span * 0.079], [-3, -4, 0], size * r * (1 - 0.024 * j), a)

        add(
            "Gate",
            m,
            [ink, sky, hot][j],
            [0.08, 3.73, 3.1][j],
            [
                open_gate(2.29, 0.02, 0),
                open_gate(2.38, 9.8, 0.96),
                open_gate(2.485, 14.35, 1),
                open_gate(2.633, 15.61, 0.82),
                open_gate(2.87, 17.2, 0),
            ],
            j % 2,
        )
    # Solid leading projectile with fragmented painted rims. No longitudinal strands.
    for j, (mode, c, power) in enumerate(
        [("core", sky, 1.91), ("fire", hot, 2.12), ("rim", sky, 3.98), ("ink", ink, 0.07)]
    ):
        meshes[mode] = dict(shape="pressure", mode=mode, steps=52, seed=seed + j)

        def shot(t, z, r, roll, a):
            return K(t, [0, h * 1.69, 0], [0, 0, roll], [r * size, r * 0.78 * size, span * z], a)

        add(
            "Pressure",
            mode,
            c,
            power,
            [
                shot(2.258, 0.014, 0.37, 0, 0),
                shot(2.314, 0.39, 5.61, 4, 1),
                shot(2.395, 0.68, 6.61, 12, 1),
                shot(2.47, 1.05, 6.45, 23, 1),
                shot(2.60, 1.06, 5.59, 35, 0.93),
                shot(2.77, 1.04, 3.4, 54, 0.73),
                shot(2.94, 1, 0.24, 64, 0),
            ],
            int(j == 2),
        )
    for j in range(7):
        t = 2.268 + 0.063 * j
        p = [0, h * 1.57, -span * 0.015]
        add(
            "Shedding",
            "splash",
            [hot, ink, sky][j % 3],
            [2.91, 0.12, 3.2][j % 3],
            [
                K(t, p, s=0.02, a=0),
                K(t + 0.105, p, [0, 0, j * 66], [7, 6, 0.49 * span]),
                K(t + 0.208, p, [0, 0, j * 66 + 6], [8, 8, span], 0.95),
                K(t + 0.34, p, [0, 0, j * 66 + 14], [10, 9, span], 0),
            ],
            j % 2,
        )
    n = {"standard": 3, "arena": 5, "mythic": 7}[tier]
    for j in range(3):
        meshes["break" + str(j)] = dict(shape="breaker", width=[1.2, 0.79, 0.46][j], seed=seed + 9, count=9)
    for i in range(n):
        f = i / (n - 1)
        t = 2.285 + 0.55 * f
        p = [0, h, -span * (0.113 + 0.75 * f)]
        r = size * (10.4 if not i else 9.7 + sin(i * 4) * 1.4)
        for j in range(3):

            def crest(dt, k, a, roll):
                return K(
                    t + dt,
                    [0, h, p[2] - span * dt * 0.073],
                    [0, -12 if not i else 29 * (-1) ** i, roll + 8 * sin(i)],
                    k * r * (1 + 0.034 * j),
                    a,
                )

            add(
                "Crest",
                "break" + str(j),
                [ink, sky, hot][j],
                [0.13, 3.2, 3.27][j],
                [
                    crest(0.008, 0.05, 0, 0),
                    crest(0.135, 0.87, 1, 4),
                    crest(0.236, 1, 0.93, 9),
                    crest(0.42, 1.11, 0.66, 13),
                    crest(0.63, 1.25, 0, 19),
                ],
                int(j == 1 or i % 2 == 1),
            )
        for j in range(3):
            add(
                "Impact",
                "spatter",
                [hot, ink, sky][j],
                [3.46, 0.12, 3.6][j],
                [
                    K(t, p, s=0.08, a=0),
                    K(t + 0.063, p, [0, 0, 55 * j], [r * 0.68, r * 0.72, 8]),
                    K(t + 0.18, p, [0, 0, 55 * j + 6], [r * 0.89, r * 0.85, 12], 0.82),
                    K(t + 0.314, p, [0, 0, 55 * j + 9], [r * 1.11, r * 1.06, 13], 0),
                ],
                j,
            )

    # Staggered angular sectors roll around the beam. Their radius is already
    # established when visible. The far and near edges cross at different depths.
    for i in range(5):
        m = "hook" + str(i)
        meshes[m] = dict(
            shape="orbitCut",
            steps=48,
            phase=0.7 + 1.9 * i,
            pitch=[0.42, -0.24, 0.16, -0.51, 0.4][i],
            width=[0.79, 0.49, 0.37, 0.88, 0.48][i],
            sweep=[3.54, 3.51, 3.28, 3.78, 3.48][i],
        )
        t = 2.48 + i * 0.079
        r = size * [8.65, 11.9, 12.76, 9.56, 8.7][i]
        for j in range(3):

            def wrap(dt, f, alpha):
                age = t + dt - 3.04
                z = -span * ([0.032, 0.119, 0.265, 0.437, 0.643][i] + age * 0.082)
                roll = [18, 29, -26, -18, 11][i] + age * (96 + 14 * i) * (-1 if i % 2 else 1)
                tilt = [-21, 7, -6, 25, -21][i]
                return K(t + dt, [0, h, z], [0, tilt, roll + 1.6 * j], f * r * (1 + 0.016 * j), alpha)

            add(
                "Rebound",
                m,
                [ink, sky, hot][j],
                [0.082, 7.2, 4.1][j],
                [
                    wrap(0, 0.69, 0),
                    wrap(0.112, 0.85, 0.94),
                    wrap(0.27, 0.96, 1),
                    wrap(0.48, 1.02, 0.89 if not j else 0.81),
                    wrap(0.64, 1.068, 0.68 if not j else 0.27),
                    wrap(0.79 if i != 2 else 0.69, 1.09, 0),
                ],
                int(i % 2 == 1) + int(j == 1),
                material=["cutInk", "cutAura", "cutFlare"][j],
                radiant=j > 0,
                fallbackAlpha=[0.39, 0.042, 0.08][j],
            )

    for i in range(5):
        t = 2.92 + 0.121 * i
        p = [(-1) ** i * size * (6 + i), 0.35, -span * (0.09 + 0.169 * i)]
        for j in range(2):
            add(
                "Cinder",
                "break0" if not j else "break1",
                ink if not j else sky,
                0.13 if not j else 3.8,
                [
                    K(t, p, s=0.023, a=0),
                    K(t + 0.27, p, [0, 38 + i * 32, 45], [4.4, 5.2, 5.2], 0.88),
                    K(t + 0.54, p, [0, 42 + i * 32, 72], [3.6, 4.1, 5.3], 0.59),
                    K(t + 0.83, p, [0, 48 + i * 32, 96], [5, 1.6, 2.6], 0),
                ],
                2,
            )
    # Ground fracture chases the projectile, then holds for the last second.
    for j in range(3):
        p = [0, 0.1 + j * 0.074, 0]
        w = size * [21.2, 11.4, 4.6][j]
        add(
            "Wound",
            "scar",
            [ink, deep, sky][j],
            [0.08, 0.39, 1.23][j],
            [
                K(2.28, p, s=0.01, a=0),
                K(2.64, p, s=[w, 1, span], a=0.99),
                K(3.62, p, s=[w * 0.86, 1, span], a=1),
                K(4.03, p, s=[w * 0.88, 1, span], a=1 - j * 0.09),
                K(4.36, p, s=[w * 0.84, 1, span], a=1 - j * 0.44),
                K(5.04 - j * 0.2, p, s=[0.16, 1, span], a=0),
            ],
            anchor="Ground",
        )

    for j, c in enumerate([sky, hot]):

        def pool(t, f, r, a):
            return K(t, [0, 0.29 + 0.42 * j, -span * f], s=[r * 3, r * 0.73, span * (1 - f)], a=a)

        add(
            "Afterlight",
            "stain",
            c,
            2.66 + 1.17 * j,
            [
                pool(2.49, 0.01, 0.04, 0),
                pool(2.81, 0.015, 1.01 - 0.57 * j, 1),
                pool(3.33, 0.09, 0.93 - 0.45 * j, 1),
                pool(3.76, 0.19, 1.05 - 0.43 * j, 1),
                pool(3.99, 0.41, 0.64 - 0.28 * j, 0.71),
                pool(4.17, 0.62, 0.028, 0),
            ],
            0,
        )

    # A moving line of alternating bright and dark particle bursts. Motion is ballistic, not a scaled field.
    def emit(t, p, c, count, w, life, speed, rank, spread=130):
        add(
            "Burst",
            "motes",
            c,
            5 if c == hot else 0.13 if c == ink else 2.4,
            [K(t, p), K(t + life + 0.018, p, a=0)],
            rank,
            "particles",
            count=max(1, round(count * density)),
            width=w * size,
            lifetime=life,
            speed=speed * size,
            drag=0.83,
            spread=[spread, spread],
            acceleration=[0, -21 * size, 0],
            lightEmission=0 if c == ink else 0.83,
            sequences=dict(
                Size=[[0, 0.42 * w * size], [0.12, w * size], [0.72, 0.66 * w * size], [1, 0]],
                Transparency=[[0, 0.12], [0.08, 0], [0.66, 0.08], [1, 1]],
            ),
        )

    for j in range(6):
        emit(0.54 + 0.277 * j, center, [hot, sky, ink][j % 3], 21, 0.42, 0.48, 29, j % 2, 176)
    for i in range(6):
        f = (i + 0.4) / 6
        t = 2.28 + 0.47 * f
        p = [0, 0.29, -span * f]

        emit(t, p, hot, 25, 0.47, 0.49, 41, 0)
        emit(t + 0.245, p, ink, 24, 0.62, 1.75, 28, 1)
        emit(t + 0.32, p, hot, 25, 0.34, 1.79, 27, 0)
        for j in range(2):
            add(
                "Spall",
                "chips",
                [ink, hot][j],
                [0.11, 2.18][j],
                [
                    K(t, p, s=0.02, a=0),
                    K(t + 0.21, p, [0, 34 * i, 0], [7, 11, 6]),
                    K(t + 0.62, [0, 5, p[2]], [0, 34 * i + 12, 0], [10, 9, 7], 0.62),
                    K(t + 0.936, [0, 1, p[2]], [0, 34 * i + 20, 0], [11, 8, 8], 0),
                ],
                1 + j,
            )

        # Expanding smoke sprites with soft borders. Avoid overlapping opaque closed volumes.
        b = t + 0.044
        add(
            "Billow",
            "dust",
            "707392" if i % 2 else "acacba",
            0.86,
            [K(b, p), K(b + 1.33, p, a=0)],
            0 if i == 0 else 1 if i % 2 == 0 else 2,
            "particles",
            count=max(1, round(8 * density)),
            width=10 * size,
            lifetime=1.29,
            speed=12.4 * size,
            drag=2.15,
            spread=[148, 139],
            acceleration=[0, 1.6, 0],
            lightEmission=0,
            brightness=0.73,
            material="powder",
            texture="rbxasset://textures/particles/smoke_main.dds",
            sequences=dict(
                Size=[[0, 1], [0.22, 8 * size], [0.58, 11 * size], [1, 13 * size]],
                Transparency=[[0, 1], [0.134, 0.31], [0.42, 0.48], [0.75, 0.87], [1, 1]],
            ),
        )
    for i in range(16 if tier != "mythic" else 21):
        f = rng.uniform(0.01, 1)
        t = 2.29 + 0.54 * f + rng.random() * 0.07
        a = rng.uniform(0, 359)
        p = [(-1) ** i * rng.uniform(2, 8) * size, rng.uniform(2.1, 7.9), -f * span]
        end = [p[0] * 1.34, 0.17, p[2] - 1]
        w = rng.uniform(0.26, 1.32) * size
        add(
            "Eject",
            "stone",
            ink if i % 3 else "39476c",
            0.56,
            [
                K(t, [p[0] * 0.37, 0, p[2]], s=0.03, a=0),
                K(t + 0.35, p, [a, 33, 75], w),
                K(t + 0.81, end, [a + 175, 194, 241], w * 0.68, 0.94),
                K(t + 1.28, end, [a + 211, 204, 260], 0.025, 0),
            ],
            i % 3,
        )
    for i in range(2):
        z = -span * i * 0.64
        t = 2.21 + i * 0.18
        p = [0, h, z]
        keys = [K(t, p, a=0), K(t + 0.11, p), K(t + 0.45, p, a=0.74), K(t + 1.42, p, a=0)]
        if not i:
            keys = [K(0.51, p, a=0), K(0.82, p, a=0.46), K(2.1, p, a=0.54)] + keys
        add("Pool", "light", sky, 6, keys, 1 if not i else 3, "light", range=32)
    add("Kick", "screen", sky, 0.8, [K(2.194, a=0), K(2.29), K(2.56, a=0)], 2, "screen")
    # The charge initiates as a tight, high crescent before it spreads over the floor.
    # It must already be readable during the first tenth of a second.
    for i in range(5):
        p = [0, h + size * 1.14, 0]
        a = i * 67
        add(
            "Ignite",
            "spatter" if i % 2 else "lip",
            [sky, hot, deep, hot, ink][i],
            [1.67, 1.8, 1.15, 2.2, 0.12][i],
            [
                K(0.536 + 0.008 * i, p, [0, 20, a], 0.05, 0),
                K(0.635, p, [18, 56, a + 52], size * (6.7 + i * 0.45), 0.92),
                K(0.82, p, [32, 148, a + 147], size * (7.76 + i * 0.42), 0.78),
                K(1.15, p, [10, 259, a + 205], size * 12.1, 0),
            ],
            min(2, i),
        )
    for j in (-1, 1):
        p = [0, h, -j * 3.14 * size]
        add(
            "Contact",
            "orb",
            hot,
            6,
            [
                K(0.528, p, s=0.01, a=0),
                K(0.60, p, s=size * 1.42),
                K(0.738, p, s=size * 0.84),
                K(0.946, center, s=0.035, a=0),
            ],
            1,
        )
    # Dark hooked contact shards and the counter-spray above the near end.
    for j in range(2):
        p = [0, h, -span * 0.087]
        add(
            "Backlash",
            "chips",
            ink if j == 0 else sky,
            0.19 if not j else 2.39,
            [
                K(2.213, p, s=0.03, a=0),
                K(2.296, p, [23, 0, 0], [6, 15, 3], 0.93),
                K(2.46, p, [20, 0, -5], [8, 19, 4], 0.73),
                K(2.72, p, [25, 0, -9], [9, 20, 4], 0),
            ],
            2,
        )
    # Use coherent blue fill with small white chips and an ink contour.
    for l in layers:
        if l["id"].startswith(
            (
                "Charge",
                "Rotor",
                "Ignite",
                "Impact",
                "Shedding",
                "Pressure",
                "Crest",
                "Rebound",
                "Spall",
                "Afterlight",
            )
        ):
            if l["color"] == hot:
                for k in l["keys"]:
                    k[4] *= 0.72 if l["id"].startswith(("Rotor", "Charge", "Ignite", "Spall")) else 0.89
        if l["id"].startswith(("Pressure", "Gate", "Stamp")) and l["color"] != ink:
            for k in l["keys"]:
                k[4] *= 0.78 if l["id"].startswith(("Pressure", "Stamp")) else 0.85
            l["material"] = "frost"
            l["scroll"] = -0.69
        if l["color"] == hot and l["kind"] == "mesh":
            if l["id"].startswith(
                ("Pressure", "Stamp", "Ignite", "Rotor", "Impact", "Crest", "Gate", "Shedding", "Spall")
            ):
                l["power"] *= 0.68

    # A secondary rotating ink bank fills the inner gaps, with no hard perimeter.
    for j in range(3):
        m = "veil" + str(j)
        meshes[m] = dict(shape="basin", steps=26, seed=seed + 27 + j)

        def veil(t, f, a, turn):
            r = size * f * [28.3, 26.4, 24.5][j]
            return K(t, [0, 0.51 + 0.46 * j, 0], [0, turn + 103 * j, 0], [r, r * 0.71, r], a)

        add(
            "Undercurrent",
            m,
            [ink, sky, hot][j],
            [0.09, 2.51, 1.24][j],
            [
                veil(0.623, 0.11, 0, 0),
                veil(0.886, 0.72, 0.61, 86),
                veil(1.37, 1.01, 0.86, 239),
                veil(1.93, 1, 0.82, 451),
                veil(2.29, 1.06, 0.67, 561),
                veil(2.47, 1.07, 0, 659),
            ],
            1 if j == 0 else 2,
            material=["inkRim", "blueWell", "foam"][j],
            radiant=j > 0,
            fallbackAlpha=0.117,
        )
    # Low blue airglow around the caster plus a pulse of bounced light on the ground.
    for j in range(3):
        p = [0, h if j else 0.18, 0]
        rot = [[0, 0, 0], [0, 0, 90], [90, 0, 0]][j]

        def fog(t, r, a):
            return K(
                t,
                p,
                rot,
                [r * size * (0.54 if j == 1 else 1), r * size, r * size * (0.54 if j == 2 else 1)],
                a,
            )

        add(
            "Penumbra",
            "haze",
            sky,
            1.24 if j else 0.85,
            [
                fog(0.52, 0.04, 0),
                fog(0.68, 12, 0.68),
                fog(1.12, 22, 0.61),
                fog(1.78, 23, 0.56),
                fog(2.219, 24, 0.67),
                fog(2.347, 28, 0.94),
                fog(2.73, 32, 0),
            ],
            int(j > 0),
            material="falloff",
            radiant=True,
            fallbackAlpha=0.016,
        )
    for i in range(5):
        t = 2.51 + i * 0.122
        p = [0, 1, -span * (0.096 + 0.174 * i)]
        add(
            "WakeLight",
            "haze",
            sky,
            2.2,
            [
                K(t, p, s=0.01, a=0),
                K(t + 0.21, p, [0, 0, 90], [10, 12, 14], 0.67),
                K(t + 0.58, p, [0, 0, 81], [10, 12, 17], 0.39),
                K(3.74, p, [0, 0, 87], [7.5, 10, 20], 0.17 + 0.093 * i),
                K(4.15 + i * 0.025, p, [0, 0, 92], [5, 7, 15], 0),
            ],
            2,
            material="falloff",
            radiant=True,
            fallbackAlpha=0.01,
        )
    # Keep luminosity separate from the dark silhouette. Dust never receives additive emission.
    for l in layers:
        group = l["id"].rstrip("0123456789")
        if group == "Burst" and l["color"] == ink:
            l.update(material="falloff", brightness=0.24)
            for point in l["sequences"]["Size"]:
                point[1] *= 1.46
        if group == "Burst" and l["color"] != ink:
            l.update(
                material="glint",
                radiant=True,
                brightness=3.7,
                lightEmission=1,
                power=6.4 * gain,
                texture="rbxasset://textures/particles/forcefield_glow_main.dds",
            )
            for point in l["sequences"]["Size"]:
                point[1] *= 5.2
        if group in ("Cinder", "Crest"):
            l.update(
                material="inkWash" if l["color"] == ink else "corona",
                fallbackAlpha=0.27,
                radiant=l["color"] != ink,
            )
            for k in l["keys"]:
                k[4] *= 0.69
                if group == "Crest" and k[0] > 2.83:
                    k[4] *= 0.34
        if group == "Ignite":
            l["power"] *= 0.7
            l.update(
                mesh="whorl" + str(1 if l["color"] != ink else 2),
                material="corona" if l["color"] != ink else "inkWash",
                fallbackAlpha=0.17,
                radiant=l["color"] != ink,
            )
        if group in ("Charge", "Rotor", "Ignite", "Crest", "Cinder") and l["color"] == ink:
            l["material"] = "cutInk"
        if group in ("Pressure", "Gate", "Stamp", "Afterlight", "Guide") and l["color"] != ink:
            l["power"] *= 1.12
        if group in ("Eject", "Spall", "Impact", "Shedding"):
            for k in l["keys"]:
                k[4] *= 0.59
        if group == "Burst" and l["color"] != ink:
            for point in l["sequences"]["Size"]:
                point[1] *= 0.84
        if group == "Focus":
            l["anchor"] = "CastHand"
            for k in l["keys"]:
                k[1] = [0, 0, 0]
                k[3] = [u * 0.59 for u in k[3]]
    # Omit unused legacy templates from new source files.
    used = {l["mesh"] for l in layers if l["kind"] == "mesh"}
    meshes = {k: v for k, v in meshes.items() if k in used}
    return dict(
        version=2,
        seed=seed,
        name="RiftLance",
        style=style,
        duration=5.15,
        hit=2.28,
        brief="blue ink lance with telegraph, vortex and crescent shockwaves",
        tier=tier,
        treatment="impact",
        lane=dict(span=span, width=width, height=h),
        anchorKeys={
            "CastHand": [
                K(t, [1.43, y, z])
                for t, y, z in [
                    (0, 2.1, 0),
                    (0.39, 2.1, 0),
                    (0.58, 3.65, -2.55),
                    (1.75, 3.84, -2.83),
                    (2.21, 4.02, -3.07),
                    (2.31, 3.42, -2.19),
                    (2.56, 3.45, -3.3),
                ]
            ]
        },
        markers=dict(
            Telegraph=0.22,
            Charge=0.55,
            Compress=2.13,
            Release=2.22,
            Impact=2.28,
            Show=2.46,
            Wake=3.04,
            Scar=4.12,
            End=5.15,
        ),
        meshes=meshes,
        layers=layers,
    )
