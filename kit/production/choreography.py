"""Editable action plans, in studs. The model, motion and element are independent."""

import re, copy
from math import pi, tau, cos, sin
from arsenal import KINDS, model, inspect_image
from design import key as K, STYLES

NUM = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split()


def plan(a, cfg, scan):
    text = (a.text or "").lower().replace("-", " ")
    blocked = re.findall(r"\b(?:without|no|exclude)\s+(?:any )?(\w+)", text)
    words = set(re.findall(r"[a-z]+", text)) - set(blocked)
    params = copy.deepcopy(cfg.get("intent", {}))
    roles = cfg.get("imageRoles", [])
    ref = {}
    if roles and len(roles) != len(a.image):
        raise ValueError("assign one role for each image")
    if a.image and (roles or not a.video):
        index = roles.index("silhouette") if "silhouette" in roles else 0
        if not roles or "silhouette" in roles:
            ref = inspect_image(a.image[index], cfg.get("crop"), cfg.get("reverseProfile"))
    guide = None
    if a.image and not text and not a.video and not roles and not cfg.get("crop"):
        import vault, hashlib, json
        from pathlib import Path

        try:
            catalog = (
                vault.location(getattr(a, "vault", None))
                / "KyronixStudiosVFX Studio/Weapon References/references.json"
            )
            if catalog.exists():
                digest = hashlib.sha256(Path(a.image[0]).read_bytes()).hexdigest()
                guide = next((r for r in json.loads(catalog.read_bytes()) if r["sha256"] == digest), None)
        except FileNotFoundError:
            pass
    weapon = next((k for k in KINDS if {k, k + "s"} & words), None)
    if words & {"knives", "knife", "kunai"}:
        weapon = "dagger"
    if words & {"halberd", "javelin", "trident", "spears"}:
        weapon = "spear"
    if words & {"blades", "blade", "longsword", "saber", "rapier"}:
        weapon = weapon or "sword"
    visual = ref.get("aspect", 0) > 2.45 and 0.48 <= ref.get("guard", 0) <= 0.925
    if not text and not a.video and visual:
        weapon = "greatsword" if ref["aspect"] < 4 else "sword"
    if guide:
        weapon = guide["prop"]
        if guide.get("sheet"):
            ref["sheet"] = True
    weapon = getattr(a, "weapon", None) or params.get("prop") or weapon
    motion = next(
        (
            m
            for m, kw in [
                ("rain", "rain raining hail barrage sky descend descending falling down shower"),
                ("orbit", "orbit orbiting revolve revolving circle circling"),
                ("return", "return boomerang returning"),
                ("throw", "shot thrown throw launch projectile projectiles shooting"),
                ("hold", "hold held wield grip wielded"),
                ("hover", "hover floating hovering floats hand"),
            ]
            if words & set(kw.split())
        ),
        None,
    )
    if weapon and not motion:
        motion = "display"
    if not weapon or (
        words & {"slash", "slashing", "cut", "cleave"}
        and motion == "display"
        and not getattr(a, "weapon", None)
    ):
        weapon = None
        motion = None
    action = next(
        (
            m
            for m, kw in [
                ("dragon", "dragon serpent"),
                ("cage", "cage enclosure"),
                ("gas", "toxic poison gas miasma"),
                ("heal", "heal heals healing recovery"),
                ("tornado", "tornado cyclone twister"),
                ("puddle", "puddle pool"),
                ("slash", "cut slash slashing cleave"),
                ("seal", "seal"),
            ]
            if words & set(kw.split())
        ),
        None,
    )
    if words & {"ink", "shadow", "shadows"} and words & {
        "vortex",
        "hand",
        "orbit",
        "parry",
        "sphere",
        "barrier",
    }:
        action = "ink"
    if "beam" in words and words & {"gold", "golden", "holy", "celestial"}:
        action = "column"
    if a.family or cfg.get("family"):
        action = None
        weapon = None
        motion = None
    q = re.search(r"\b(\d+|" + "|".join(NUM) + r")\b", text)
    count = (
        (int(q[1]) if q[1].isdigit() else NUM.index(q[1]))
        if q
        else 2
        if words & {"dual", "paired", "pair"}
        else 12
        if motion == "rain" and words & {k + "s" for k in KINDS}
        else 1
    )
    element = next(
        (
            e
            for e, kw in [
                ("fire", "fire fiery flame lava"),
                ("water", "water tidal ocean"),
                ("storm", "lightning storm electric"),
                ("ice", "ice frost snow icy"),
                ("void", "shadow shadows ink void black"),
                ("celestial", "celestial holy golden"),
            ]
            if words & set(kw.split())
        ),
        None,
    )
    theme = next(
        (
            e
            for e, kw in [
                ("infernal", "infernal demonic hellfire ember red"),
                ("crystal", "crystal crystalline frost ice"),
                ("spectral", "ghost ghostly spectral spirit"),
                ("shadow", "shadow black obsidian dark"),
            ]
            if words & set(kw.split())
        ),
        "obsidian",
    )
    result = dict(
        action="prop" if weapon else action,
        prop=weapon,
        motion=motion,
        count=count,
        element=element,
        theme=theme,
        attachment="LeftHand" if "left hand" in text else "RightHand",
        plane="vertical"
        if words & {"vertical", "downward", "above"}
        else "horizontal"
        if words & {"horizontal", "sideways", "left", "right"}
        else "diagonal",
        reverse="right to left" in text or "upward" in words,
        exclude=blocked,
        reference=ref,
        review=["Select a single weapon with crop before approving this sheet"] if ref.get("sheet") else [],
    )
    if scan and not (text or a.family or cfg.get("family") or params):
        from motion_study import suggest

        hint = suggest(scan)
        if hint != "inspect":
            result["action"] = hint
        result["review"].append(
            "Estimated movement " + hint + ". Confirm subjects, onsets and pivots on the contact sheet."
        )
    if (guide and "Forked" in guide["file"]) or words & {"forked", "split", "twinblade"}:
        result["split"] = True
    result.update(params)
    if getattr(a, "motion", None):
        result["motion"] = a.motion
    if getattr(a, "count", None) != None:
        result["count"] = a.count
    if not result["action"] and (getattr(a, "motion", None) or getattr(a, "count", None)):
        raise ValueError("select a weapon or prop for motion and count")
    if result["prop"]:
        result["action"] = "prop"
        result["motion"] = result["motion"] or "display"
    if not result["prop"]:
        result["count"] = 1
    if not 1 <= result["count"] <= 48:
        raise ValueError("use 1..48 objects per group")
    return result


def make(p, seed, style, brief, tier, palette, scale, density):
    meshes = dict(
        halo=dict(shape="ring", width=0.029, steps=36, sides=4),
        spark=dict(shape="orb", steps=12, sides=6),
        cut=dict(shape="cut", steps=28, bend=0.1, width=0.29),
        bolt=dict(shape="bolt", steps=14, sides=4, width=0.025, seed=seed),
    )
    s = dict(
        version=2,
        name="Summon",
        seed=seed,
        style=style,
        brief=brief,
        duration=3,
        hit=1.9,
        markers=dict(Cast=0, Show=0.86, Impact=1.9, End=3),
        meshes=meshes,
        layers=[],
        anchorKeys={},
        intent=p,
    )
    c = palette[0]
    hot = palette[1]

    def add(mesh, keys, col=c, rank=0, power=2, kind="mesh", name=None, anchor="Origin", **kw):
        if kind in p["exclude"] or mesh in p["exclude"]:
            return
        row = dict(
            kind=kind,
            keys=copy.deepcopy(keys),
            id=name or "Beat" + str(len(s["layers"])),
            rank=rank,
            color=col,
            power=power,
            anchor=anchor,
            **kw,
        )
        if kind == "mesh":
            row["mesh"] = mesh
        if kind == "particles":
            row["count"] = max(1, min(500, int(kw.get("count", 12) * density)))
        s["layers"].append(row)

    def burst(t, pos, anchor="Origin", count=14, life=0.53, **kw):
        add(
            "",
            [K(t, pos), K(min(3, t + life), pos, a=0)],
            hot,
            kind="particles",
            anchor=anchor,
            lifetime=life,
            count=count,
            width=0.14,
            speed=10,
            spread=[142, 142],
            power=4,
            **kw,
        )

    act = p["action"]
    mode = p["motion"]
    N = p["count"]
    if act == "prop":
        kind = p["prop"]
        if mode not in ("rain", "orbit", "return", "throw", "hold", "hover", "display"):
            raise ValueError("invalid prop motion")
        prop, points = model(kind, p["theme"], p["reference"], p)
        meshes.update(prop)
        # Keep the large silhouette and socket neighbourhoods at low detail.
        if kind not in ("chain", "shield", "talisman"):
            for part in ("Steel", "Core", "Wrap"):
                raw = prop[part]
                if part == "Wrap":
                    continue
                # Closed loft components are contiguous, so remove only small separate ornaments.
                import numpy as np
                from scipy.sparse import coo_matrix
                from scipy.sparse.csgraph import connected_components

                f = np.array(raw["triangles"])
                n = len(raw["vertices"])
                _, lab = connected_components(
                    coo_matrix(
                        (np.ones(f.size), (f.flatten(), np.roll(f, -1, axis=1).flatten())), shape=(n, n)
                    ),
                    directed=False,
                )
                groups = sorted(set(lab), key=lambda i: -sum(lab == i))
                keep = [int(i) for i in range(n) if lab[i] in groups[: (4 if part == "Steel" else 2)]]
                indices = {a: b for b, a in enumerate(keep)}
                valid = [i for i, tri in enumerate(f) if all(x in indices for x in tri)]
                if valid:
                    meshes[part + "Lite"] = dict(
                        shape="mesh",
                        vertices=[raw["vertices"][i] for i in keep],
                        triangles=[[indices[k] for k in f[i]] for i in valid],
                        uv=[raw["uv"][i] for i in valid],
                    )

        s["name"] = kind.title() + mode.title()
        s["weapon"] = dict(
            kind=kind,
            sockets=points,
            parts=list(prop),
            motion=mode,
            count=N,
            units="stud",
            up="Y",
            style=p["theme"],
        )
        if mode == "rain":
            s["contacts"] = {}
        s["markers"]["Release"] = 1
        mult = scale if scale else (1.32 if tier == "mythic" else 1)
        if mode == "rain":
            s["framing"] = [7.6 * mult, 2.48 * mult]
            s["markers"]["Show"] = 1.15
        elif mode == "display":
            s["framing"] = [points["Pommel"][1] * mult * 0.52 + 0.27, 0.11 * points["Pommel"][1] * mult]
        if mode in ("throw", "return"):
            s["framing"] = [2.5, 1.65]
        theme = p["theme"]
        base, trim, accent = {
            "infernal": ("35151e", "e18744", "ff4516"),
            "obsidian": ("25253c", "c99869", "ff6539"),
            "crystal": ("5482a4", "bad9ff", "6bfaff"),
            "spectral": ("235874", "73bec5", "61ffce"),
            "shadow": ("1d1833", "9073a6", "953aff"),
        }.get(theme, ("434158", "e5b860", c))
        glow = p.get("accent") or (
            c if p.get("explicitColor") and c != "240749" else p["reference"].get("accent") or accent
        )
        for i in range(N):
            a = tau * i / max(1, N)
            an = "Origin"
            spin = -360 * i / N
            size = mult
            if mode == "rain":
                mid = N // 2
                rad = (0 if i == N - 1 else 6.45 if i < mid else 3.23) * mult
                phi = tau * i / max(1, mid) if i < mid else tau * (i - mid) / max(1, N - mid - 1) + 0.45
                pos = [rad * cos(phi), 0, rad * sin(phi)]
                an = "Site" + str(i + 1)
                s["anchorKeys"][an] = [K(0, pos), K(3, pos)]
                marker = "Strike" + str(i + 1)
                t = (
                    1.9
                    if i == N - 1
                    else (
                        1.34 + 0.09 * i / max(1, mid)
                        if i < mid
                        else 1.58 + 0.08 * (i - mid) / max(1, N - mid)
                    )
                )
                s["markers"][marker] = round(t, 5)
                s["contacts"][an] = dict(marker=marker, tip=points["Tip"], localPoint=pos)
                size *= 1.31 if i == N - 1 else 0.82
                h = (8 + 1.2 * sin(3 * phi) + (1.8 if i == N - 1 else 0)) * mult
                x = -points["Tip"][0] * size
                keys = [
                    K(0.045 + i / N * 0.36, [0, h + 1, 0], [22, spin, 14], size * 0.07, 0),
                    K(0.64 + i / N * 0.22, [0, h, 0], [8, spin * 0.1, 7], size),
                    K(t - 0.32, [x, h + 0.75, 0], s=size),
                    K(t - 0.14, [x, h * 0.77, 0], s=size),
                    K(t, [x, 0, 0], s=size),
                    K(t + 0.055, [x, -0.38, 0], s=size),
                    K(2.46, [x, -0.38, 0], s=size),
                    K(2.89, [x, 0, 0], s=[size * 0.018, size, size * 0.018], a=0),
                ]
                add(
                    "halo",
                    [
                        K(0.15, [0, 0.04, 0], s=0.04, a=0),
                        K(0.78, [0, 0.04, 0], s=1.15 * size, a=0.72),
                        K(t, [0, 0.04, 0], s=0.88 * size),
                        K(t + 0.19, [0, 0.05, 0], s=2.35 * size, a=0),
                    ],
                    glow,
                    power=3,
                    anchor=an,
                    name="Warning" + str(i),
                )
                burst(t, [0, 0.07, 0], an, 28 if i == N - 1 else 11, surface=True)
                add(
                    "",
                    [
                        K(t - 0.32, [-0.14, h + 0.75 + size * 4, 0], a=0),
                        K(t - 0.14, [-0.14, h * 0.77 + size * 4, 0], a=0.52),
                        K(t, [-0.14, size * 4, 0], a=0.77),
                        K(t + 0.14, [-0.14, size * 4, 0], a=0),
                    ],
                    glow,
                    2,
                    3,
                    "trail",
                    anchor=an,
                    endpoint=[0.28, 0, 0],
                    lifetime=0.14,
                )
                add(
                    "spark",
                    [K(t - 0.016, s=0.02, a=0), K(t + 0.02, s=[0.65, 1.6, 0.65]), K(t + 0.19, s=0.01, a=0)],
                    hot,
                    1,
                    6,
                    anchor=an,
                )
                for j in range(3):
                    add(
                        "bolt",
                        [
                            K(t, [0, 0.033, 0], [0, j * 120 + spin, 0], 0.02),
                            K(t + 0.13, [0, 0.033, 0], [0, j * 120 + spin, 0], 1.7),
                            K(2.85, [0, 0.033, 0], [0, j * 120 + spin, 0], 1.82, 0),
                        ],
                        glow,
                        3,
                        1.8,
                        anchor=an,
                    )
                if i == N - 1:
                    for j in range(10):
                        phi = tau * j / 10
                        add(
                            "cut",
                            [
                                K(t, [0, 0.09, 0], [0, j * 36, 24], 0.01),
                                K(
                                    t + 0.08,
                                    [2 * cos(phi), 1.03, -2 * sin(phi)],
                                    [0, j * 36, 39],
                                    [1.52, 0.54, 0.62],
                                ),
                                K(t + 0.34, [3 * cos(phi), 2, -3 * sin(phi)], [0, j * 36, 54], 0.01, 0),
                            ],
                            hot,
                            2,
                            4,
                            anchor=an,
                        )
                    burst(t + 0.06, [0, 0.32, 0], an, 27, 0.78, material="powder", rank=2)
                    add("", [K(t - 0.02, a=0), K(t + 0.03), K(t + 0.33, a=0)], glow, 1, 5, "light", anchor=an)
                    add("", [K(t - 0.01, a=0), K(t + 0.01), K(t + 0.21, a=0)], hot, 1, 0.7, "screen")
                    burst(2.43, [0, 0.34, 0], an, 32, life=0.55, acceleration=[0, 8, 0])
            elif mode in ("hover", "hold"):
                an = p["attachment"] if N == 1 else ("LeftHand" if i % 2 else "RightHand")
                s["anchorKeys"][an] = [
                    K(0, [-1 if an == "LeftHand" else 1, 3.2, 0]),
                    K(3, [-1 if an == "LeftHand" else 1, 3.2, 0]),
                ]
                keys = [
                    K(
                        j * 0.125,
                        [
                            0,
                            size * points["Grip"][1] + (1 + 0.31 * sin(j * pi / 6) if mode == "hover" else 0),
                            0,
                        ],
                        [180, 15 * j if mode == "hover" else 0, 0],
                        size,
                    )
                    for j in range(25)
                ]
            elif mode == "orbit":
                keys = [
                    K(
                        j / 16,
                        [4 * cos(a + j * pi / 12), 4 + 0.7 * sin(a + j * pi / 6), 4 * sin(a + j * pi / 12)],
                        [0, -a * 180 / pi - j * 15, 145],
                        size,
                    )
                    for j in range(49)
                ]
            elif mode in ("throw", "return"):
                keys = [
                    K(t, [x, 3 + sin(a) * 2, cos(a) * 2], [0, 0, 90], size, alpha)
                    for t, x, alpha in [
                        (0, -6, 0),
                        (0.4, -5, 1),
                        (1, -6, 1),
                        (1.9, 9, 1),
                        (2.12, 9, 1),
                        (3, -6 if mode == "return" else 9, 0),
                    ]
                ]
                burst(1.9, [9, 3 + sin(a) * 2, cos(a) * 2])
            else:
                keys = [
                    K(j / 8, [(i - (N - 1) / 2) * 2.5, 0.28, 0], [0, j * 15 - 103, 0], size)
                    for j in range(25)
                ]
            for m, col, r, power in [
                ("Steel", base, 0, 0.46),
                ("Filigree", trim, 1, 0.91),
                ("Core", glow, 0, 3.9),
                ("Wrap", "37212a", 0, 0.34),
            ]:
                if m in prop:
                    track = copy.deepcopy(keys)
                    if mode == "rain" and m == "Core":
                        track[0][4] = 0
                        track[1][4] = 0.23
                    add(m, track, col, r, power, name=m + str(i), anchor=an, finish=m, essential=r == 0)
        return s

    s["name"] = act.title() + "Cast"
    s["framing"] = [2.75, 1.08]
    if act == "ink":
        import lance

        anchor = p["attachment"]
        recipe = lance.make(seed, [c, hot, "2327b9"])
        s["anchorKeys"][anchor] = [K(0, [0, 3, 0]), K(3, [0, 3, 0])]
        s["markers"]["Show"] = 1.68
        s["framing"] = [3, 1.34]
        for l in recipe["layers"]:
            m = l.get("mesh", "")
            if not (l.get("anchor") == "CastHand" or m.startswith("whorl")):
                continue
            meshes[m] = recipe["meshes"][m]
            l["anchor"] = anchor
            for k in l["keys"]:
                k[1] = [v * (scale or 1) for v in k[1]]
                k[3] = [v * (scale or 1) * (0.37 if m.startswith("whorl") else 0.84) for v in k[3]]
                if m.startswith("whorl"):
                    k[1][1] -= 0.61
            s["layers"].append(l)
        for i in range(3):
            burst(0.69 + i * 0.56, [0, 0, 0], anchor, 18, material="glint")
        return s
    if act in ("gas", "heal", "puddle"):
        for i in range(12):
            ang = i * tau / 12
            anchor = "Ground"
            if act == "heal":
                anchor = ["LeftHand", "RightHand"][i % 2]
                s["anchorKeys"][anchor] = [K(0, [1 if i % 2 else -1, 3, 0]), K(3, [1 if i % 2 else -1, 3, 0])]
            keys = []
            for j in range(13):
                u = j / 12
                phi = ang + u * (tau * 1.4 if act == "ink" else pi)
                rad = 0.56 + u * 3.25 if act != "heal" else 0.35 + u * 0.68
                x, z = rad * cos(phi), rad * sin(phi)
                y = [0.1, 0.38, 0.59][i % 3] if act == "gas" else u * 3.1 if act == "heal" else 0.035
                size = (
                    [1.35, 0.47, 1.17]
                    if act == "gas"
                    else [0.12, 0.25, 0.12]
                    if act == "heal"
                    else [1.6, 0.047, 1.4]
                )
                rot = [0, -phi * 180 / pi, 0]
                keys.append(
                    K(
                        0.025 * i + u * 2.66,
                        [x, y, z],
                        rot,
                        size,
                        min(1, 4 * u, 4 * (1 - u)) * (0.21 if act == "gas" else 1),
                    )
                )
            add(
                "spark",
                keys,
                "040827" if act == "puddle" and i % 3 else c,
                i % 3 if i % 3 != 1 else 0,
                0.27 if act == "puddle" and i % 3 else 2,
                anchor=anchor,
                material="mist" if act == "gas" else "flat",
            )
            if act == "heal" and i < 2:
                burst(1.8, [0, 0.1, 0], anchor, acceleration=[0, 9, 0])
    elif act == "cage":
        for i in range(14):
            a = tau * i / 14
            keys = [
                K(t, [r * cos(a), 0, r * sin(a)], [0, i * 17, 0], 1, alpha)
                for t, r, alpha in [(0, 6, 0), (0.7, 6, 1), (1.9, 2, 1), (2.7, 2, 1), (3, 2, 0)]
            ]
            add(
                "",
                keys,
                c,
                0,
                3,
                "beam",
                endpoint=[0, 6, 0],
                curve=1.6,
                width=0.16,
                tip=0.065,
                anchor="Ground",
            )
            if i % 2 == 0:
                burst(1.9, [2 * cos(a), 0.1, 2 * sin(a)], "Ground", 7)
        for y in [0, 6]:
            add(
                "halo",
                [
                    K(t, [0, y, 0], s=r, a=alpha)
                    for t, r, alpha in [(0, 6, 0), (0.7, 6, 1), (1.9, 2, 1), (2.7, 2, 1), (3, 2, 0)]
                ],
            )
    elif act == "dragon":
        meshes["fang"] = dict(shape="spike", sides=5)
        s["markers"]["Show"] = 1.36
        s["framing"] = [3.7, 1.24]
        meshes["horn"] = dict(
            shape="sweep",
            sides=5,
            path=[[0, 0, 0], [-0.3, 0.25, 0], [-0.58, 0.57, 0.08], [-1.2, 0.85, 0.13]],
            radii=[0.21, 0.17, 0.11, 0.008],
        )
        meshes["whisker"] = dict(
            shape="sweep",
            sides=4,
            path=[
                [0, 0, 0],
                [0.51, 0.02, 0.31],
                [0.56, -0.13, 0.6],
                [-0.12, -0.37, 0.83],
                [-0.68, -0.34, 0.99],
                [-1.1, -0.08, 1.2],
            ],
            radii=[0.037, 0.031, 0.026, 0.021, 0.013, 0.004],
        )
        for i in range(24):
            keys = []
            for j in range(17):
                u = j / 16
                pos = [-8 + 14 * u, 4 + 1.8 * sin(5 * u) - 1.2 * u, 2 * sin(8 * u)]
                keys.append(
                    K(
                        0.08 + 0.035 * i + 1.82 * u,
                        pos,
                        [0, 0, -30 + 42 * cos(5 * u)],
                        [1.18 * (1 - i / 27), 0.66 * (1 - i / 27), 0.79 * (1 - i / 27)],
                        min(1, u * 8, (1 - u) * 16),
                    )
                )
            if i == 0:

                def head(mesh, x, y, z, size, col, power, rz=0, mirror=False):
                    track = copy.deepcopy(keys)
                    for k in track:
                        theta = k[2][2] * pi / 180
                        k[1][0] += x * cos(theta) - y * sin(theta)
                        k[1][1] += y * cos(theta) + x * sin(theta)
                        k[1][2] += z
                        k[3] = list(size)
                        k[2] = [180 if mirror else 0, 0, k[2][2] + rz]
                    add(mesh, track, col, power=power)

                head("spark", 0.1, 0, 0, [1.06, 0.64, 0.74], "0c1749", 0.8)
                head("spark", 0.87, -0.08, 0, [0.95, 0.26, 0.48], "124fba", 1.25)
                head("spark", 0.8, -0.42, 0, [0.94, 0.12, 0.39], "223ecc", 1.46, -11)
                for side in (-1, 1):
                    head("horn", -0.39, 0.35, 0.37 * side, [1.25, 1, 1], hot, 2)
                    head("horn", -0.06, 0.17, 0.64 * side, [1.16, 0.34, 1], c, 3)
                    head("spark", 0.57, 0.17, 0.555 * side, [0.38, 0.095, 0.125], hot, 7, -18)
                    head("whisker", 1.3, -0.1, 0.34 * side, [1.6, 1, 1], hot, 3, mirror=side < 0)
                    for j in range(3):
                        head("fang", 1.55 - 0.3 * j, -0.26, 0.29 * side, [0.09, 0.27, 0.09], hot, 2.5, 175)
                continue
            add("spark", keys, c if i % 4 == 0 else "112774", 0 if i % 2 == 0 else 1, 1.3, material="frost")
            if i % 4 == 0:
                lightning = copy.deepcopy(keys)
                for k in lightning:
                    k[2] = [0, 77, 0]
                    k[3] = [1.3, 1.5, 0.75]
                add("bolt", lightning, hot, 1, 3)
            if i % 3 == 0:
                for k in keys:
                    k[1][1] += 0.35
                    k[2][2] = 35
                    k[3] = [0.19, 1.14, 0.19]
                add("fang", keys, hot, 1, 2)
        burst(1.9, [6, 1, 2], count=40)
    elif act in ("tornado", "column", "seal"):
        for i in range(10):
            y = i * 0.61
            tornado = act == "tornado"
            mesh = "coil" if tornado else "halo"
            meshes["coil"] = dict(shape="wave", width=0.21, noise=0.09, lift=0.67, turns=0.86, steps=64)
            rad = 0.73 + y * 0.48 if tornado else 1.1 + (i % 3) * 0.84
            if act == "seal":
                y = 0.04 + i * 0.02
                rad = (i + 1) * 0.49
            add(
                mesh,
                [
                    K(t, [0, y * q, 0], [0, i * 56 + t * 245, 0], max(0.01, q * rad), a)
                    for t, q, a in [
                        (0, 0.04, 0),
                        (0.8, 0.78, 1),
                        (1.9, 1, 1),
                        (2.4, 0.84, 0.78),
                        (3, 0.15, 0),
                    ]
                ],
                c if i % 3 else hot,
                i % 2,
                2,
                material="fire" if p["element"] == "fire" else "silk",
                scroll=0.48,
            )
        if act == "column":
            add(
                "spark",
                [
                    K(0.64, [0, 4, 0], s=0.04, a=0),
                    K(1.9, [0, 4, 0], s=[0.71, 5, 0.71]),
                    K(2.74, [0, 4, 0], s=[0.01, 5, 0.01], a=0),
                ],
                hot,
                power=5,
            )
        burst(1.9, [0, 0.1, 0], count=39)
    elif act == "custom":
        pass
    else:
        raise ValueError("unknown action, choose custom with explicit layers")
    if not any(l["kind"] == "particles" for l in s["layers"]):
        burst(1.9, [0, 0.24, 0])
    if tier != "standard":
        for i in range(6 if tier == "mythic" else 3):
            burst(1.12 + 0.19 * i, [2.5 * cos(i * 2), 0.18, 2.5 * sin(i * 2)], count=24, rank=1)
    for l in s["layers"]:
        for k in l["keys"]:
            for idx in (1, 3):
                k[idx] = [x * (scale or 1) for x in k[idx]]
        if "endpoint" in l:
            l["endpoint"] = [x * (scale or 1) for x in l["endpoint"]]
    return s


def direct_cut(s, p):
    for l in s["layers"]:
        if l.get("mesh") in ("cut", "edge"):
            for k in l["keys"]:
                if p["plane"] != "diagonal":
                    k[2][2] = (90 if p["plane"] == "vertical" else 0) + 0.15 * k[2][2]
                    k[1][1 if p["plane"] == "vertical" else 0] += (
                        (k[0] - s["hit"])
                        * (-4 if p["plane"] == "vertical" else 4)
                        * (-1 if p["reverse"] else 1)
                    )
            if p["element"] == "water":
                l.update(material="frost", scroll=0.85)
            if p["element"] == "fire":
                l.update(material="fire", scroll=0.55)
        if p["element"] == "water" and l["kind"] == "particles":
            l.update(acceleration=[0, -20, 0], speed=11, spread=[86, 120])


def finish(s, cfg):
    p = s["intent"]
    if p.get("action") == "custom" and cfg.get("layers"):
        s["layers"] = copy.deepcopy(cfg["layers"])
    if p.get("action") and p["action"] != "slash":
        gain = STYLES.get(s["style"], (1, 1, 1))[1]
        for l in s["layers"]:
            if not l.get("finish"):
                l["power"] = min(50, l["power"] * gain)
    banned = set(p.get("exclude", []))
    if "ribbons" in banned:
        banned.add("ribbon")
    s["layers"] = [
        l
        for l in s["layers"]
        if l["kind"] not in banned and s["meshes"].get(l.get("mesh"), {}).get("shape") not in banned
    ]
    for burst in cfg.get("ignitions", []):
        t = burst["time"]
        life = burst.get("life", 0.42)
        loc = burst.get("position", [0, 0.38, 0])
        s["layers"].append(
            dict(
                id="Ignition" + str(len(s["layers"])),
                kind="particles",
                grid=4,
                material="ignition",
                color=burst.get("color", "ffd883"),
                power=3,
                rank=1,
                width=burst.get("width", 2),
                count=burst.get("count", 4),
                lifetime=life,
                speed=2,
                anchor=burst.get("anchor", "Origin"),
                keys=[K(t, loc), K(t + life, loc, a=0)],
            )
        )
    if "audio" in cfg:
        s["audio"] = cfg["audio"]
    if "framing" in cfg:
        s["framing"] = cfg["framing"]
