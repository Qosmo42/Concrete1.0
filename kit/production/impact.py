"""Batched, disconnected marks for projectile contact, charge and recovery."""

from math import sin, cos, pi, tau
import random


def surface(g, grid, n):
    shape = g["shape"]
    rng = random.Random(g.get("seed", 41))
    if shape == "warning":
        # (distance, half-width, nib thickness). Draw mirrored splines on the local floor.
        paths = [
            [
                (0, 0, 0.78),
                (0.008, 0.24, 1.5),
                (0.03, 0.63, 1.1),
                (0.068, 0.94, 1),
                (0.14, 0.99, 0.65),
                (0.28, 0.985, 1),
                (0.74, 1, 0.75),
                (0.96, 0.98, 0.54),
                (1, 0.57, 0.62),
                (1, 0, 0.45),
            ],
            [
                (0.008, 0, 0.55),
                (0.024, 0.34, 0.85),
                (0.038, 0.61, 0.61),
                (0.079, 0.82, 0.8),
                (0.206, 0.88, 0.26),
                (0.27, 0.952, 0.02),
            ],
            [
                (0.018, 0, 0.41),
                (0.026, 0.16, 0.6),
                (0.062, 0.29, 0.51),
                (0.39, 0.36, 0.31),
                (0.58, 0.45, 0.48),
                (0.92, 0.32, 0.24),
                (0.977, 0, 0.14),
            ],
            [
                (0.031, 0, 0.13),
                (0.09, 0.028, 0.46),
                (0.34, 0.093, 0.38),
                (0.46, 0.131, 0.29),
                (0.675, 0.06, 0.64),
                (0.79, 0, 0.03),
            ],
            [
                (0.32, 0.092, 0.02),
                (0.56, 0.23, 0.21),
                (0.67, 0.22, 0.51),
                (0.723, 0.12, 0.39),
                (0.79, 0, 0.04),
            ],
            [(0.012, 0.4, 0.06), (0.039, 0.94, 0.71), (0.114, 1.025, 0.018)],
            [(0.28, 0.89, 0.02), (0.178, 0.945, 0.6), (0.075, 0.95, 0.02)],
        ]
        for sign in (-1, 1):
            for j, path in enumerate(paths):

                def line(u, v):
                    i = round(u * (len(path) - 1))
                    z, x, w = path[i]
                    a, b = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
                    dx, dz = b[1] - a[1], (b[0] - a[0]) * 3.6
                    norm = (dx * dx + dz * dz) ** 0.5
                    d = (v - 0.5) * g["width"] * w / norm
                    return [
                        sign * (x * (0.714 + 0.29 * z) + d * dz),
                        0.002 * j + 0.004 * v,
                        -z + d * dx / 3.6,
                    ]

                grid(len(path) - 1, 1, line)
    elif shape == "pressure":
        # A single opaque missile body with chipped, longitudinal paint patches.
        mode = g["mode"]
        for j in range({"core": 1, "fire": 27, "rim": 20, "ink": 10}[mode]):
            a0 = tau * j / 13 + rng.uniform(-0.42, 0.42)
            head = rng.uniform(0.22, 0.999)
            tail = max(0.005, head - rng.uniform(0.17, 0.48))
            width = rng.uniform(0.13, 0.50)
            shift = rng.uniform(-0.91, 0.91)

            def profile(u, v):
                f = sin(pi * u) ** 0.61
                a = (
                    tau * v
                    if mode == "core"
                    else a0 + shift * u + (v - 0.5) * width * (0.012 + f) * (1 + 0.45 * cos(15 * u + j))
                )
                z = u if mode == "core" else tail + (head - tail) * u
                r = (0.34 + 0.62 * sin(pi * z) ** 0.48 + 0.21 * z) * (1 - 0.974 * z**13)
                r *= 1 + 0.095 * sin(12 * z + 3 * a) + 0.04 * sin(29 * z + 4 * a)
                if mode != "core":
                    r *= dict(fire=1.025, rim=1.105, ink=1.18)[mode] + 0.098 * f
                return [r * cos(a), r * sin(a), -z]

            if mode == "core":
                grid(n, 24, profile, True)
            else:
                grid(15, 3, profile)
    elif shape == "scatter":
        # Independent batches of tapered chips and flecks with real gaps between them.
        mode = g["mode"]
        for i in range(g["count"]):
            a = rng.random() * tau
            start = rng.uniform(0.12, 0.91)
            length = rng.uniform(0.055, 0.26)
            breadth = rng.uniform(0.008, 0.049)
            tilt = rng.uniform(-0.42, 0.42)
            y = rng.uniform(-0.17, 0.18)

            def chip(u, v):
                tip = 0.003 + sin(pi * u) ** 0.55
                w = (v - 0.5) * breadth * tip
                if mode == "spin":
                    b = a + length * 1.81 * u
                    r = 0.32 + 0.72 * start + 0.13 * u + w * 3.1
                    return [r * cos(b), y + 0.22 * u + 2 * w, r * sin(b)]
                if mode == "spray":
                    r = start + length * u
                    return [r * cos(a) + w * sin(a), r * sin(a) - w * cos(a), y + tilt * u]
                if mode == "wake":
                    r = 0.6 + 0.56 * start
                    return [r * cos(a) + w, r * sin(a) + w * 0.55, -start + u * length]
                if mode == "spall":
                    return [
                        cos(a) * start + w + (u - 0.5) * tilt * 0.7,
                        sin(a) * 0.29 + start + (u - 0.5) * length * 0.32,
                        y * 5 + w + tilt * u,
                    ]
                raise ValueError(mode)

            grid(5, 1, chip)
    elif shape == "basin":
        phase = rng.uniform(0, tau)

        def basin(u, v):
            a = tau * u
            r = 0.002 + 0.998 * v
            h = 0.049 + (0.12 + 0.065 * cos(3 * a + phase + 4 * v) + 0.035 * sin(7 * a + phase)) * v**2
            return [r * cos(a), h, r * sin(a)]

        grid(2 * n, 18, basin, False, True, True)
    elif shape == "eddy":
        # A dished, broken spiral. Broad roots split into separate curled tips.
        for j in range(g["count"]):
            phase = 2 * pi * (j + rng.uniform(-0.16, 0.18)) / g["count"]
            sweep = rng.uniform(1.08, 2.19)
            rise = rng.uniform(0.19, 0.48)
            outer = rng.uniform(0.78, 1.07)
            lean = rng.uniform(-0.25, 0.19)

            def whirl(u, v):
                a = phase + sweep * u + lean * v + 0.065 * sin(u * 16 + phase) * v
                t = sin(pi * u) ** 0.62
                r = 0.44 + 0.477 * u + 0.042 * sin(8 * u + phase)
                r += (
                    g["width"]
                    * (v - 0.48)
                    * (0.031 + t)
                    * (0.87 + 0.16 * cos(16 * u) + 0.051 * sin(32 * u + phase))
                )
                y = 0.063 + 0.026 * sin(a * 4) + rise * (u**7) + (0.57 - r) * 0.051 + v * v * t * 0.216
                return [r * outer * cos(a), y, r * outer * sin(a)]

            grid(n, 6, whirl)
    elif shape == "handCurl":
        # A near-vertical, open ink crescent with tapered echo strokes.
        for j in range(3):

            def curl(u, v):
                a = u * (4.89 - 1.18 * j) + j * 2.47
                taper = 0.004 + sin(pi * u) ** 0.81
                w = [0.194, 0.045, 0.065][j] * taper * (0.57 + 0.36 * sin(3 * u) + 0.075 * cos(14 * u))
                r = 0.71 + u * 0.32 + j * 0.195 + w * (v - 0.5)
                return [r * cos(a), r * sin(a), 0.62 * (u - 0.5) + 0.16 * sin(2 * a) + w * v * 0.56]

            grid(n, 1, curl)
    elif shape == "inkNeedle":
        # Offset cuts meeting at a common point, fine enough to leave sky between them.
        for x, base, top, width in [
            (0, 0, 1, 0.081),
            (0.054, 0.18, 0.74, 0.018),
            (-0.066, 0.27, 0.57, 0.023),
        ]:

            def nib(u, v):
                y = base + u * (top - base)
                r = 0.004 + sin(pi * u) ** 1.31
                cut = x + width * (v - 0.48) * r
                return [cut + 0.04 * y * y, y, cut * 0.75 + 0.045 * u]

            grid(10, 1, nib)
    elif shape == "orbitCut":
        # Local Z is the rotation axis. UV horizontal tracks the angular sweep.
        def sector(u, v):
            a = (u - 0.5) * g["sweep"] + pi / 2
            taper = 0.02 + sin(pi * u) ** 0.61
            across = (v - 0.5) * g["width"] * taper
            r = 1.0 + 0.047 * sin(3 * a + g["phase"]) + 0.015 * sin(8 * a) + 0.21 * across
            depth = g["pitch"] * (0.5 - u) + 0.069 * sin(4 * a + g["phase"]) + across
            return [r * cos(a), r * sin(a), depth]

        grid(n, 4, sector)
    elif shape == "shade":
        # Broken, tapered upward pressure tongues. Local Y is the burst direction.
        for j in range(g["count"]):
            a = 2 * pi * (j + 0.15) / g["count"]
            reach = rng.uniform(0.56, 1.03)
            sign = 1 if j % 2 else -1

            def flame(u, v):
                w = (u - 0.5) * (0.064 + 0.64 * (1 - v) ** 0.64)
                q = (
                    0.39
                    + 0.38 * v * v
                    + sign * 0.21 * sin(v * pi)
                    + w
                    + 0.14 * sign * max(0, (v - 0.71) / 0.29) ** 2
                )
                return [
                    q * cos(a) + w * sin(a),
                    reach * (v - 0.105 * v**14),
                    q * sin(a) - w * cos(a) + 0.08 * sin(v * 6),
                ]

            grid(5, 16, flame)
    elif shape == "gate":

        def sector(u, v):
            a = pi * (u * 1.43 - 0.22)
            f = sin(u * pi) ** 0.5
            w = (0.047 + 0.094 * f + 0.068 * max(0, cos(18 * a)) ** 7) * v * g["width"]
            r = 1 - w + 0.028 * sin(a * 7)
            return [r * cos(a), r * sin(a), 0.036 * sin(a * 5) + w * 1.22]

        grid(n, 4, sector)
    elif shape == "breaker":
        # Fracture an upright shock front into unequal impulse sectors.
        for i in range(g["count"]):
            a0 = pi * (i + rng.uniform(-0.23, 0.38)) / g["count"]
            sweep = rng.uniform(0.62, 1.08) * pi / g["count"]
            drift = rng.uniform(-0.16, 0.15)
            scale = rng.uniform(0.87, 1.045)

            def fan(u, v):
                a = a0 + sweep * u
                h = 0.004 + sin(u * pi) ** 0.59 * (0.23 + 0.12 * cos(8 * u) ** 2)
                r = scale * (1 + 0.036 * sin(10 * a) - h * v * g["width"])
                return [cos(a) * r, sin(a) * r, drift + 0.12 * cos(a) - h * (0.36 + v)]

            grid(10, 3, fan)
    elif shape == "scythe":

        def claw(u, v):
            a = 2.47 * u
            f = 0.005 + sin(pi * u) ** 0.58
            r = (
                0.807
                + 0.173 * u
                + 0.017 * sin(19 * u)
                + v * f * g["width"] * (1 + 0.27 * cos(14 * u) + 0.42 * max(0, sin(44 * u)) ** 6)
            )
            return [r * cos(a), 0.009 + 0.356 * u**7 + 0.099 * f * v + 0.028 * sin(a * 7), r * sin(a)]

        grid(n, 3, claw)
    elif shape == "remnant":

        def blade(u, v):
            h = 0.017 + sin(pi * u) ** 0.67 * (0.87 + 0.13 * sin(13 * u))
            return [cos(tau * v) * h, sin(tau * v) * h, -u]

        grid(n, 8, blade, True)
