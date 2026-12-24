"""World-space celestial field. No source footage, camera rotation or scripted pan."""

from math import tau, sin, cos
from random import Random
from design import key
from arsenal import Solid


def stars(seed, count):
    cloud = Solid()
    rng = Random(seed)
    for _ in range(count):
        theta = rng.random() * tau
        phi = rng.uniform(-1.53, 1.53)
        size = 0.0006 + 0.0023 * rng.random() ** 3
        offset = len(cloud.v)
        for i, j in ((-1, -0.5), (1, -0.5), (0, 1.25)):
            u = theta + i * size / cos(phi)
            v = phi + j * size
            cloud.v.append([cos(u) * cos(v), sin(v), sin(u) * cos(v)])
        cloud.face([offset, offset + 1, offset + 2], [[0, 0], [1, 0], [0.5, 1]])
    return cloud.json()


def install(s, cfg):
    world = cfg.get("world")
    if not world:
        return
    r = world.get("radius", 768)
    if not 120 <= r <= 960:
        raise ValueError("domain radius 120..960 studs")
    keys = []
    for start, full, fade, end in world["intervals"]:
        if not 0 <= start < full < fade < end <= s["duration"] or (
            keys and start <= keys[-1][0]
        ):
            raise ValueError("overlapping world intervals")
        keys.extend([(start, 0), (full, 1), (fade, 1), (end, 0)])
    from copy import deepcopy

    s["world"] = deepcopy(world)
    s["meshes"]["Heavens"] = dict(shape="orb", steps=36, sides=16)
    s["meshes"]["Cinders"] = stars(s["seed"] + 170, 1400)
    for name, g, rad, spin, col, power, rank, material in [
        ("Night", "Heavens", 1, 0, "09010c", 0.25, 0, "flat"),
        (
            "Nebula",
            "Heavens",
            0.956,
            1.28,
            world.get("color", "db0022"),
            0.72,
            0,
            "nebula",
        ),
        (
            "Filaments",
            "Heavens",
            0.91,
            -1.84,
            world.get("accent", "e70929"),
            0.37,
            1,
            "filaments",
        ),
        ("Starfield", "Cinders", 0.875, 1.74, "ff8384", 4.0, 1, "flat"),
        ("Embers", "Cinders", 0.37, -3.64, "ff1322", 3.35, 0, "flat"),
    ]:
        s["layers"].append(
            dict(
                id="World" + name,
                mesh=g,
                kind="mesh",
                world=True,
                rank=rank,
                color=world.get("skyColors", {}).get(name, col),
                power=power,
                material=material,
                radiant=material != "flat",
                fallbackAlpha=0 if material != "flat" else 1,
                keys=[
                    key(t, [0, 0, 0], [0, spin * t, 0], r * rad, opacity)
                    for t, opacity in keys
                ],
            )
        )

    if world.get("transition") == "burst":
        from domain_burst import install as burst

        burst(s)
    elif world.get("transition", "fade") != "fade":
        raise ValueError("world.transition must be burst or fade")


def ground_field(s, cfg):
    """Surface-tangent light and particulate fallout. Shared across all activations."""
    ground = cfg.get("groundField")
    if not ground:
        return
    rng = Random(s["seed"] + 42)
    from rift_gate import plane

    s["meshes"]["GroundUV"] = plane()
    fog = Solid()
    for _ in range(340):
        x = rng.gauss(0, 6.8)
        z = rng.gauss(0, 7.5)
        y = rng.random() ** 3 * 1.23
        if abs(x) > 17 or abs(z) > 20:
            continue
        r = rng.uniform(0.009, 0.049)
        a = len(fog.v)
        fog.v.extend(
            [
                [x - r, y, z],
                [x, y + r, z],
                [x + r, y, z],
                [x, y - r, z],
                [x, y, z + r * 2],
                [x, y, z - r * 2],
            ]
        )
        for j in [1, 3, 4, 5]:
            fog.face([a, a + j, a + 2], [[0, 0], [0.5, 1], [1, 0]])
    s["meshes"]["Stardust"] = fog.json()
    for name, shape, mat, color, power, rank, sz, lift, spin, zshift in [
        ("Veins", "GroundUV", "starGas", "fd0322", 0.68, 0, (26, 26), 0.058, 0, 2),
        ("Drift", "GroundUV", "starGas", "c60425", 0.47, 1, (18, 23), 0.092, 1.74, 3),
        ("Splinters", "GroundUV", "gleam", "ff494f", 2.55, 0, (6.2, 13), 0.13, 0, 4),
        ("DriftingSparks", "Stardust", "flat", "ff9683", 4, 1, (1, 1), 0.16, 3, 2),
        ("Uplight", None, "flat", "ff0522", 4, 0, (1, 1), 1.75, 0, 2),
    ]:
        keys = []
        for a, b, c, d in ground["intervals"]:
            for t, f in [
                (a, 0),
                ((a + b) * 0.5, 0.46),
                (b, 1),
                ((b + c) * 0.5, 0.84),
                (c, 1),
                (d, 0),
            ]:
                sheet = shape == "GroundUV"
                motion = (t - a) * spin
                k = ground.get("scale", 1)
                keys.append(
                    key(
                        t,
                        [
                            0.85 * sin(t) if spin else 0,
                            lift + (f * 0.42 if name == "DriftingSparks" else 0),
                            zshift * k,
                        ],
                        [90 if sheet else 0, 0, motion] if sheet else [0, motion, 0],
                        [
                            sz[0] * k * (0.84 + 0.16 * f),
                            sz[1] * k * (0.91 + 0.09 * f),
                            0.5,
                        ]
                        if sheet
                        else [k, 1, k],
                        f,
                    )
                )
        row = dict(
            id="Soil" + name,
            anchor="Ground",
            kind="mesh" if shape else "light",
            keys=keys,
            rank=rank,
            color=color,
            power=power,
            range=23,
            material=mat,
            radiant=mat != "flat",
            fallbackAlpha=0 if mat != "flat" else 1,
        )
        if shape:
            row["mesh"] = shape
        s["layers"].append(row)
