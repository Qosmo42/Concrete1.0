def build(cfg, info, rows):
    casts = cfg["casts"]
    D = info["duration"]
    Y = cfg.get("centerY", 4.7)
    seed = cfg.get("seed", 731)
    rng = random.Random(seed)
    if not casts:
        raise ValueError("Set reviewed cast timings")
    hit = casts[0]["open"]
    M = dict(Cast=0, Show=casts[0]["pull"] + 0.17, Impact=hit, End=D)
    s = dict(
        name=cfg.get("name", "RiftGate"),
        seed=seed,
        version=2,
        duration=D,
        hit=hit,
        markers=M,
        layers=[],
        meshes={},
        studioStage=True,
        fixedView=True,
        intent=dict(
            family="rift_gate",
            description="Paired articulated pulls around a persistent opening",
        ),
    )
    geo = s["meshes"]
    geo.update(Sun=loop_shape(0), Ragged=loop_shape(1, seed), Veil=plane())
    for grip in range(2):
        for key, g in zip(["Hide", "Claw", "Sinew"], hand(grip)):
            geo[key + str(grip)] = g
    red = cfg.get("red", "ff071c")
    hot = cfg.get("hotColor", "ffb6b7")
    for j, c in enumerate(casts):
        start, grab, pull, op, shut, release, end = [
            c[k] for k in ("start", "grab", "pull", "open", "shut", "release", "end")
        ]
        if not 0 <= start < grab < pull < op < shut < release < end <= D:
            raise ValueError("invalid cast times")
        lead = [
            r for r in rows if start + 0.14 <= r["t"] < grab - 0.06 and r["strokes"]
        ]
        axes = [
            (180 - q[4]) % 180
            for r in lead
            for q in r["strokes"]
            if q[2] > 0.1 and q[3] < 0.05
        ]
        angle = (
            float(np.median([z - 180 if z > 165 else z for z in axes])) if axes else 0.0
        )
        a = c.get("angle", round(angle))
        u = cos(radians(a))
        v = sin(radians(a))
        span = (
            float(
                np.percentile(
                    [
                        np.hypot(
                            r["bbox"][2],
                            r["bbox"][3] * info["size"][1] / info["size"][0],
                        )
                        for r in lead
                    ],
                    85,
                )
            )
            if lead
            else 0.3
        )
        length = c.get("length", 15 * span)
        s.setdefault("fit", []).append(
            dict(
                axis=angle,
                span=span,
                observations=len(lead),
                selectedAxis=a,
                halfLength=length,
            )
        )
        side = c.get("extent", 2.4)
        tag = "Gate%d_" % (j + 1)
        M.update(
            {tag + k: c[k] for k in ("grab", "pull", "open", "shut", "release", "end")}
        )
        radius = c.get("radius", 2.12)

        def add(n, g, keys, col, pow, rank=0, mat="flat", **kw):
            s["layers"].append(
                dict(
                    id=tag + n,
                    mesh=g,
                    kind="mesh",
                    keys=keys,
                    color=col,
                    power=pow,
                    rank=rank,
                    material=mat,
                    radiant=mat != "flat",
                    fallbackAlpha=0 if mat != "flat" else 1,
                    **kw,
                )
            )

        def at(t, w, h, z, rot=0, b=1, x=0, y=0):
            return K(t, [x, Y + y, z], [0, 0, rot], [w, h, 1], b)

        cut = Solid()
        bend = c.get("bow", 0)
        pipe(
            cut,
            [
                (
                    i / 48,
                    bend * ((i / 48) ** 2 - 0.37),
                    0,
                    0.013 * (1 - 0.7 * abs(i / 48)),
                    0.028,
                )
                for i in range(-48, 49)
            ],
            6,
        )
        geo[tag + "Incision"] = cut.json()
        slit = [
            (start, 0.055, 0.1),
            (start + 0.145, 1, 1),
            (grab, 1, 1),
            (grab + 0.17, 0.98, 0),
            (release - 0.065, 0.98, 0),
            (release + 0.06, 1, 1),
            (end - 0.12, 1, 1),
            (end, 0.23, 0),
        ]
        add(
            "Slash",
            tag + "Incision",
            [at(t, w * length, 3.5, 0.16, a, b) for t, w, b in slit],
            hot,
            6,
        )
        add(
            "CutLight",
            "Veil",
            [at(t, length * 1.33 * w, 0.52, -0.18, a, b) for t, w, b in slit],
            red,
            0.81,
            1,
            "falloff",
        )
        curve = [
            (grab - 0.065, 0.025, 0),
            (grab + 0.09, 0.15, 1),
            (pull - 0.16, 0.235, 1),
            (pull, 0.7, 1),
            (pull + 0.16, 1, 1),
            (op - 0.15, 1.1, 1),
            (op - 0.06, 2.05, 1),
            (op, 3.15, 0.8),
            (op + 0.085, 3.9, 0),
            (shut - 0.07, 3.95, 0),
            (shut, 3.3, 0.94),
            (shut + 0.17, 1.93, 1),
            (release - 0.3, 1, 1),
            (release - 0.12, 0.52, 1),
            (release, 0.165, 1),
            (release + 0.13, 0.024, 0),
        ]
        curve = sorted(curve)

        def rim(t, f, b, m, z):
            return at(
                t,
                length * m * (1 + 0.065 * min(1, f) + max(0, f - 1) * 0.19),
                side * f * m,
                z,
                a + sin(t * 19) * min(f, 1) * 1.7,
                b,
            )

        add(
            "Tear",
            "Ragged",
            [rim(t, f, b, 1, 0.05) for t, f, b in curve],
            hot,
            cfg.get("edgePower", 5),
        )
        # Two irregular branches of plasma per sector on a separate depth plane.
        spark = Solid()
        for _ in range(42):
            angle = rng.random() * tau
            strand = []
            for i in range(10):
                th = angle + 0.012 * i
                radius0 = 0.89 + 0.14 * rng.random() + 0.07 * sin(th * 11)
                strand.append(
                    (
                        radius0 * cos(th),
                        radius0 * sin(th),
                        rng.uniform(-0.05, 0.05),
                        0.0035 * (1 - 0.7 * abs(i - 5) / 5),
                    )
                )
            pipe(spark, strand, 3)
        geo[tag + "Arc"] = spark.json()
        add(
            "Whiskers",
            tag + "Arc",
            [rim(t, f, b, 1.09, 0.32) for t, f, b in curve],
            "ff4a49",
            3.55,
            2,
        )
        add(
            "Gas",
            "Veil",
            [rim(t, f + 0.09, b, 1.31, -0.23) for t, f, b in curve],
            red,
            cfg.get("wirePower", 1.55),
            0,
            "riftWire",
        )
        # Gate the entire luminous stack on the actual aperture, including its halo.
        # An invisible key exactly at clearance prevents backward interpolation.
        clear = op + min(0.04, (shut-op)*0.1)
        fade = min(shut+0.09, c.get("ringEnd",release),release)
        if fade <= shut:
            raise ValueError("ringEnd must follow shut")
        ring = [
            (op, 0.42, 0),
            (clear, 0.58, 0),
            (clear+min(0.045,(shut-op)*0.12), 0.91, 0.68),
            (clear+min(0.083,(shut-op)*0.25), 1.12, 1),
            (clear+min(0.185,(shut-op)*0.5), 1, 1),
            (shut, 1, 1),
            (fade, 0.46, 0),
        ]
        M[tag+"reveal"] = clear
        add(
            "CoronaFill",
            "Veil",
            [rim(t, f + 0.25, b, 1.49, -0.50) for t, f, b in curve],
            red,
            1.12,
            1,
            "riftFog",
        )
        add(
            "Circle",
            "Sun",
            [at(t, radius * f, radius * f, 0.13, t * 55, b) for t, f, b in ring],
            cfg.get("coreColor", "ffd8d6"),
            cfg.get("power", 5),
        )
        add(
            "Rays",
            "Veil",
            [
                at(t, radius * f * 1.91, radius * f * 1.91, 0.08, t * 65, b)
                for t, f, b in ring
            ],
            cfg.get("sun", "ff3b48"),
            cfg.get("sunPower", 2.2),
            0,
            "riftSun",
        )
        add(
            "LightLeak",
            "Veil",
            [
                at(t, radius * f * 2, radius * f * 2, -0.12, -t * 24, b)
                for t, f, b in ring
            ],
            red,
            0.29,
            1,
            "riftWire",
        )
        fog = [
            (grab - 0.12, 0.14, 0),
            (grab + 0.13, 0.2, 0.55),
            (pull, 0.31, 0.9),
            (op - 0.12, 0.42, 0.95),
            (op + 0.13, 1, 1),
            (shut, 0.98, 0.95),
            (release, 0.42, 0.7),
            (end - 0.1, 0.18, 0),
        ]
        add(
            "Sky",
            "Veil",
            [at(t, 23 * f, 11 * f, -2, t * 0.74, b) for t, f, b in fog],
            red,
            cfg.get("fogPower", 0.78) if not cfg.get("world") else 0.24,
            0,
            "riftFog",
        )
        add(
            "Drift",
            "Veil",
            [at(t, 17 * f, 9 * f, -1.8, -t * 2, b, sin(t) * 2) for t, f, b in fog],
            red,
            0.14 if cfg.get("world") else 0.27,
            2,
            "riftFog",
        )
        s["layers"].append(
            dict(
                kind="light",
                id=tag + "Bounce",
                color=red,
                power=2.65,
                rank=1,
                keys=[K(t, [0, Y, 2], a=b) for t, f, b in fog],
            )
        )
        for sign, which in [(1, "L"), (-1, "R")]:

            def pose(t, f, size, twist=0):
                d = sign * side * f
                offset = sign * 0.43
                return K(
                    t,
                    [offset * u - d * v, Y + offset * v + d * u, 0.61 + 0.65 * size],
                    [0, 0, a + (180 if sign < 0 else 0) + twist],
                    [
                        max(0.005, size) * cfg.get("handSize", 1.14) * k
                        for k in (1.19, 1, 1.22)
                    ],
                    min(1, size * 2),
                )

            seq = [
                (grab - 0.06, 0, 0.005, -24),
                (grab + 0.12, 0.015, 0.87, -14),
                (pull - 0.18, 0.086, 1, -6),
                (pull, 0.54, 1, 3),
                (pull + 0.16, 0.85, 1, 6),
                (op - 0.125, 0.91, 1, 1),
                (op - 0.025, 1.68, 0.95, -9),
                (op + 0.04, 1.93, 0.005, -18),
                (shut - 0.04, 1.97, 0.005, -19),
                (shut + 0.13, 1.41, 0.95, 6),
                (release - 0.31, 0.91, 1, 2),
                (release - 0.11, 0.39, 1, -9),
                (release, 0.16, 0.96, -4),
                (release + 0.136, 0.04, 0.005, -26),
            ]
            seq.sort()
            for grip in [0, 1]:
                keys = []
                for t, f, size, twist in seq:
                    k = pose(t, f, size, twist)
                    if grip != int(pull - 0.19 <= t < release + 0.02):
                        k[4] = 0
                    if op + 0.025 <= t <= shut:
                        k[4] = 0
                    keys.append(k)
                add(
                    which + "Hand" + str(grip),
                    "Hide" + str(grip),
                    keys,
                    "53101b",
                    0.55,
                    finish="Wrap",
                    essential=True,
                )
                add(
                    which + "Talons" + str(grip),
                    "Claw" + str(grip),
                    keys,
                    "c24c44",
                    0.62,
                    finish="Steel",
                    essential=True,
                )
                add(
                    which + "Veins" + str(grip),
                    "Sinew" + str(grip),
                    keys,
                    "ff4931",
                    1.17,
                    1,
                )
        for i, t in enumerate(
            [pull - 0.12, pull + 0.14, op - 0.05, op + 0.3, shut, release - 0.24]
        ):
            s["layers"].append(
                dict(
                    id=tag + "Seeds" + str(i),
                    kind="particles",
                    rank=0 if i in (2, 4) else 2,
                    keys=[K(t, [0, Y, 0.53]), K(t + 0.07, [0, Y, 0.53], a=0)],
                    speed=12,
                    speedMin=4,
                    drag=1.23,
                    count=63,
                    color="ff7169",
                    power=4,
                    lifetime=0.49,
                    lifetimeMin=0.22,
                    width=0.051,
                    spread=[360, 360],
                    sequences={"Size": [[0, 0.002], [0.175, 0.062], [1, 0.002]]},
                )
            )
        dots = Solid()
        for i in range(113):
            phi = rng.random() * tau
            d = rng.uniform(2.1, 17)
            x = d * cos(phi)
            y = d * sin(phi) * 0.57
            z = rng.uniform(-2, 2)
            r = rng.uniform(0.007, 0.029)
            idx = len(dots.v)
            dots.v.extend([[x - r, y, z], [x, y + r, z], [x + r, y, z], [x, y - r, z]])
            dots.face([idx, idx + 2, idx + 1], [[0, 0], [1, 0], [0.5, 1]])
            dots.face([idx, idx + 3, idx + 2], [[0, 1], [0.5, 0], [1, 1]])
        geo[tag + "Dust"] = dots.json()
        add(
            "Fireflies",
            tag + "Dust",
            [at(t, 0.64 + 0.4 * f, 0.71 + 0.33 * f, 0.51, 4 * t, b) for t, f, b in fog],
            "ff7674",
            4.4,
            1,
        )
    return s


from math import sin, cos, radians, tau
import random
import numpy as np
from arsenal import Solid
from design import key as K


def pipe(obj, path, n=7, loop=False):
    base = len(obj.v)
    xyz = np.array([p[:3] for p in path], float)
    N = len(path)
    up = np.array((0.0, 0.0, 1.0))
    for i, p in enumerate(path):
        tangent = (
            xyz[(i + 1) % N if loop else min(i + 1, N - 1)]
            - xyz[(i - 1) % N if loop else max(i - 1, 0)]
        )
        tangent /= np.linalg.norm(tangent)
        if abs(np.dot(up, tangent)) > 0.98:
            up = np.array([1.0, 0.0, 0.0])
        side = np.cross(up, tangent)
        side /= np.linalg.norm(side)
        up = np.cross(tangent, side)
        for j in range(n):
            a = tau * j / n
            obj.v.append(
                (xyz[i] + p[3] * cos(a) * side + p[-1] * sin(a) * up).round(6).tolist()
            )
    for i in range(N if loop else N - 1):
        for j in range(n):
            a = base + i * n + j
            b = base + i * n + (j + 1) % n
            c = base + (i + 1) % N * n + j
            d = base + (i + 1) % N * n + (j + 1) % n
            uv = [
                [j / n, i / N],
                [(j + 1) / n, i / N],
                [j / n, (i + 1) / N],
                [(j + 1) / n, (i + 1) / N],
            ]
            obj.face([a, b, c], uv[:3])
            obj.face([b, d, c], [uv[1], uv[3], uv[2]])
    if not loop:
        for at in [0, N - 1]:
            for j in range(1, n - 1):
                tri = [base + at * n + k for k in [0, j, j + 1]]
                obj.face(tri if at else tri[::-1], [[0, 0], [1, 0], [0, 1]])


def hand(grip):
    body, bone, runes = Solid(), Solid(), Solid()
    body.loft(
        [
            (0, -1.32, -0.46, 0.22, 0.16),
            (0, -0.94, -0.21, 0.37, 0.29),
            (0, -0.63, -0.09, 0.34, 0.24),
            (-0.03, -0.18, 0, 0.55, 0.3),
            (0, 0.22, 0, 0.62, 0.26),
            (0, 0.46, 0, 0.5, 0.2),
        ],
        10,
    )
    for i, (offset, L) in enumerate(
        zip([-0.455, -0.148, 0.169, 0.467], [1.16, 1.36, 1.21, 0.9])
    ):

        def x(f):
            return offset * (1 + f * (0.76 - 0.38 * grip)) - 0.1 * f * f

        def y(f):
            return 0.32 + f * L

        def z(f):
            return 0.035 + 0.55 * f - 1.18 * grip * f**3

        R = [0.184, 0.194, 0.177, 0.158][i]
        path = [
            (x(f), y(f), z(f), R * w)
            for f, w in [
                (0, 0.9),
                (0.11, 1.11),
                (0.23, 0.82),
                (0.45, 0.76),
                (0.53, 0.97),
                (0.61, 0.8),
                (0.77, 0.64),
                (0.84, 0.78),
                (0.95, 0.51),
            ]
        ]
        pipe(body, path, 8)
        pipe(
            bone,
            [
                (x(0.82), y(0.82), z(0.82) + 0.043, R * 0.62),
                (x(1), y(1), z(1), 0.097),
                (x(1) - 0.048, y(1) + 0.17 - 0.13 * grip, z(1) - 0.21, 0.053),
                (x(1) - 0.19, y(1) + 0.23 - 0.45 * grip, z(1) - 0.49, 0.006),
            ],
        )
        pipe(
            body,
            [
                (offset * 0.32, -0.83, 0.114, 0.038),
                (offset * 0.64, -0.26, 0.228, 0.065),
                (offset, 0.13, 0.208, 0.089),
                (offset, 0.39, 0.12, 0.05),
            ],
        )
        pipe(
            runes,
            [
                (offset * 0.44, -0.58, 0.167, 0.009),
                (offset * 0.77, -0.06, 0.294, 0.023),
                (offset, 0.22, 0.263, 0.009),
                (x(0.21), y(0.21), z(0.21) + R * 0.8, 0.014),
                (x(0.53), y(0.53), z(0.53) + R * 0.95, 0.024),
                (x(0.78), y(0.78), z(0.78) + R * 0.65, 0.005),
            ],
            4,
        )
        for f in (0.45, 0.79):
            pipe(
                runes,
                [
                    (x(f) - R * 0.64, y(f), z(f) + 0.073, 0.008),
                    (x(f), y(f) + 0.027, z(f) + R * 0.86, 0.016),
                    (x(f) + 0.08, y(f), z(f) + 0.061, 0.005),
                ],
                4,
            )
    pipe(
        body,
        [
            (-0.29, -0.37, -0.016, 0.224),
            (-0.62, -0.11, -0.1, 0.19),
            (-0.92, 0.18, -0.14, 0.158),
            (-1, 0.47, -0.1, 0.123),
            (-1 + 0.1 * grip, 0.71, 0.02, 0.094),
        ],
        8,
    )
    pipe(
        bone,
        [
            (-1, 0.54, -0.06, 0.107),
            (-1 + 0.11 * grip, 0.78, 0.02, 0.1),
            (-0.84 + 0.14 * grip, 0.95, 0.05, 0.055),
            (-0.61, 0.98, 0.01, 0.006),
        ],
    )
    for side in (-1, 1):
        for i in range(3):
            x = side * (0.26 + 0.08 * i)
            y = -1 + 0.28 * i
            pipe(
                bone,
                [
                    (x * 0.73, y, -0.12, 0.116),
                    (x, y - 0.08, 0.02, 0.092),
                    (x + side * 0.21, y - 0.34, 0.19, 0.006),
                ],
                6,
            )
    return body.json(), bone.json(), runes.json()


def loop_shape(jag, seed=0):
    rng = random.Random(seed)
    s = Solid()
    profile = []
    for i in range(192):
        t = i * tau / 192
        f = 1 + jag * (
            0.021 * sin(9 * t + 0.8)
            + 0.018 * sin(17 * t)
            + 0.024 * sin(4 * t + 0.2)
            + rng.uniform(-0.014, 0.014)
        )
        x = cos(t)
        y = sin(t)
        x *= 1 + jag * 0.25 * y * y
        profile.append(
            (
                x * f,
                y * f * (1 + jag * 0.44 * x * x),
                0.021 * jag * sin(t * 11),
                (0.069 - 0.049 * jag) * (1 + jag * rng.uniform(-0.21, 0.32)),
            )
        )
    pipe(s, profile, 6, True)
    return s.json()


def plane():
    return dict(
        shape="mesh",
        vertices=[[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], [0, 0, 0.04]],
        triangles=[[i, (i + 1) % 4, 4] for i in range(4)],
        uv=[
            [[0, 1], [1, 1], [0.5, 0.5]],
            [[1, 1], [1, 0], [0.5, 0.5]],
            [[1, 0], [0, 0], [0.5, 0.5]],
            [[0, 0], [0, 1], [0.5, 0.5]],
        ],
    )


def portable(spec):
    # Keep the full library for imported templates, compact embedded editor previews.
    from copy import deepcopy
    from geometry import geom

    result = deepcopy(spec)
    for k, m in result["geometry"].items():
        if k in ("Veil", "Cinders", "Heavens", "GroundUV", "Stardust") or k.endswith(
            "_Dust"
        ):
            continue
        m["closed"] = True
        m["uv"] = [[[0, 0], [1, 0], [0, 1]]] * len(m["triangles"])
        if k in ("Sun", "Ragged") or k.endswith(("_Arc", "_Incision")):
            points = np.array(m["vertices"]).reshape(
                (-1, 3 if k.endswith("_Arc") else 6, 3)
            )
            centers = points.mean(1)
            radii = np.linalg.norm(points[:, 0] - centers, axis=1)
            pts = [[*p, r] for p, r in zip(centers, radii)]
            obj = Solid()
            if k.endswith("_Arc"):
                for i in range(0, len(pts), 30):
                    pipe(obj, pts[i : i + 10 : 2], 3)
            elif k.endswith("_Incision"):
                pipe(obj, pts[::4], 4)
            else:
                pipe(obj, pts[:: 3 if k == "Sun" else 2], 5, True)
            lite = geom(obj.json())
            # Preserve original pivot and extents for either template path.
            ratio = np.array(m["size"]) / np.maximum(lite["size"], 1e-8)
            m["vertices"] = (
                ((np.array(lite["vertices"]) - lite["center"]) * ratio + m["center"])
                .round(6)
                .tolist()
            )
            m["triangles"] = lite["triangles"]
            m["uv"] = m["uv"][: len(m["triangles"])]
    if result.get("world") and result.get("softMasks", {}).get("nebula"):
        # Combine the cloud textures to limit transparent sky overdraw and keep a solid night behind them.
        masks = result["softMasks"]

        def unpack(mask):
            return np.array([int(c, 16) for c in mask["alpha"]])

        pixels = unpack(masks["nebula"])
        if "filaments" in masks:
            pixels = np.minimum(15, pixels + unpack(masks.pop("filaments")) // 2)
        masks["nebula"].update(alpha="".join(format(n, "x") for n in pixels))
        result["layers"] = [l for l in result["layers"] if l["id"] != "WorldFilaments"]
        for l in result["layers"]:
            if l["id"] == "WorldNebula":
                l["gameAlpha"] = 0.63
    for l in result["layers"]:
        if l["id"] == "SoilUplight":
            l["gamePower"] = 1.2
        if l["id"] == "SoilSplinters":
            l.update(color="ff9897", gameAlpha=0.85)
        if l.get("material") == "starGas":
            l["gameAlpha"] = 0.26 if l["id"] == "SoilVeins" else 0.2
        if l.get("material") == "riftFog":
            l["gameAlpha"] = 0.24
        if l.get("material") == "riftSun":
            l.update(color="ff8e8b", gameAlpha=0.81)
        if l["id"].endswith("_LightLeak"):
            l["gameAlpha"] = 0.065
    return result
