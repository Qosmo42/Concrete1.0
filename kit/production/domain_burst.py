"""Portal-driven world transitions. All offsets are local to the cast origin."""

import random
from copy import deepcopy
from math import tau, cos, sin, sqrt, isfinite
from design import key
from arsenal import Solid


def plasma(steps=60, sides=30):
    from geometry import geom

    g = geom(dict(shape="orb", steps=steps, sides=sides))
    mesh = Solid()
    for x, y, z in g["vertices"]:
        r = (
            1
            + 0.104 * sin(7 * x + 4 * y + 5 * z) * cos(4 * y - 6 * z)
            + 0.072 * sin(10 * y - 6 * x + 5 * z)
            + 0.028 * cos(17 * x + 12 * y + 9 * z)
        )
        mesh.v.append([r * x, r * y, r * z])
    for face, uv in zip(g["triangles"], g["uv"]):
        mesh.face(face, uv)
    return mesh.json()


def rays(seed, count=176):
    r = random.Random(seed)
    obj = Solid()
    for n in range(count):
        a = r.uniform(0, tau)
        z = r.uniform(-1, 1) if n % 2 else r.uniform(0.55, 1)
        d = sqrt(1 - z * z)
        v = (d * cos(a), d * sin(a), z)
        t = (-sin(a), cos(a), 0)
        w = r.uniform(0.00075, 0.0027)
        head = r.uniform(0.57, 1.24)
        tail = head * (1 - r.uniform(0.065, 0.24)) if n % 3 == 0 else head * 0.978
        i = len(obj.v)
        for length, side in ((head, 0), (head * 0.99, 1), (tail, 0), (head * 0.99, -1)):
            obj.v.append([v[k] * length + t[k] * side * w for k in range(3)])
        for k in range(2):
            obj.face([i, i + k + 1, i + k + 2], [[0, 0], [1, 0], [0.5, 1]])
    return obj.json()


def install(s):
    world = s["world"]
    spans = world["intervals"]
    config = world.get("burst", {})
    if not isinstance(config, dict):
        raise ValueError("world.burst must be an object")
    scale = config.get("scale", 1)
    if (
        not isinstance(scale, (float, int))
        or not isfinite(scale)
        or not 0.25 <= scale <= 4
    ):
        raise ValueError("burst scale must be 0.25..4")
    palette = config.get("colors", {})
    if not isinstance(palette, dict) or set(palette) - {
        "Implosion",
        "Rupture",
        "NebulaFront",
        "RedWake",
        "StarRush",
        "CinderRush",
        "Flare",
    }:
        raise ValueError("Use named burst layers for color overrides")
    events = config.get("events")
    if events is not None and not isinstance(events, list):
        raise ValueError("world.burst.events must be a list")
    from rift_gate import plane

    s["meshes"].setdefault("Veil", plane())
    if events is not None and len(events) != len(spans):
        raise ValueError("Specify one burst event per world interval")
    world["intervals"] = deepcopy(spans)
    world["skyIntervals"] = deepcopy(spans)
    previous = 0
    layers = {l["id"]: l for l in s["layers"]}
    if "Plasma_Dust" in s["meshes"] or "Ejecta_Dust" in s["meshes"]:
        raise ValueError("Burst geometry already exists")
    # Each path starts at the portal's physical centre. The pulse is visible
    # before the far sky switches on. No camera transforms or player forces.
    s["meshes"]["Plasma_Dust"] = plasma()
    s["meshes"]["Ejecta_Dust"] = rays(s["seed"] + 73)
    for i, span in enumerate(s["world"]["intervals"], 1):
        if events is None:
            p = f"Gate{i}_"
            if p + "Circle" not in layers or p + "open" not in s["markers"]:
                raise ValueError(
                    "For non-gate effects set world.burst.events with marker and center"
                )
            hit = s["markers"][p + "open"]
            x, y, z = layers[p + "Circle"]["keys"][0][1]
        else:
            p = f"Burst{i}_"
            event = events[i - 1]
            if (
                not isinstance(event, dict)
                or event.get("marker") not in s["markers"]
                or not isinstance(event.get("center"), list)
                or not all(
                    isinstance(v, (int, float)) and isfinite(v) for v in event["center"]
                )
                or len(event.get("center", [])) != 3
            ):
                raise ValueError(
                    "A burst needs an existing marker and a local [x,y,z] center"
                )
            hit = s["markers"][event["marker"]]
            x, y, z = event["center"]
        if hit - 0.136 < previous or hit + 0.79 > span[2]:
            raise ValueError(
                "Leave 136 ms before and 790 ms after the burst within each cast"
            )
        previous = span[3]
        # Drop floor visibility first. Start the distant sky as the front passes the staging area.
        a, b = round(hit + 0.169, 4), round(hit + 0.208, 4)
        span[:2] = [round(hit - 0.020, 4), round(hit - 0.010, 4)]
        s["world"]["skyIntervals"][i - 1][:2] = [a, b]
        s["markers"][p + "engulf"] = b
        for l in s["layers"]:
            if l.get("world") and l["id"] in {
                "WorldNight",
                "WorldNebula",
                "WorldFilaments",
                "WorldStarfield",
                "WorldEmbers",
            }:
                l["keys"][4 * (i - 1)][0] = a
                l["keys"][4 * (i - 1) + 1][0] = b

        def add(name, mesh, mat, col, power, rank, keys, alpha=1):
            s["layers"].append(
                dict(
                    id=p + name,
                    kind="mesh",
                    mesh=mesh,
                    material=mat,
                    color=palette.get(name, col),
                    power=power,
                    rank=rank,
                    keys=keys,
                    radiant=mat != "flat",
                    fallbackAlpha=1 if mat == "flat" else 0,
                    gameAlpha=alpha,
                )
            )

        def k(dt, r, f, depth=1, lead=0, spin=0):
            return key(
                hit + dt,
                [x, y, z + lead * scale],
                [0, 0, spin],
                [r * scale, r * scale, r * depth * scale],
                f,
            )

        add(
            "Implosion",
            "Veil",
            "falloff",
            "ff333a",
            4,
            0,
            [
                k(-0.136, 3, 0),
                k(-0.049, 1.16, 0.55),
                k(-0.018, 0.68, 0.96),
                k(0.018, 3.5, 1),
                k(0.092, 8, 0),
            ],
            0.9,
        )
        add(
            "Rupture",
            "Veil",
            "riftSun",
            "ff7b62",
            4.5,
            0,
            [
                k(-0.012, 1, 0),
                k(0.035, 3.9, 1),
                k(0.096, 9, 0.96),
                k(0.16, 17, 0.77),
                k(0.26, 30, 0),
            ],
            0.93,
        )
        add(
            "NebulaFront",
            "Plasma_Dust",
            "nebula",
            "f60520",
            2.0,
            1,
            [
                k(0, 0.9, 0, 0.36),
                k(0.04, 3.8, 0.99, 0.55),
                k(0.12, 9.6, 1, 0.89),
                k(0.21, 19, 1, 1.02),
                k(0.275, 31, 1, 1.06),
                k(0.36, 54, 0.55),
                k(0.53, 92, 0),
            ],
            0.8,
        )
        add(
            "RedWake",
            "Heavens",
            "riftWire",
            "f80020",
            1.65,
            0,
            [
                k(0.017, 1.4, 0),
                k(0.094, 6, 0.97, 0.68),
                k(0.18, 12, 0.94, 0.85),
                k(0.28, 23, 1),
                k(0.36, 36, 0.65),
                k(0.47, 50, 0),
            ],
            0.8,
        )
        add(
            "StarRush",
            "Ejecta_Dust",
            "flat",
            "ff7664",
            5,
            0,
            [
                k(-0.005, 0.79, 0),
                k(0.05, 3.2, 1),
                k(0.135, 11, 1),
                k(0.22, 22, 1),
                k(0.36, 47, 0.84),
                k(0.55, 76, 0),
            ],
        )
        add(
            "CinderRush",
            "Ejecta_Dust",
            "flat",
            "ff0713",
            3,
            1,
            [
                k(0.04, 0.93, 0),
                k(0.09, 4, 1, 1, 0, 83),
                k(0.21, 12, 1, 1, 0, 83),
                k(0.32, 22, 1, 1, 0, 83),
                k(0.53, 37, 0.65, 1, 0, 83),
                k(0.79, 49, 0, 1, 0, 83),
            ],
        )
        add(
            "Flare",
            "Veil",
            "riftFog",
            "ff031a",
            2.4,
            0,
            [
                k(-0.01, 1, 0),
                k(0.067, 6, 1, 1, 1.5),
                k(0.14, 11, 1, 1, 4),
                k(0.235, 19, 1, 1, 10),
                k(0.32, 29, 0.82, 1, 23),
                k(0.44, 51, 0, 1, 45),
            ],
            0.91,
        )


def reduce_geometry(s, rank):
    # Preserve both the release and moving sparks on small screens.
    if rank < 2 and s.get("world", {}).get("transition") == "burst":
        s["meshes"]["Ejecta_Dust"] = rays(s["seed"] + 73, 36 if rank == 0 else 90)
        if rank == 1:
            s["meshes"]["Plasma_Dust"] = plasma(22, 12)
