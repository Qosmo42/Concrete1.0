"""Mythic ornament, independent parallax and traveling light. All details remain editable."""

from math import sin, cos, tau, radians, pi
import random
from design import key


def engrave(g, tri, v):
    # Batch entire planar line drawing in one mesh. No texture or external asset.
    n = g.get("divisions", 36)

    def point(a, r):
        return (r * cos(a), r * sin(a))

    def line(p, q, width):
        dx = q[0] - p[0]
        dz = q[1] - p[1]
        length = (dx * dx + dz * dz) ** 0.5
        if length < 0.00001:
            return
        u = -dz * width / length
        w = dx * width / length
        j = len(v)
        v.extend(
            [
                [p[0] + u, 0, p[1] + w],
                [p[0] - u, 0, p[1] - w],
                [q[0] - u, 0, q[1] - w],
                [q[0] + u, 0, q[1] + w],
            ]
        )
        tri(j, j + 2, j + 1, [0, 1], [1, 0], [0, 0])
        tri(j, j + 3, j + 2, [0, 1], [1, 1], [1, 0])

    def stroke(points, width):
        for a, b in zip(points, points[1:]):
            line(a, b, width)

    for r in (0.73, 0.75, 0.97, 1):
        stroke([point(tau * i / (4 * n), r) for i in range(4 * n + 1)], 0.002)
    for i in range(n):
        a = i * tau / n
        delta = pi / n
        stroke(
            [
                point(a - delta, 0.85),
                point(a, 0.946),
                point(a + delta, 0.85),
                point(a, 0.764),
                point(a - delta, 0.85),
            ],
            0.0027,
        )
        line(point(a, 0.804), point(a, 0.913), 0.005)
        line(point(a, 1.01), point(a, 1.12 if i % 3 == 0 else 1.04), 0.003)
        if i % 3 == 0:
            stroke([point(a - delta, 0.98), point(a, 1.21), point(a + delta, 0.98)], 0.002)
            stroke([point(a, 0.73), point(a + delta * 3, 0.49), point(a + delta * 6, 0.73)], 0.002)
    stroke([point(i * tau / 9, 0.72) for i in range(0, 28, 3)], 0.0018)


def amplify(s, family, tones):
    c, b, g = tones
    sc = s["arena"]["scale"]
    h = s["hit"]
    d = s["duration"]
    rng = random.Random(s["seed"])
    s["tier"] = "mythic"

    def at(a, r, y):
        return [sin(radians(a)) * r, y, cos(radians(a)) * r]

    def add(n, col, power, rank, keys, **extra):
        for k in keys:
            for i in (1, 3):
                k[i] = [x * sc for x in k[i]]
        s["layers"].append(
            dict(
                id="Mythic_" + str(len(s["layers"])),
                mesh=n,
                kind="mesh",
                color=col,
                rank=rank,
                power=power,
                keys=keys,
                **extra,
            )
        )

    pool = s["meshes"]
    pool.update(
        engraving=dict(shape="sigil", divisions=36),
        comet=dict(
            shape="sweep",
            sides=5,
            path=[
                [sin(i * 0.12) * (0.72 + 0.009 * i), 0.034 * i, cos(i * 0.12) * (0.72 + 0.009 * i)]
                for i in range(90)
            ],
            width=0.017,
        ),
        feather=dict(shape="wing", breadth=0.23, bend=0.32, steps=14),
        sunburst=dict(shape="field", pattern="burst", count=416, size=0.0046, seed=s["seed"] + 88),
        gale=dict(
            shape="helix", radius=1, flare=-0.79, width=0.075, turns=1.25, rise=1.8, noise=0.038, steps=144
        ),
    )
    # Rotating rose window suspended behind the focal subject and counter-rotating floor.
    for i in range(2):
        vertical = i == 1
        p = [0, 3.25, -3.86] if vertical else [0, 0.16, 0]
        r = 89 if vertical else 0
        radius = 3.93 if vertical else 5.65
        if family in ("storm", "ice") and vertical:
            p = [0, 7.15, 0]
            r = 0
            radius = 4.28
        if family == "celestial" and vertical:
            p = [0, 5.35, 0]
            r = 9
        add(
            "engraving",
            b if i else c,
            2.68,
            i + 1,
            [
                key(0.09 * h * i, p, s=0.01, a=0),
                key(h * 0.31, p, [r, -37, 0], radius * 0.93, 0.71),
                key(h * 0.86, p, [r, 43 * (-1) ** i, 0], radius, 0.93),
                key(h, p, [r, 56 * (-1) ** i, 0], radius * 0.72, 0.43),
                key(h + (d - h) * 0.24, p, [r, 66, 0], radius * 1.44, 0.78),
                key(d, p, [r, 93, 0], radius * 1.6, 0),
            ],
        )
    # Columns ignite in a stagger and contract just before the main hit.
    for i in range(12):
        a = 30 * i
        t = h * (0.13 + 0.02 * i)
        p = at(a, 5.51, 0.08)
        sy = rng.uniform(2.8, 6.8)
        if p[2] > 2.5:
            sy *= 0.45
        for j in (0, 1):
            sz = 0.15 if j == 0 else 0.53
            add(
                "fxflare",
                b if j == 0 else c,
                4.6 if j == 0 else 1.12,
                1 + j,
                [
                    key(t, p, s=0.01, a=0),
                    key(t + h * 0.12, p, [0, a, 0], [sz, sy, sz], 0.78),
                    key(h * 0.84, p, [0, a, 0], [sz, sy * 0.81, sz], 0.64),
                    key(h, p, [0, a, 0], [sz, 0.68, sz], 0.26),
                    key(h + 0.12 * (d - h), p, [16, a, 0], [sz, sy * 1.28, sz], 0.95),
                    key(d, p, [34, a, 0], [0.04, 0.13, 0.04], 0),
                ],
            )
        add(
            "fxstars",
            b,
            4.6,
            3,
            [
                key(t, p, s=0.02, a=0),
                key(t + h * 0.24, p, [0, a, 0], [0.46, sy, 0.46], 0.9),
                key(h * 0.96, p, [0, a + 184, 0], [0.52, sy * 1.16, 0.52], 0.65),
                key(h + 0.5 * (d - h), p, [14, a + 203, 0], [1.43, sy * 1.35, 1.43], 0),
            ],
        )
    for i in range(6):
        a = i * 60
        add(
            "gale",
            c if i % 2 else g,
            1.65,
            1 + i % 3,
            [
                key(h * 0.05 * i, r=[0, a, 0], s=0.1, a=0),
                key(h * 0.62, r=[0, a + 289, 0], s=[5.38, 3.65, 5.38], a=0.61),
                key(h * 0.94, r=[0, a + 459, 0], s=[1.7, 3.24, 1.7], a=0.47),
                key(h + 0.13 * (d - h), r=[0, a + 555, 0], s=[7.18, 2.71, 7.18], a=0.93),
                key(h + 0.64 * (d - h), r=[0, a + 644, 0], s=[7.66, 1.87, 7.66], a=0),
            ],
            material="frost",
            scroll=0.74,
        )
        add(
            "comet",
            b if i % 2 else c,
            3.65,
            1 + i % 3,
            [
                key(h * 0.082 * i, r=[0, a, 0], s=0.01, a=0),
                key(h * 0.73, r=[0, a + 241, 0], s=[3.91, 1.8, 3.91], a=0.77),
                key(h, r=[0, a + 489, 0], s=[1.31, 0.88, 1.31], a=0.34),
                key(h + 0.37 * (d - h), r=[0, a + 582, 0], s=[5.14, 2.63, 5.14], a=0),
            ],
        )
    for i in range(3):
        add(
            "sunburst",
            [c, b, "fffdf7"][i],
            5.7,
            1 + i,
            [
                key(h * 0.97 + i * 0.03 * (d - h), [0, 2, 0], s=0.01, a=0),
                key(h + 0.15 * (d - h), [0, 1, 0], [0, 120 * i, 0], [6.9, 7.23, 6.9]),
                key(h + 0.72 * (d - h), [0, -0.51, 0], [0, 120 * i + 23, 0], [8.6, 5.52, 8.6], 0),
            ],
        )
    if family in ("storm", "lotus", "wings"):
        for j in (-1, 1):
            for i in range(9):
                p = [j * (1.1 + 0.17 * i), 2.47, -1.88]
                size = 4.96 - i * 0.37
                add(
                    "feather",
                    b if i % 3 == 0 else c,
                    1.17,
                    1 + i % 3,
                    [
                        key(h * 0.26, p, s=0.02, a=0),
                        key(h * 0.6, p, [-97, j * (31 + 7 * i), 0], [1.08, 1.8, size], 0.85),
                        key(h * 0.9, p, [-92, j * (23 + 7 * i), 0], [1.18, 2.1, size], 0.72),
                        key(h + 0.18 * (d - h), p, [-71, j * (55 + 9 * i), 0], [1.22, 2.6, size * 1.27], 0),
                    ],
                    material="silk",
                )
    return s
