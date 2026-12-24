"""Optional arena choreography, composable with any local, origin-centred effect."""

import math, random
from design import key, remap


def apply(s, family="custom", scale=6, density=1):
    if not 1 <= scale <= 30 or not 0.1 <= density <= 3:
        raise ValueError("scale 1..30 and density 0.1..3")
    if "arena" in s:
        raise ValueError("apply to the unscaled source once")
    s["arena"] = dict(scale=scale, density=density, family=family)
    h = s["hit"]
    d = s["duration"]
    pool = s["meshes"]
    layers = s["layers"]
    rng = random.Random(s.get("seed", 17))
    tones = list(dict.fromkeys(l["color"] for l in layers))
    c, b, g = (tones + ["ffbc53", "ffe6bc", "7d36fc"])[:3]
    w = "fff5e7"

    def at(a, r, y):
        return [math.sin(math.radians(a)) * r, y, math.cos(math.radians(a)) * r]

    def add(m, color, keys, power, rank=1, kind="mesh", **opt):
        layers.append(
            dict(
                id="FX_" + m + "_" + str(len(layers)),
                kind=kind,
                mesh=m,
                color=color,
                keys=keys,
                rank=rank,
                power=power,
                **opt,
            )
        )

    def mesh(n, k, **kw):
        pool[n] = dict(shape=k, **kw)

    for mode, n, size in [
        ("halo", 285, 0.009),
        ("stars", 159, 0.008),
        ("burst", 173, 0.009),
        ("spiral", 276, 0.01),
        ("ash", 384, 0.005),
    ]:
        mesh(
            "fx" + mode,
            "field",
            pattern=mode,
            seed=rng.randrange(999999),
            count=int(n * density),
            size=size,
        )
    mesh("fxveil", "disc", uv="polar", steps=88)
    mesh("fxwake", "wave", width=0.19, lift=0.08, noise=0.078, curl=0.029, steps=116)
    mesh("fxedge", "ribbon", turns=0.76, noise=0.034, width=0.036, lift=0.05, curl=0.045, steps=86)
    mesh("fxwire", "ring", width=0.0045, sides=4, steps=72)
    mesh("fxflare", "shard", sides=4)
    mesh("fxpebble", "stone", sides=5)
    mesh("fxseed", "orb", steps=18)
    mesh("fxbolt", "bolt", width=0.018, steps=36, sides=3, seed=s.get("seed", 17))
    # Energy pooling up from the floor and shadows. Real geometry keeps the silhouette on untextured clients.
    for j in range(3):
        a = 120 * j
        add(
            "fxveil",
            [g, c, b][j],
            [
                key(0.01 + j * h * 0.045, s=0.01, a=0),
                key(0.36 * h, [0, 0.03 + j * 0.023, 0], [0, a, 0], 4.4 - j * 0.5, 0.63),
                key(0.88 * h, [0, 0.03 + j * 0.023, 0], [0, a + 44, 0], 4.8 - j * 0.74, 0.65),
                key(h, [0, 0.09, 0], [0, a + 73, 0], 2.2, 0.82),
                key(h + 0.28, [0, 0.08, 0], [0, a + 113, 0], 6.6 - j * 0.48, 0.86),
                key(d, [0, 0.08, 0], [0, a + 157, 0], 7, 0),
            ],
            2.1,
            j,
            material="mist",
            anchor="Ground",
            fallbackAlpha=0.12,
        )
        add(
            "fxwake",
            [c, b, g][j],
            [
                key(0.045 * h * j, s=0.01, a=0),
                key(0.34 * h, r=[0, a, 0], s=4 + 0.19 * j, a=0.86),
                key(0.89 * h, r=[0, a + 106, 0], s=4.2 + 0.21 * j, a=0.74),
                key(h, r=[0, a + 188, 0], s=1.45),
                key(h + 0.3, r=[0, a + 213, 0], s=5.83 + j * 0.44, a=0.92),
                key(d, r=[0, a + 312, 0], s=7.32 + j * 0.6, a=0),
            ],
            2.1,
            j,
            anchor="Ground",
            material="fire",
            scroll=0.42,
        )
    if family in ("storm", "ice", "fire"):
        # Preserve a dark gap around the central character. Fire travels forward instead of filling a disc.
        for l in layers:
            if l["mesh"] in ("fxveil", "fxwake"):
                l["power"] *= 0.26 if family == "storm" else 0.39
                if family == "fire":
                    for k in l["keys"]:
                        k[3][0] *= 0.59
                        k[1][2] -= 1.5
    # Aura at the cast origin. The default point may be replaced by a moving rig attachment.
    for j in range(4):
        a = j * 90
        add(
            "fxedge",
            c if j % 2 else b,
            [
                key(0.04 * j * h, s=0.04, a=0),
                key(h * 0.29, [0, 0.52, 0], [32, a, 13], 1.24),
                key(h * 0.73, [0, 1, 0], [52, a + 289, 8], 1.6, 0.86),
                key(h * 0.94, [0, 1, 0], [80, a + 416, 0], 0.28, 0.68),
                key(h + 0.17, [0, 1.1, 0], [91, a + 537, 0], 3.4, 0),
            ],
            2.42,
            j % 3,
            anchor="Aura",
            material="rim",
        )
    for i in range(3):
        add(
            "fxspiral",
            [c, b, w][i],
            [
                key(i * 0.084 * h, s=0.05, a=0),
                key(0.42 * h, r=[0, i * 120, 0], s=[1.2, 2.9, 1.2], a=0.87),
                key(0.94 * h, r=[0, i * 120 + 362, 0], s=[0.32, 3.84, 0.32]),
                key(h + 0.34, r=[0, i * 120 + 568, 0], s=[2.7, 5, 2.7], a=0),
            ],
            4,
            i + 1,
            anchor="Aura",
        )
    # Four independent rotating fields, low and high wisps, layered kick and long fallout.
    for i in range(6):
        t = 0.05 * h * i
        f = 0.37 * h + t
        rad = 3.55 + 0.43 * i
        y = 0.19 if i % 2 == 0 else 1.7
        add(
            "fxstars" if i % 2 else "fxash",
            [c, b, w][i % 3],
            [
                key(t, s=0.03, a=0),
                key(f, [0, y, 0], [0, 75 * i, 0], [rad, 3, rad], 0.92),
                key(h, [0, y + 0.5, 0], [0, 75 * i + 73, 0], [rad * 0.88, 4, rad * 0.88], 0.9),
                key(d, [0, 0.1, 0], [0, i * 75 + 110, 0], [rad * 1.62, 5, rad * 1.62], 0),
            ],
            4.75,
            1 + i % 3,
        )
    for i in range(4):
        a = 90 * i
        add(
            "fxburst",
            w if i % 2 else b,
            [
                key(h - 0.055 + i * 0.028, [0, 1, 0], s=0.05, a=0),
                key(h + 0.1 + i * 0.041, [0, 0.36, 0], [0, a, 0], [3.2, 4.95, 3.2]),
                key(h + 0.52 + i * 0.061, [0, 0.17, 0], [0, a + 13, 0], [6.1, 6.7, 6.1], 0.78),
                key(d - 0.04, [0, -0.41, 0], [0, a + 25, 0], [7, 3, 7], 0),
            ],
            5.7,
            i,
        )
    for i in range(5):
        t = h * [0.14, 0.43, 0.77, 0.99, 1][i] + (0.24 if i == 4 else 0)
        add(
            "fxdust",
            [c, b, w, c, b][i],
            [key(t, [0, 0.9, 0]), key(d, [0, 1, 0], a=0)],
            2,
            1 + i % 3,
            kind="particles",
            count=min(480, int(density * [56, 83, 97, 143, 106][i])),
            speed=4.6 if i < 3 else 12,
            lifetime=min(d - t, 1.6),
            width=0.125,
            drag=1.25,
        )
    for i in range(16):
        a = i * 137.5
        r = rng.uniform(3.1, 5.3)
        y = rng.uniform(0.76, 3.1)
        size = rng.uniform(0.048, 0.19)
        add(
            "fxpebble",
            "302042",
            [
                key(h - 0.06, at(a, r * 0.52, 0.02), s=0.025, a=0),
                key(h + 0.23, at(a, r * 0.79, y), [a, 45, 83], size),
                key(h + 0.51, at(a, r, y * 1.18), [a + 86, 91, 190], size),
                key(d - 0.1, at(a, r * 1.05, -0.04), [a + 216, 134, 324], 0.06, 0),
            ],
            0.41,
            1 + i % 3,
            inheritGround=True,
        )
    if family == "fire":
        # Wheels leave the launch point and cut three independent lanes.
        for l in layers:
            if (
                l["mesh"] in ("flame", "ring", "ribbon")
                and l.get("anchor") != "Ground"
                and l["keys"][0][0] < h * 0.32
            ):
                for k in l["keys"]:
                    x = k[0] / h
                    k[1][2] += 3.2 - 5.4 * min(1, x**2)
        for j in range(3):
            for i in range(8):
                t = h * (0.24 + 0.083 * i)
                x = (j - 1) * (1 + i * 0.36)
                z = 3 - i * 0.85
                p = [x, 0.06, z]
                add(
                    "fxflare",
                    c if i % 2 else b,
                    [
                        key(t, p, s=0.01, a=0),
                        key(
                            t + 0.18,
                            p,
                            [-24 + rng.uniform(-16, 16), j * 17, rng.uniform(-28, 28)],
                            [1.62, rng.uniform(0.85, 2.59), 1.12],
                        ),
                        key(h + 0.21, p, [-13, j * 21, 17], [0.86, 1.4, 0.94], 0.88),
                        key(d - 0.05, p, s=0.01, a=0),
                    ],
                    2.18,
                    i % 3,
                    material="fire",
                    anchor="Ground",
                )
                if i % 3 == 0:
                    add(
                        "fxash",
                        b,
                        [
                            key(t, p, s=0.03, a=0),
                            key(t + 0.28, p, s=[0.72, 2, 0.67]),
                            key(d, p, s=[1.5, 3.23, 1.2], a=0),
                        ],
                        4.2,
                        2,
                    )
    elif family in ("storm", "ice"):
        for j in range(7):
            a = j * 360 / 7
            p = at(a, 3.3, 7.46 if family == "storm" else 5.62)
            if family == "storm":
                add(
                    "fxveil",
                    g if j % 2 else c,
                    [
                        key(0.04 * j * h, p, s=0.04, a=0),
                        key(0.48 * h, p, [18, a, 12], 3.7, 0.56),
                        key(h, p, [10, a + 86, 7], 4.3, 0.72),
                        key(h + 0.53, p, [2, a + 130, 18], 4.8, 0),
                    ],
                    0.76,
                    1 + j % 2,
                    material="mist",
                    fallbackAlpha=0.11,
                )
            if family == "storm":
                add(
                    "fxbolt",
                    w,
                    [
                        key(h * (0.27 + j * 0.07), p, s=0.05, a=0),
                        key(h * (0.31 + j * 0.07), p, [74, a, 0], 2.28),
                        key(h * (0.38 + j * 0.07), p, [76, a, 0], 2.31, 0),
                    ],
                    6,
                    j % 3,
                )
            else:
                add(
                    "fxspiral",
                    w,
                    [
                        key(0.05 * h * j, s=0.03, a=0),
                        key(h * 0.52, r=[0, a, 0], s=[2, 5.1, 2]),
                        key(h, r=[0, a + 385, 0], s=[2.83, 6.1, 2.83]),
                        key(h + 0.54, r=[0, a + 511, 0], s=[4.9, 0.75, 4.9], a=0),
                    ],
                    1.84,
                    j % 3,
                )
    elif family == "lotus":
        for i in range(12):
            a = 30 * i
            for j in [0, 1]:
                p = at(a, 5.07, 0.08)
                add(
                    "fxbolt",
                    g if not j else c,
                    [
                        key(h * 0.12 + i * h * 0.012, p, s=0.04, a=0),
                        key(h * 0.58, p, [-58, a + 135 + j * 65, 0], 1.3, 0.93),
                        key(h * 0.92, p, [-64, a + 147 + j * 65, 0], 1.46),
                        key(h + 0.39, p, [-36, a + 153 + j * 43, 0], 1.99, 0),
                    ],
                    2.7,
                    1 + j,
                    anchor="Ground",
                )
        for i in range(3):
            p = at(i * 120, 3.91, 0.25)
            add(
                "fxhalo",
                b,
                [
                    key(0.21 * h, p, s=0.03, a=0),
                    key(0.44 * h, p, s=0.87),
                    key(0.9 * h, p, s=0.94),
                    key(h + 0.26, p, s=1.54, a=0),
                ],
                4,
                1,
            )
    for i in range(4 if family == "celestial" else 2):
        y = 1.2 + i * 1.38 if family == "celestial" else 0.16 + 0.15 * i
        radius = 4.33 - 0.64 * i if family == "celestial" else 4.6 + 0.34 * i
        p = [0, y, 0]
        a = 56 * i
        add(
            "fxhalo",
            b if i % 2 else c,
            [
                key(0.06 * i * h, p, s=0.05, a=0),
                key(h * 0.56, p, [0, a, 0], radius),
                key(h, p, [0, a + 156, 0], radius * 0.74),
                key(h + 0.36, p, [0, a + 208, 0], radius * 1.52),
                key(d, p, [0, a + 270, 0], radius * 1.64, 0),
            ],
            5,
            i % 2,
        )
    if family == "celestial":
        for i in range(8):
            a = i * 45
            add(
                "fxseed",
                "0b0419",
                [
                    key(0.1 * h, s=0.03, a=0),
                    key(0.42 * h, at(a, 3, 3.7), s=0.22),
                    key(h, at(a + 45, 2.7, 3.7), s=0.17),
                    key(h + 0.7, at(a + 112, 4.9, 3.7), s=0.06, a=0),
                ],
                0.2,
                1,
            )
            add(
                "fxwire",
                w,
                [
                    key(0.1 * h, s=0.03, a=0),
                    key(0.42 * h, at(a, 3, 3.7), [90, a, 0], 0.29),
                    key(h, at(a + 45, 2.7, 3.7), [90, a + 45, 0], 0.25),
                    key(h + 0.7, at(a + 112, 4.9, 3.7), [90, a + 112, 0], 0.59, 0),
                ],
                7,
                1,
            )
    for l in layers:
        for k in l["keys"]:
            k[1] = [x * scale for x in k[1]]
            k[3] = [x * scale for x in k[3]]
        if l["kind"] == "light":
            l["range"] = min(60, scale * 12)
        if l["kind"] == "particles":
            for field, default in [("speed", 5), ("width", 0.35)]:
                l[field] = l.get(field, default) * scale
    s["markers"].update(Release=0.43 * h, Surge=h + 0.24, Show=h * 0.74)
    h1, d1 = dict(
        fire=(4.23, 7.56), ice=(3.7, 5.6), lotus=(5.4, 6.86), storm=(6.9, 8.45), celestial=(3.84, 6.8)
    ).get(family, (h, d))
    return remap(s, h1, d1)
