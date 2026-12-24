"""Indexed Y-up meshes in studs. Seams carry per-corner UVs. Anchors stay at the design origin."""

import math, random
from math import cos, sin, pi, tau


def sub(a, b):
    return [x - y for x, y in zip(a, b)]


def cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def unit(a):
    if math.hypot(*a) < 1e-7:
        raise ValueError("degenerate path or zero axis")
    return [x / math.hypot(*a) for x in a]


def geom(g):
    k = g["shape"]
    n = g.get("steps", 48)
    m = g.get("sides", 6)
    v = []
    faces = []
    uv = []
    if not 3 <= n <= 256 or not 3 <= m <= 64:
        raise ValueError("steps / sides")

    def tri(a, b, c, x, y, z):
        faces.append([a, b, c])
        uv.append([x, y, z])

    def grid(N, M, fn, wrap=False, loop=False, polar=False):
        start = len(v)
        for i in range(N + int(not loop)):
            for j in range(M + int(not wrap)):
                v.append(fn(i / N, j / M))

        def vertex(i, j):
            return start + (i % N if loop else i) * (M + int(not wrap)) + (j % M if wrap else j)

        def coord(i, j):
            if polar:
                return [
                    0.5 + 0.49 * (0.002 + 0.998 * j / M) * cos(tau * i / N),
                    0.5 + 0.49 * (0.002 + 0.998 * j / M) * sin(tau * i / N),
                ]
            return [i / N, j / M]

        for i in range(N):
            for j in range(M):
                order = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                for seq in [(0, 1, 2), (0, 2, 3)]:
                    tri(*[vertex(*order[q]) for q in seq], *[coord(*order[q]) for q in seq])

    def sweep(path, widths):
        previous = None
        for i, pt in enumerate(path):
            tangent = unit(sub(path[min(i + 1, len(path) - 1)], path[max(i - 1, 0)]))
            if previous is None or math.hypot(*cross(previous, tangent)) < 0.01:
                previous = [0, 1, 0] if abs(tangent[1]) < 0.93 else [1, 0, 0]
            b = unit(cross(previous, tangent))
            a = cross(tangent, b)
            previous = a
            frames.append((a, b))

        def sample(u, w):
            i = round(u * (len(path) - 1))
            a, b = frames[i]
            return [x + widths[i] * (y * cos(tau * w) + z * sin(tau * w)) for x, y, z in zip(path[i], a, b)]

        grid(len(path) - 1, m, sample, True)

    frames = []
    if k in ("band", "ring", "helix", "flame", "wave", "ribbon", "disc"):
        turns = g.get("turns", 1.45 if k == "helix" else 1)
        thickness = g.get("width", 0.06)

        def arc(u, w):
            a = tau * turns * u
            r = (
                g.get("radius", 1)
                + g.get("flare", 0.65 if k == "helix" else 0) * u
                + g.get("noise", 0) * (0.6 * sin(7 * a) + 0.25 * cos(17 * a) + 0.15 * cos(11 * a))
            )
            y = g.get("rise", 2.6 if k == "helix" else 0) * u
            if k == "ring":
                r += thickness * cos(tau * w)
                y += thickness * sin(tau * w)
            elif k == "disc":
                r *= 0.002 + 0.998 * w
            elif k == "helix":
                y += (w - 0.5) * thickness * (0.18 + 0.82 * sin(pi * u) ** 0.45)
                r += (w - 0.5) * 0.18
            else:
                taper = sin(pi * u) ** 0.52 if turns != 1 or k == "ribbon" else 1
                r += thickness * (w - 0.5) * (0.02 + 0.98 * taper)
                if k == "flame":
                    r += w * w * thickness * (0.46 * sin(a * 14) + 0.4 * sin(25 * a) + 0.17 * sin(37 * a))
                y += w * g.get("lift", 0) + g.get("curl", 0) * sin(a * 4 + w)
            return [r * cos(a), y, r * sin(a)]

        grid(
            n,
            m if k == "ring" else 4,
            arc,
            k == "ring",
            turns == 1 and k not in ("helix", "ribbon") and not g.get("flare") and not g.get("rise"),
            k == "disc" and g.get("uv") == "polar",
        )
    elif k in ("petal", "leaf", "wing"):

        def petal(u, w):
            x = 2 * w - 1
            width = 0.01 + g.get("breadth", 0.42) * max(0, sin(u * pi)) ** 0.67 * (0.75 + 0.45 * u)
            return [
                x * width,
                g.get("bend", 0.53) * u**2
                + 0.16 * abs(x) ** 1.6 * sin(pi * u)
                + 0.026 * cos(9 * x) * u * sin(pi * u),
                u,
            ]

        grid(n, 10, petal)
    elif k in ("bolt", "sweep", "root", "vine", "branch"):
        rng = random.Random(g.get("seed", 2))
        path = g.get("path")
        if not path:
            path = [
                [0.13 * sin(i * 0.47) + rng.uniform(-0.07, 0.07), 0.05 * cos(i * 0.6), i / n * 3]
                for i in range(n + 1)
            ]
        sweep(
            path,
            g.get(
                "radii",
                [
                    g.get("width", 0.05) * (0.03 + 0.97 * (1 - i / (len(path) - 1)))
                    for i in range(len(path))
                ],
            ),
        )
    elif k in ("stone", "shard", "crystal", "blade", "spike", "pillar", "loft"):
        rng = random.Random(g.get("seed", 7))
        rings = g.get("sections")
        if not rings:
            profile = g.get(
                "profile",
                {
                    "stone": [[0.56, -0.55], [1, -0.16], [0.88, 0.44], [0.36, 0.76]],
                    "blade": [[0.075, 0], [0.105, 0.12], [0.06, 0.86], [0.001, 1]],
                    "pillar": [[1, 0], [1, 1]],
                }.get(k, [[0.09, 0], [0.18, 0.16], [0.15, 0.65], [0.003, 1]]),
            )
            rings = []
            for radius, y in profile:
                rings.append(
                    [
                        [
                            radius * cos(i * tau / m) * (rng.uniform(0.68, 1.32) if k == "stone" else 1),
                            y + (rng.uniform(-0.06, 0.06) if k == "stone" else 0),
                            radius * sin(i * tau / m) * (0.34 if k == "blade" else 1),
                        ]
                        for i in range(m)
                    ]
                )
        m = len(rings[0])
        assert all(len(row) == m for row in rings)
        grid(len(rings) - 1, m, lambda u, w: rings[round(u * (len(rings) - 1))][round(w * m)], True)
        for j in [0, len(rings) - 1]:
            start = j * m

            def cap(i):
                return [0.5 + 0.49 * cos(tau * i / m), 0.5 + 0.49 * sin(tau * i / m)]

            for i in range(1, m - 1):
                ids = [0, i, i + 1] if j == 0 else [0, i + 1, i]
                tri(*[start + z for z in ids], *[cap(z) for z in ids])
    elif k in ("orb", "dome", "bubble"):

        def sphere(u, w):
            a = tau * u
            b = (0.001 + 0.998 * w) * pi / 2 if k == "dome" else (w - 0.5) * (pi - 0.002)
            return [cos(b) * cos(a), sin(b), cos(b) * sin(a)]

        grid(n, max(m, 12), sphere, False, True)
    elif k in (
        "nib",
        "plume",
        "spear",
        "split",
        "brush",
        "flick",
        "inkjet",
        "screenprint",
        "stamp",
        "dustbank",
    ):
        from lance import surface

        surface(g, grid, n)
    elif k in (
        "handCurl",
        "inkNeedle",
        "orbitCut",
        "basin",
        "eddy",
        "shade",
        "gate",
        "warning",
        "pressure",
        "scatter",
        "breaker",
        "scythe",
        "remnant",
    ):
        import impact

        impact.surface(g, grid, n)
    elif k == "cut":

        def cut(u, w):
            tip = 0.002 + math.sin(pi * u) ** 0.81
            return [
                (u - 0.5) * 2,
                g.get("bend", 0.16) * (2 * u - 1) ** 2 + (w - 0.5) * tip * g.get("width", 0.055),
                0.032 * sin(pi * u) * sin(pi * w),
            ]

        grid(n, 4, cut)
    elif k == "sigil":
        from grand import engrave

        engrave(g, tri, v)
    elif k == "field":
        rng = random.Random(g.get("seed", 0))
        mode = g.get("pattern", "halo")
        for i in range(g["count"]):
            a = rng.random() * tau
            r = rng.uniform(0.94, 1.04) if mode == "halo" else rng.uniform(0.25, 1.2)
            y = rng.gauss(0, 0.033) if mode == "halo" else rng.random() ** 1.35
            if mode == "spiral":
                a = y * 9 + pi * (i % 2) + rng.gauss(0, 0.16)
                r = 0.38 + y * 0.66 + rng.gauss(0, 0.06)
            x, z = cos(a) * r, sin(a) * r
            size = g.get("size", 0.012) * rng.uniform(0.3, 1.4)
            ux, uy, uz = (
                (cos(a) * size * 5, size * y * 5, sin(a) * size * 5)
                if mode == "burst"
                else (0, size * 1.65, 0)
            )
            wx, wz = size * cos(3 * a), size * sin(3 * a)
            idx = len(v)
            v.extend(
                [
                    [x + ux, y + uy, z + uz],
                    [x + wx, y, z + wz],
                    [x - ux, y - uy, z - uz],
                    [x - wx, y, z - wz],
                ]
            )
            tri(idx, idx + 1, idx + 2, [0.5, 1], [1, 0.5], [0.5, 0])
            tri(idx, idx + 2, idx + 3, [0.5, 1], [0.5, 0], [0, 0.5])
            if mode == "stars":
                v.extend(
                    [
                        [x - size * 2, y, z],
                        [x, y + size * 0.29, z],
                        [x + size * 2, y, z],
                        [x, y - size * 0.29, z],
                    ]
                )
                tri(idx + 4, idx + 5, idx + 6, [0, 0.5], [0.5, 1], [1, 0.5])
                tri(idx + 4, idx + 6, idx + 7, [0, 0.5], [1, 0.5], [0.5, 0])
    elif k == "mesh":
        v = g["vertices"]
        faces = g["triangles"]
        uv = g["uv"]
    else:
        raise ValueError("unknown mesh " + k)
    if k in ("orb", "dome", "bubble", "ring"):
        for f, t in zip(faces, uv):
            f.reverse()
            t.reverse()
    if not faces or len(faces) != len(uv) or len(faces) > 19000:
        raise ValueError("check face and UV count or split mesh")
    for face, t in zip(faces, uv):
        if len(face) != 3 or min(face) < 0 or max(face) >= len(v) or len(t) != 3:
            raise ValueError("invalid indices")
        a, b, c = [v[i] for i in face]
        if math.hypot(*cross(sub(b, a), sub(c, a))) < 1.0e-10:
            raise ValueError("degenerate face " + k)
        if (
            abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]))
            < 1e-12
        ):
            raise ValueError("collapsed UV")
    lo, hi = ([fn(cols) for cols in zip(*v)] for fn in [min, max])
    return dict(
        vertices=v,
        triangles=faces,
        uv=uv,
        center=[(a + b) / 2 for a, b in zip(lo, hi)],
        size=sub(hi, lo),
        shape=k,
    )
