"""Original editable choreography. Seconds, studs, XYZ degrees, local Y up, opacity."""

import random, re
from math import sin, cos, radians

FAMILIES = ["fire", "storm", "ice", "lotus", "celestial"]
STYLES = {
    "anime": (1.4, 1.2, 1),
    "realistic": (0.66, 0.65, 1.25),
    "stylized": (1, 1, 1),
    "minimal": (0.87, 0.8, 0.45),
    "dark": (1.2, 0.62, 0.84),
    "painterly": (0.8, 0.86, 1.14),
    "sci-fi": (1.15, 1.4, 0.8),
}
Z = [0, 0, 0]


def xyz(x):
    return [x] * 3 if isinstance(x, (int, float)) else list(x)


def key(t, p=Z, r=Z, s=1, a=1):
    return [round(t, 5), xyz(p), xyz(r), xyz(s), a]


def sample(keys, t, ease="linear"):
    if t < keys[0][0] or t > keys[-1][0]:
        return None
    for a, b in zip(keys, keys[1:]):
        if t <= b[0]:
            f = (t - a[0]) / (b[0] - a[0])
            if ease == "smooth":
                f = f * f * (3 - 2 * f)
            elif ease == "out":
                f = 1 - (1 - f) ** 3

            def lerp(x, y):
                return [lerp(i, j) for i, j in zip(x, y)] if isinstance(x, list) else x + (y - x) * f

            return lerp(a, b)


def remap(spec, hit, end):
    old = spec["hit"]
    duration = spec["duration"]
    if not 0 < hit < end:
        raise ValueError("require 0 < hit < duration")

    def warp(t):
        return round(hit * t / old if t <= old else hit + (t - old) * (end - hit) / (duration - old), 5)

    for l in spec["layers"]:
        for k in l["keys"]:
            k[0] = warp(k[0])
    for keys in spec.get("anchorKeys", {}).values():
        for k in keys:
            k[0]=warp(k[0])
    spec["markers"] = {k: warp(t) for k, t in spec["markers"].items()}
    spec.update(hit=hit, duration=end)
    return spec


def make(family, seed=17, style="auto", brief="", palette=None):
    rng = random.Random(seed)
    if style == "auto":
        style = next((k for k in STYLES if re.search(r"\b" + k + r"\b", brief.lower())), "stylized")
    sat, gain, density = STYLES[style]
    tones = (
        palette
        or dict(
            lotus=["ff4aab", "ffb781", "6320bb"],
            storm=["476aff", "9edbff", "130835"],
            ice=["22ccea", "9bfffb", "1a45c4"],
            fire=["ff2804", "ff9a21", "860519"],
            celestial=["ffb32c", "fff996", "50218d"],
        )[family]
    )

    def tint(h):
        c = bytes.fromhex(h.lstrip("#"))
        mid = sum(c) / 3
        return "".join("%02x" % max(0, min(255, round(mid + (x - mid) * sat))) for x in c)

    main, accent, shade = map(tint, tones)
    white = "fff9ef"
    H = dict(lotus=3.25, ice=2.35, storm=3.35, fire=1.8, celestial=2.6)[family]
    D = H + 1.65
    layers = []
    meshes = {}

    def mesh(name, shape=None, **kw):
        meshes[name] = dict(shape=shape or name, **kw)

    def add(m, col, keys, power=1, rank=0, kind="mesh", **kw):
        layers.append(
            dict(
                id=f"{m}_{len(layers):03}",
                kind=kind,
                mesh=m,
                color=col,
                keys=keys,
                power=power * gain,
                rank=rank,
                **kw,
            )
        )

    def count(n):
        return max(3, round(n * density))

    def pos(a, r, y):
        return [sin(radians(a)) * r, y, cos(radians(a)) * r]

    mesh("ring", width=0.013, steps=80)
    mesh("orb", steps=24)
    mesh("dome", steps=48)
    mesh("ribbon", turns=0.77, width=0.085, lift=0.035, steps=64)
    mesh("shard", sides=5)
    mesh("pillar", sides=32)
    mesh("stone")
    mesh("bolt", steps=28, width=0.026, sides=4, seed=seed)
    # Separate contact, contraction, double front and afterglow.
    for i in range(3):
        add(
            "ring",
            [main, accent, shade][i],
            [
                key(0.06 + i * 0.09, s=0.15, a=0),
                key(0.75 + i * 0.1, s=2.5 + 0.35 * i, a=0.8),
                key(H - 0.17, s=2.7 + i * 0.36),
                key(H, s=0.6),
                key(H + 0.24, s=5 + i * 0.64, a=0.85),
                key(H + 0.72 + i * 0.1, s=7 + i, a=0),
            ],
            2,
            i % 2,
            anchor="Ground",
            ease="smooth",
        )
    for i in range(8):
        a = i * 45
        add(
            "shard",
            accent,
            [
                key(0.36, pos(a, 1, 0.05), s=0.03, a=0),
                key(1.15, pos(a, 3.15, 0.08), [90, a, 0], [0.55, 0.55, 0.2]),
                key(H - 0.2, pos(a, 3.15, 0.08), [90, a, 0], [0.4, 0.84, 0.18]),
                key(H + 0.26, pos(a, 6, 0.12), [90, a, 0], 0.01, 0),
            ],
            2,
            1,
            anchor="Ground",
        )
    if family == "lotus":
        mesh("root", steps=26, width=0.075)
        mesh("petal", steps=18, breadth=0.39, bend=0.41)
        for i in range(10):
            a = i * 36
            start = 0.03 * i
            add(
                "root",
                shade,
                [
                    key(start, s=0.01, a=0),
                    key(0.96 + start, [0, 0.06, 0], [0, a, 0], 1.47),
                    key(H, [0, 0.06, 0], [0, a, 0], 1.38),
                    key(H + 0.65, [0, 0.06, 0], [0, a, 0], 0.15, 0),
                ],
                1.5,
                i % 2,
                anchor="Ground",
            )
            for j in [-1, 1]:
                add(
                    "bolt",
                    main,
                    [
                        key(0.55 + start, pos(a, 2, 0.08), [0, a + j * 35, 0], 0.01, 0),
                        key(1.36 + start, pos(a, 2, 0.08), [0, a + j * 35, 0], 0.62),
                        key(H + 0.34, pos(a, 2, 0.08), [0, a + j * 35, 0], 0.45, 0),
                    ],
                    2,
                    2,
                    anchor="Ground",
                )
        for j, (n, l, opening) in enumerate(
            [(12, 3.48, 14), (10, 2.95, -4), (8, 2.46, -24), (6, 1.9, -43)]
        ):
            for i in range(n):
                a = (i + j * 0.44) * 360 / n
                t = 0.39 + 0.17 * j + 0.14 * rng.random()
                p = [0, 0.56 + j * 0.19, 0]
                sz = [l * 0.87, l, l]
                add(
                    "petal",
                    [shade, main, "ff87c3" if not palette else main, accent][j],
                    [
                        key(t, p, [-58, a, 0], 0.03, 0),
                        key(t + 0.48, p, [-53, a - 9, 0], l * 0.53, 0.95),
                        key(2.12, p, [opening, a, 0], sz, 0.94),
                        key(H - 0.45, p, [opening - 4, a + 6, 0], sz, 0.94),
                        key(H - 0.055, p, [-60, a + 12, 0], l * 0.52),
                        key(H + 0.27, p, [opening + 6, a + 17, 0], l * 1.26, 0.82),
                        key(H + 1.05, pos(a, 2, 0.4), [opening + 19, a + 33, 0], l * 1.44, 0),
                    ],
                    0.85 if j < 3 else 1.6,
                    0 if i % 2 == 0 else 1,
                    material="silk",
                    ease="smooth",
                )
    if family == "fire":
        mesh("flame", steps=168, width=0.44, noise=0.06, curl=0.12)
        for i in range(3):
            p = [(i - 1) * 3, 3.25 - abs(i - 1) * 0.78, abs(i - 1) * 0.5]
            for j, (m, col) in enumerate(
                [("flame", main), ("ring", accent), ("ribbon", white), ("flame", accent)]
            ):
                a = 92 * j

                def wheel(t, spin, s, b):
                    return key(t, p, [90, spin + a, (1 - i) * 24], s * [1, 0.91, 0.68, 0.72][j], b)

                add(
                    m,
                    col,
                    [
                        key(0.12 + 0.1 * i, [0, 0.6, 0], s=0.01, a=0),
                        wheel(0.9, 58, 1.54, 1),
                        wheel(H - 0.12, 238, 1.46, 0.95),
                        wheel(H, 261, 1.05, 1),
                        wheel(H + 0.27, 397, 2.36, 0.95),
                        wheel(H + 0.82, 530, 3, 0),
                    ],
                    2.4 if j else 1.56,
                    int(j >= 2),
                    material="fire" if m == "flame" else "rim",
                    scroll=1.2,
                )
        for i in range(9):
            a = i * 40
            add(
                "stone",
                "351829",
                [
                    key(H, pos(a, 1, 0.09), s=0.04, a=0),
                    key(H + 0.27, pos(a, 3, 0.16), [3, a, 22], [0.5, 0.3, 0.91]),
                    key(D, pos(a, 3, -0.13), [3, a, 22], 0.18, 0),
                ],
                0.38,
                1,
                anchor="Ground",
            )
    if family == "storm":
        mesh("blade")
        mesh("wing", steps=14, bend=0.19, breadth=0.24)
        mesh("fork", "bolt", steps=22, width=0.023, sides=4, seed=seed + 42)
        for i in range(13):
            a = i * 137.5
            p = pos(a, 3.22, 7.36 + 0.38 * sin(i))
            sz = [1.93, 0.44, 0.83]
            add(
                "orb",
                shade,
                [
                    key(0.05 * i, p, s=0.02, a=0),
                    key(1.84, p, [0, a + 90, 0], sz, 0.38),
                    key(H - 0.31, p, [0, a + 120, 0], sz, 0.46),
                    key(H + 0.32, p, [0, a + 132, 0], 0.03, 0),
                ],
                0.49,
                1 + i % 2,
                material="rim",
            )
        for i in range(5):
            x = (i - 2) * 1.63
            y = 5.85 - 0.42 * abs(i - 2)
            z = 0.12 * (i - 2) ** 2
            t = H - 0.13 * abs(i - 2)

            def strike(m, c, offset, r, s, rank):
                def at(when, h, f, a):
                    return key(when, [x + offset, h, z], r, [u * f for u in s], a)

                add(
                    m,
                    c,
                    [
                        at(0.14 * i, 8, 0.01, 0),
                        at(1.34 + 0.08 * i, y, 1, 1),
                        at(t - 0.21, y + 0.46, 1, 1),
                        at(t, 2, 1, 1),
                        at(t + 0.35, 0.15, 0.12, 0),
                    ],
                    2,
                    rank,
                    ease="smooth",
                )

            strike("blade", white, 0, [180, 0, 0], [1.6, 2.68, 2], 0)
            strike("orb", accent, 0, Z, [0.35, 0.24, 0.27], 0)
            strike("blade", accent, 0, [0, 0, 0], [1.05, 0.73, 1.2], 1)
            for j in (-1, 1):
                for n in range(4):
                    strike(
                        "wing",
                        main if n % 2 else accent,
                        j * 0.12,
                        [-90, j * (42 + 20 * n), 0],
                        [0.51, 0.72, 1.14 - 0.13 * n],
                        min(n, 2),
                    )
                add(
                    "fork",
                    white,
                    [
                        key(t - 0.23, [x, 5, z], [63, j * 90, 0], 0.05, 0),
                        key(t - 0.08, [x, 5, z], [61, j * 90, 0], 1.66),
                        key(t + 0.16, [x, 5, z], [58, j * 90, 0], 1.79, 0),
                    ],
                    3,
                    1,
                )
            for j in range(3):
                p = [x, 8, z]
                r = [90, j * 33, i * 4 - 8]
                add(
                    "bolt",
                    main,
                    [
                        key(t - 0.42 + j * 0.12, p, r, 0.02, 0),
                        key(t - 0.21 + j * 0.09, p, r, 2.65),
                        key(t + 0.16 + j * 0.05, p, r, 2.78, 0),
                    ],
                    4,
                    j,
                )
    if family == "ice":
        mesh("helix", width=0.39, turns=1.32, steps=90, flare=1.17, radius=0.39, rise=3.15)
        for i in range(6):
            a = i * 60
            add(
                "helix",
                [main, white, shade][i % 3],
                [
                    key(0.07 * i, r=[0, a, 0], s=0.04, a=0),
                    key(1, r=[0, a + 262, 0], s=1.5, a=0.9),
                    key(H - 0.08, r=[0, a + 558, 0], s=1.84, a=0.86),
                    key(H + 0.47, r=[0, a + 682, 0], s=[2.4, 0.3, 2.4], a=0),
                ],
                1.24,
                i % 3,
                material="frost",
                scroll=-0.64,
            )
        for i in range(count(19)):
            a = 360 * i / count(19)
            p = pos(a, rng.uniform(1, 3.4), 0)
            r = [rng.uniform(12, 43), a, 0]
            add(
                "shard",
                accent if i % 3 else main,
                [
                    key(H - 0.36, p, r, 0.02, 0),
                    key(H + 0.14, p, r, [1.45, rng.uniform(1, 4), 1.55]),
                    key(D - 0.68, p, r, 1.3),
                    key(D, p, r, 0.04, 0),
                ],
                1.29,
                i % 2,
                anchor="Ground",
                material="frost",
            )
        add(
            "shard",
            white,
            [
                key(0.3, [0, 1, 0], s=0.04, a=0),
                key(1.32, [0, 1, 0], s=3.22),
                key(H - 0.16, [0, 2, 0], s=3.3),
                key(H, [0, 0.02, 0], s=2),
                key(H + 0.17, s=0.01, a=0),
            ],
            2.6,
        )
    if family == "celestial":
        for i in range(6):
            r = [(-1) ** i * (13 + i * 4), 20 * i, 8]
            p = [0, 1 + i * 0.73, 0]
            add(
                "ring",
                accent if i % 2 else main,
                [
                    key(i * 0.12, p, r, 0.01, 0),
                    key(1.4, p, r, 2.9 - 0.18 * i),
                    key(H, p, [2, 70 + i * 20, 0], 1.41),
                    key(H + 0.52, p, [6, i * 28, 0], 3.87 - 0.29 * i),
                    key(D, p, r, 4, 0),
                ],
                2.42,
                i % 2,
            )
        for i in range(9):
            a = i * 40
            add(
                "bolt",
                main,
                [
                    key(0.32, pos(a, 1, 7), s=0.01, a=0),
                    key(1.32, pos(a, 1, 7), [77, a, 0], 2.42),
                    key(H, pos(a, 0.5, 7), [68, a, 0], 2.36),
                    key(H + 0.31, pos(a, 1, 7), [63, a, 0], 2.52, 0),
                ],
                2.6,
                i % 2,
            )
        for i, c in enumerate([shade, main, white]):
            w = [0.55, 0.82, 0.38][i]
            add(
                "pillar",
                c,
                [
                    key(0.2, s=0.02, a=0),
                    key(1, s=[w, 9, w], a=[1, 0.24, 0.02][i]),
                    key(H - 0.16, s=[w * 0.4, 10, w * 0.4], a=[1, 0.27, 0.01][i]),
                    key(H, s=[w * 2.15, 12, w * 2.15], a=[0.05, 0.66, 1][i]),
                    key(H + 0.52, s=[w * 1.5, 11, w * 1.5], a=[0, 0.41, 1][i]),
                    key(D - 0.25, s=[0.03, 9, 0.03], a=0),
                ],
                1 + i,
            )
    p = [0, 1.42, 0]
    core = dict(
        lotus=[1.05, 0.73, 1.05],
        fire=[0.74, 0.37, 0.62],
        storm=[0.51, 2.42, 0.42],
        ice=[0.48, 2.5, 0.48],
        celestial=[0.85, 5, 0.85],
    )[family]
    add(
        "orb",
        white,
        [
            key(0.15, p, s=0.03, a=0),
            key(0.85, p, s=0.21),
            key(H - 0.12, p, s=0.14),
            key(H + 0.04, p, s=core),
            key(H + 0.34, p, s=0.01, a=0),
        ],
        4,
    )
    if family in ("lotus", "celestial"):
        add(
            "dome",
            main,
            [key(H, s=0.04, a=0), key(H + 0.24, s=[5, 4.3, 5], a=0.26), key(H + 0.67, s=[7, 5, 7], a=0)],
            1.4,
            1,
            material="rim",
        )
    else:
        for i in range(4):
            a = i * 90
            add(
                "ribbon",
                accent,
                [
                    key(H - 0.05, r=[0, a, 0], s=0.05, a=0),
                    key(H + 0.16, [0, 0.22 + i * 0.24, 0], [4, a + 62, 0], 3.32, 0.88),
                    key(H + 0.63, [0, 0.2 + i * 0.32, 0], [9, a + 201, 0], 5.9, 0),
                ],
                2,
                i % 2,
            )
    for i in range(count(36)):
        a = rng.uniform(0, 360)
        t = H + rng.uniform(-0.18, 0.09)
        h = rng.uniform(1, 5)
        d = rng.uniform(2.6, 6.2)
        add(
            "shard",
            accent if i % 2 else main,
            [
                key(t, p, s=0.02, a=0),
                key(t + 0.18, pos(a, d * 0.7, h), [42, a, 0], [0.19, 0.76, 0.19]),
                key(t + 0.43, pos(a, d, h * 1.18), [96, a, 0], [0.11, 0.41, 0.11], 0.94),
                key(t + 1.29, pos(a, d * 1.22, 0.1), [154, a, 0], 0.036, 0),
            ],
            3,
            i % 4,
        )
    for i in range(count(24)):
        a = i * 137.5
        d = rng.uniform(1.85, 4.25)
        t = rng.uniform(0.03, 0.42) * H
        h = rng.uniform(1.8, 5.75)
        add(
            "orb",
            accent if i % 3 else main,
            [
                key(t, pos(a, d, 0.08), s=0.01, a=0),
                key(t + 0.53, pos(a + 14, d, h * 0.36), s=rng.uniform(0.022, 0.066)),
                key(H - 0.03, pos(a + 29, d * 0.84, h), s=0.012, a=0),
            ],
            3.7,
            2 + i % 2,
        )
    add("dust", accent, [key(H, p), key(D, p, a=0)], 2, 1, "particles", count=22, speed=9, lifetime=1.33)
    add(
        "light",
        main,
        [
            key(0.1, p, a=0),
            key(1, p, a=0.32),
            key(H - 0.06, p, a=0.12),
            key(H + 0.04, p),
            key(H + 0.55, p, a=0),
        ],
        3,
        2,
        "light",
    )
    add("pulse", accent, [key(H - 0.04, a=0), key(H + 0.025), key(H + 0.34, a=0)], 0.75, 2, "screen")
    return dict(
        version=2,
        name=family.title() + "Cast",
        seed=seed,
        style=style,
        brief=brief or family,
        duration=D,
        hit=H,
        markers=dict(Cast=0, Charge=H * 0.58, Impact=H, End=D),
        meshes=meshes,
        layers=layers,
    )
