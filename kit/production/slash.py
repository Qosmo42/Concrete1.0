"""Three hand-shaped strokes, brief reversal, spark fragments and a scar. No halo."""

import random
from design import key


def make(seed, tones=None):
    rng = random.Random(seed)
    red, hot, shade = tones or ["ff0828", "ffdbc6", "700013"]
    meshes = {
        "cut": dict(shape="cut", bend=0.108, steps=64),
        "edge": dict(shape="cut", bend=-0.052, steps=64),
        "flare": dict(shape="field", pattern="burst", count=74, size=0.018, seed=seed),
        "ember": dict(shape="field", pattern="ash", count=82, size=0.009, seed=seed + 9),
    }
    layers = []

    def add(m, c, power, keys, rank=0, kind="mesh", **kw):
        layers.append(
            dict(
                id="Strike" + str(len(layers)),
                mesh=m,
                kind=kind,
                rank=rank,
                keys=keys,
                color=c,
                power=power,
                **kw,
            )
        )

    for j, (m, p, r, span) in enumerate(
        [
            ("cut", [-0.6, 2.74, 0], [0, 5, 21], 8.36),
            ("edge", [0.3, 3.4, -0.57], [0, -18, 37], 6.15),
            ("cut", [-0.78, 3.31, 0.37], [0, -12, -49], 5.24),
        ]
    ):
        for i in range(3):
            thickness = [0.78, 0.21, 1.88][i]

            def stroke(t, length, width, alpha):
                return key(t, p, r, [span * length, span * thickness * width, 1.2], alpha)

            add(
                m,
                [red, hot, shade][i],
                [2.52, 4.1, 0.71][i],
                [
                    stroke(0.78 + j * 0.13, 0.01, 0.02, 0),
                    stroke(1.18 + j * 0.09, 1, 0.08, 0.89),
                    stroke(1.48, 1, 0.13, 0.76),
                    stroke(1.53, 1, 0.86, 1),
                    stroke(1.6, 1, 0.45, 0.92),
                    stroke(1.71, 1.1, 1.12, 1),
                    stroke(1.94, 1, 0.66, 0.86),
                    stroke(2.61, 0.77, 0.042, 0.46),
                    stroke(2.95, 0.21, 0.01, 0),
                ],
                int(i == 2),
                ease="smooth",
            )
        for i in range(5):
            a = rng.uniform(-10, 10)
            rot = [0, r[1] + a, r[2] + a]
            end = [p[0], p[1] + rng.uniform(-0.9, 0.9), p[2] + rng.uniform(-0.6, 0.6)]
            add(
                m,
                red if i % 2 else shade,
                2.11,
                [
                    key(1.56 + 0.015 * i, p, r, 0.01, 0),
                    key(1.79, end, rot, [span * rng.uniform(0.75, 1.24), rng.uniform(0.6, 2.4), 1]),
                    key(2.15, end, rot, [span * 0.92, 0.33, 1], 0.75),
                    key(2.67, end, rot, 0.02, 0),
                ],
                1 + i % 2,
            )
    for j in range(3):
        p = [0, 0.096 + j * 0.025, 0]
        r = [90, 15 + j * 51, 0]
        add(
            "cut",
            red,
            2.4,
            [
                key(1.43, p, r, 0.01, 0),
                key(1.67, p, r, [8, 4, 1]),
                key(2.54, p, r, [7.44, 0.86, 1], 0.86),
                key(3.16, p, r, [5.53, 0.63, 1], 0.53),
                key(3.7, p, r, 0.03, 0),
            ],
            anchor="Ground",
        )
        p = [0, 1.7, 0]
        add(
            "flare",
            hot if j == 0 else red,
            4,
            [
                key(1.55 + j * 0.052, p, s=0.01, a=0),
                key(1.83, p, [0, j * 90, 0], [5, 3.6, 2.3]),
                key(2.32, p, [0, j * 90 + 17, 0], [7, 4, 3], 0),
            ],
            j,
        )
    add(
        "ember",
        red,
        3,
        [
            key(1.51, s=0.01, a=0),
            key(1.8, s=[5, 5, 1]),
            key(2.6, s=[2, 5, 1], a=0.88),
            key(3.44, [0, 1, 0], s=[0.67, 4, 0.54], a=0),
        ],
        1,
    )
    add(
        "glow",
        red,
        4,
        [
            key(0.6, [0, 1.3, 0], a=0),
            key(1.47, [0, 1.3, 0], a=0.23),
            key(1.54, [0, 1.3, 0]),
            key(2.84, [0, 1.3, 0], a=0.21),
            key(3.65, [0, 1.3, 0], a=0),
        ],
        1,
        "light",
    )
    add(
        "sparks",
        red,
        2,
        [key(1.59, [0, 2, 0]), key(3.42, [0, 1, 0], a=0)],
        1,
        "particles",
        speed=11,
        count=34,
        lifetime=1.27,
    )
    add("pulse", red, 1, [key(1.49, a=0), key(1.53), key(1.55, a=0.4), key(1.68, a=0)], 1, "screen")
    return dict(
        version=2,
        name="CrossCut",
        duration=3.833,
        seed=seed,
        hit=1.533,
        markers={
            "Charge": 0.78,
            "Impact": 1.533,
            "Reverse": 1.55,
            "Release": 1.6167,
            "Show": 1.84,
            "Scars": 2.55,
            "End": 3.833,
        },
        meshes=meshes,
        layers=layers,
    )
