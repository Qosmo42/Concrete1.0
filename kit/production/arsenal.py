"""Parametric props. Y up, tip at zero, one indexed mesh per material group."""

from math import sin, cos, tau, pi
import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage as nd

KINDS = "sword greatsword dagger katana spear axe scythe shield chain talisman".split()


def inspect_image(path, crop=None, flip=None):
    # Use the outside border to reject flat, alpha and checker backgrounds.
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im).convert("RGBA")
        if crop:
            im = im.crop(tuple(round(x * d) for x, d in zip(crop, im.size * 2)))
        im.thumbnail((600, 600))
        a = np.asarray(im, dtype=float)
    rgb = a[:, :, :3]
    edge = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    bg = np.median(edge, axis=0)
    mask = a[:, :, 3] > 120
    if mask.mean() > 0.94:
        mask &= np.linalg.norm(rgb - bg, axis=-1) > max(
            43, min(110, np.percentile(np.linalg.norm(edge - bg, axis=-1), 75) * 1.5)
        )
    lab, n = nd.label(nd.binary_closing(mask, iterations=2))
    sizes = np.bincount(lab.ravel())[1:]
    if not n or max(sizes) < 28:
        return {}
    y, x = np.where(lab == 1 + sizes.argmax())
    pts = np.stack([x, y], 1)
    U = np.linalg.eigh(np.cov(pts.T))[1]
    v, u = ((pts - pts.mean(0)) @ U).T
    length = np.ptp(u)
    u = (u - u.min()) / length
    v /= length

    def bounds(t):
        arr = v[np.abs(u - t) < 0.019]
        return [float(arr.min()), float(arr.max())] if len(arr) else [0, 0]

    b = np.array([bounds(t) for t in np.linspace(0.01, 0.99, 41)])
    width = b[:, 1] - b[:, 0]
    if flip if flip is not None else np.argmax(width) < 20:
        b = -b[::-1, ::-1]
        width = width[::-1]
    ratio = float(1 / max(0.001, width.max()))
    c = rgb[y, x]
    hot = c[(c.max(1) - c.min(1) > 40) & (c.max(1) > 115)]
    result = dict(
        aspect=round(ratio, 2),
        sheet=int((sizes > sizes.max() * 0.33).sum()) > 1,
        coverage=round(float(len(x) / mask.size), 3),
        profile=np.round(b, 4).tolist(),
        guard=float(np.argmax(width) / 40),
        background=np.round(bg).tolist(),
    )
    if len(hot) > 10:
        result["accent"] = "".join("%02x" % int(z) for z in np.percentile(hot, 75, axis=0))
    return result


class Solid:
    def __init__(self):
        self.v = []
        self.f = []
        self.uv = []

    def face(self, idx, coords):
        self.f.append(list(idx))
        self.uv.append(coords)

    def loft(self, stations, sides=6, roll=0, spin=0):
        # Each station carries offset, height, depth, half-width and thickness.
        base = len(self.v)
        for i, (x, y, z, w, d) in enumerate(stations):
            for j in range(sides):
                a = tau * j / sides + spin
                X = x + w * cos(a)
                self.v.append(
                    [
                        round(X * cos(roll) - y * sin(roll), 6),
                        round(X * sin(roll) + y * cos(roll), 6),
                        round(z + d * sin(a), 6),
                    ]
                )
            if i:
                for j in range(sides):
                    a = base + (i - 1) * sides + j
                    b = base + (i - 1) * sides + (j + 1) % sides
                    u = j / sides
                    v = (i - 1) / (len(stations) - 1)
                    r = (j + 1) / sides
                    t = i / (len(stations) - 1)
                    self.face([a, a + sides, b], [[u, v], [u, t], [r, v]])
                    self.face([b, a + sides, b + sides], [[r, v], [u, t], [r, t]])
        for top in (0, 1):
            a = base + top * (len(stations) - 1) * sides
            for j in range(1, sides - 1):
                order = [0, j + 1, j] if top else [0, j, j + 1]
                self.face(
                    [a + k for k in order],
                    [[0.5 + 0.48 * cos(tau * k / sides), 0.5 + 0.48 * sin(tau * k / sides)] for k in order],
                )

    def json(self):
        return dict(shape="mesh", vertices=self.v, triangles=self.f, uv=self.uv)


def model(kind="greatsword", theme="obsidian", ref=None, custom=None):
    if kind not in KINDS:
        raise ValueError(kind)
    ref = ref or {}
    custom = custom or {}
    body, trim, glow, hide = Solid(), Solid(), Solid(), Solid()
    W = {
        "sword": 0.31,
        "greatsword": 0.57,
        "dagger": 0.33,
        "katana": 0.19,
        "spear": 0.35,
        "scythe": 0.092,
        "axe": 0.16,
        "shield": 1.6,
        "chain": 0.18,
        "talisman": 0.72,
    }[kind]
    H = {"spear": 1.65, "dagger": 2.75, "axe": 1.6, "shield": 3.7, "chain": 3.7, "talisman": 2.5}.get(
        kind, 4.4
    )
    L = {
        "spear": 7.4,
        "dagger": 4.1,
        "axe": 5.7,
        "scythe": 6.8,
        "shield": 3.7,
        "chain": 3.7,
        "talisman": 2.5,
    }.get(kind, H + 1.52)
    curved = kind == "katana"
    tooth = theme in ("obsidian", "infernal", "shadow") and kind in ("greatsword", "sword", "dagger")
    profile = custom.get("profile")
    if not profile and ref.get("profile") and kind in ("sword", "greatsword", "dagger", "katana"):
        b = np.asarray(ref["profile"])
        cut = int(np.clip(ref["guard"] * 40 - 2, 19, 31))
        b = (b[:cut] - b[0].mean()) * L
        b[:, 0] -= np.linspace(0, b[-1].mean(), cut)
        b[:, 1] -= np.linspace(0, b[-1].mean(), cut)
        profile = [
            [i / (cut - 1), float(np.clip(q.mean(), -0.65, 0.65)), float(np.clip(np.ptp(q) / 2, 0.055, 0.84))]
            for i, q in enumerate(b)
        ]
        profile[0] = [0, 0, 0.008]
    if not profile:
        shape = (
            [
                (0, 0.016),
                (0.14, 0.78),
                (0.24, 0.59),
                (0.25, 0.96),
                (0.32, 0.7),
                (0.34, 0.91),
                (0.58, 0.6),
                (0.68, 1),
                (0.705, 0.78),
                (0.86, 1.16),
                (1, 0.73),
            ]
            if tooth
            else [(0, 0.018), (0.16, 0.82), (0.45, 1), (0.88, 0.92), (1, 0.76)]
        )
        if kind == "spear":
            shape = [(0, 0.02), (0.48, 1), (0.69, 0.56), (0.83, 1.44), (1, 0.31)]
        if kind in ("shield", "talisman"):
            shape = [(0, 0.012), (0.22, 0.64), (0.65, 1), (0.88, 0.94), (1, 0.08)]
        profile = [[u, (0.51 * (1 - u) ** 2 if curved else 0), w * W] for u, w in shape]
    if not 2 <= len(profile) <= 120 or any(a[0] >= b[0] for a, b in zip(profile, profile[1:])):
        raise ValueError("profile requires increasing stations")
    if kind == "chain":
        for i in range(8):
            for side in (-1, 1):
                (body if i % 2 else trim).loft(
                    [
                        (
                            side * 0.18 * sin(pi * j / 8) * (1 if i % 2 else 0),
                            i * 0.44 + 0.61 * j / 8,
                            side * 0.18 * sin(pi * j / 8) * (0 if i % 2 else 1),
                            0.054,
                            0.054,
                        )
                        for j in range(9)
                    ],
                    6,
                )
        glow.loft([(0, 0, 0, 0.02, 0.02), (0, 0.15, 0, 0.11, 0.11), (0, 0.32, 0, 0.014, 0.014)])
    else:
        stations = [(x, u * H, 0, w, min(0.16, 0.04 + 0.23 * w)) for u, x, w in profile]
        if custom.get("split") and kind in ("sword", "dagger", "greatsword"):
            for side in (-1, 1):
                body.loft(
                    [
                        (
                            x + side * (w * 0.67 + 0.083 * max(0, 1 - (y / H) ** 8)),
                            y,
                            z,
                            w * (0.33 if y < 0.83 * H else 0.78),
                            d,
                        )
                        for x, y, z, w, d in stations
                    ]
                )
                glow.loft(
                    [
                        (x + side * (w * 0.34 + 0.083 * max(0, 1 - (y / H) ** 8)), y, 0, 0.013, 0.023)
                        for x, y, z, w, d in stations
                    ],
                    4,
                )
        else:
            body.loft(stations, 8 if kind in ("shield", "talisman") else 6)
        for side in (-1, 1):
            if curved and side < 0:
                continue
            trim.loft(
                [(x + side * w * 0.91, y, 0, max(0.004, w * 0.096), d * 0.23) for x, y, z, w, d in stations],
                4,
            )
            glow.loft(
                [
                    (x + side * w * 0.74, y, d * 0.445, max(0.003, w * 0.039), d * 0.11)
                    for x, y, z, w, d in stations
                ],
                4,
            )
            glow.loft(
                [
                    (x + side * w * 0.74, y, -d * 0.445, max(0.003, w * 0.039), d * 0.11)
                    for x, y, z, w, d in stations
                ],
                4,
            )
        for sign in () if custom.get("split") else (-1, 1):
            for j in range(5):
                y = (0.29 + 0.092 * j) * H
                x = float(np.interp(y, [a[1] for a in stations], [a[0] for a in stations]))
                d = float(np.interp(y, [a[1] for a in stations], [a[4] for a in stations]))
                glow.loft(
                    [
                        (x - 0.048, y, sign * d * 0.91, 0.008, 0.015),
                        (x + 0.037, y + 0.06, sign * d * 0.91, 0.023, 0.015),
                        (x - 0.014, y + 0.142, sign * d * 0.91, 0.007, 0.014),
                    ],
                    4,
                )
    if kind in ("axe", "scythe"):
        for side in [1] if kind == "scythe" else [-1, 1]:
            if kind == "axe":
                pts = [
                    (0.13, 0.05, 0.04),
                    (0.71, 0.37, 0.33),
                    (0.81, 0.71, 0.64),
                    (0.93, 1.11, 0.49),
                    (1.24, 1.46, 0.26),
                    (1.45, 1.74, 0.02),
                ]
            else:
                pts = [
                    (0.11, 0.09, 0.08),
                    (0.6, 0.32, 0.6),
                    (1.28, 0.65, 0.69),
                    (2.05, 1.2, 0.41),
                    (2.54, 1.9, 0.18),
                    (2.8, 2.64, 0.012),
                ]
            body.loft([(side * x, y, 0, w, 0.135) for x, y, w in pts])
            glow.loft([(side * (x + w), y, 0, 0.048, 0.034) for x, y, w in pts])
    if kind not in ("shield", "chain", "talisman"):
        hide.loft([(0, H, 0, 0.122, 0.122), (0, L - 0.15, 0, 0.108, 0.108)], 10)
        for j in range(8):
            y = H + 0.07 + j * (L - H - 0.29) / 8
            trim.loft([(0, y, 0, 0.132, 0.132), (0, y + 0.043, 0, 0.132, 0.132)], 8)
        for y in [H, L - 0.18]:
            trim.loft(
                [(0, y - 0.22, 0, 0.101, 0.101), (0, y, 0, 0.228, 0.197), (0, y + 0.18, 0, 0.027, 0.027)], 8
            )
        for side in (-1, 1):
            reach = (0.33 if curved else 0.85 if kind == "sword" else 1.06) * custom.get("guardScale", 1)
            if kind in ("scythe", "axe", "spear"):
                reach = 0.36
            pts = [
                (1, -0.68, 0.012),
                (0.94, -0.34, 0.098),
                (0.75, -0.12, 0.14),
                (0.54, -0.06, 0.16),
                (0.43, 0.12, 0.18),
                (0.12, 0.24, 0.16),
                (0.04, 0.3, 0.035),
            ]
            body.loft([(side * reach * x, H + y * (0.27 if curved else 1), 0, w, 0.131) for x, y, w in pts])
            trim.loft(
                [(side * reach * x, H + y * (0.27 if curved else 1), 0.1, w * 0.43, 0.06) for x, y, w in pts],
                4,
            )
            if not curved and reach > 0.4:
                trim.loft(
                    [
                        (side * x, H + y, 0, w, 0.102)
                        for x, y, w in [
                            (0.55, -1, 0.012),
                            (0.39, -0.61, 0.079),
                            (0.48, -0.37, 0.119),
                            (0.18, -0.02, 0.133),
                            (0.13, 0.13, 0.084),
                        ]
                    ],
                    6,
                )
    else:
        H = L * 0.53
    for z in (-1, 1):
        for part, size, dep in [(trim, 0.37, 0.145), (body, 0.295, 0.201), (glow, 0.178, 0.267)]:
            part.loft(
                [
                    (0, H - size, z * dep, 0.012, 0.015),
                    (0, H, z * dep, size, 0.109),
                    (0, H + size, z * dep, 0.012, 0.015),
                ],
                6,
            )
    return {
        n: p.json() for n, p in zip(("Steel", "Filigree", "Core", "Wrap"), (body, trim, glow, hide)) if p.f
    }, dict(
        Tip=[profile[0][1] if curved else 0, 0, 0],
        Grip=[0, (H + L) / 2 if kind not in ("shield", "talisman", "chain") else H, 0],
        Guard=[0, H, 0],
        Core=[0, H, 0.27],
        EdgeL=[-W, 0.45 * H, 0],
        EdgeR=[W, 0.45 * H, 0],
        Pommel=[0, L, 0],
    )
