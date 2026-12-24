"""Authored alpha masks shared by Blender and Roblox. Coordinates use Design UV origin at the top."""

import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image

NAMES = {
    "ignition",
    "inkWash",
    "glint",
    "powder",
    "corona",
    "undertow",
    "cutInk",
    "cutFlare",
    "cutAura",
    "wisp",
    "flareTip",
    "falloff","riftFog","riftSun","riftWire","nebula","filaments","starGas","gleam",
    "inkRim",
    "blueWell",
    "foam",
}


def bake(out, spec):
    used = NAMES.intersection(l.get("material") for l in spec["layers"])
    if not used:
        return
    n = 512
    rng = np.random.default_rng(spec.get("seed", 17))
    y, x = np.mgrid[:n, :n] / (n - 1)

    # Design coordinates use V down, Blender importer already flips V.
    def noise(a, b):
        q = gaussian_filter(rng.normal(size=x.shape), [a, b], mode="wrap")
        return q / max(q.std(), 0.00001)

    def clamp(q):
        return np.clip(q, 0, 1)

    def bell(x, w):
        return np.exp(-((x / w) ** 2))

    def smooth(q):
        q = clamp(q)
        return q * q * (3 - 2 * q)

    edge = smooth(np.minimum.reduce([x, 1 - x, y, 1 - y]) * 25)
    raw = {}

    def save(name, a):
        if name not in used:
            return
        alpha = Image.fromarray(np.uint8(255 * clamp(a)))
        pic = Image.new("RGBA", (n, n), "white")
        pic.putalpha(alpha)
        pic.save(out / (name + ".png"))
        # Two alpha samples per byte. White RGB keeps the emitter tint intact.
        res = 384 if name in ("nebula","filaments","starGas","gleam") else (
            192
            if name
            in (
                "riftSun","riftFog","riftWire",
                "inkWash",
                "undertow",
                "corona",
                "cutInk",
                "cutFlare",
                "cutAura",
                "wisp",
                "inkRim",
                "blueWell",
                "foam",
            )
            else 96
        )
        u = np.array(alpha.resize((res, res), Image.Resampling.LANCZOS), dtype=np.uint8).reshape(-1)
        u = np.minimum((u.astype(np.uint16) + 8) // 17, 15).astype(np.uint8)
        raw[name] = dict(width=res, alpha=((u[::2] << 4) | u[1::2]).tobytes().hex())

    if "ignition" in used:
        # A grid of independent expanding energy fronts for one-shot emitters.
        t = (np.floor(np.minimum(y * 4, 3.999)) * 4 + np.floor(np.minimum(x * 4, 3.999))) / 16
        u = (x * 4) % 1 - 0.5
        v = (y * 4) % 1 - 0.5
        dist = np.hypot(u, v) + 0.023 * np.sin(11 * np.arctan2(v, u) + 6 * t)
        save("ignition", np.exp(-(((dist - 0.06 - 0.38 * t) / (0.068 - 0.038 * t)) ** 2)) * (1 - t))
    r = 2 * np.hypot(x - 0.5, y - 0.5)
    save(
        "glint",
        clamp(0.98 * bell(r, 0.118) + 0.163 * bell(r, 0.325) + 0.038 * bell(r, 0.602)) * smooth(1 - r**4),
    )
    save("falloff", bell(r, 0.46) * smooth((1 - r) * 4))
    fbm = 0.64 * noise(31, 26) + 0.33 * noise(10, 13) + 0.13 * noise(4, 3) + 0.04 * noise(1, 1)
    save("powder", edge * smooth((1 - r + 0.145 * fbm) * 1.41) * clamp(0.56 + 0.21 * fbm))
    swirl = 0.65 * noise(18, 48) + 0.31 * noise(6, 23) + 0.09 * noise(2, 8)
    fine = noise(3.4, 19)
    v = y + 0.062 * np.sin(x * 12) + 0.059 * swirl + 0.011 * fine
    mid = bell(v - 0.55, 0.27)
    taper = np.sin(np.pi * x) ** 0.67
    save(
        "inkWash",
        edge * smooth((1.62 * mid + 0.26 * swirl + 0.14 * fine - 0.34) * 1.32) * smooth(taper * 2),
    )
    save("undertow", edge * clamp(0.62 * bell(v - 0.47, 0.36) + 0.26 * swirl + 0.09 * fine) * taper)
    hot = bell(v - 0.55, 0.213)
    cuts = smooth((fine * 0.38 + swirl * 0.58 + hot - 0.63) * 1.86)
    save("corona", edge * (0.105 * mid + cuts * 0.89) * smooth(2 * taper) * smooth(2 * mid))
    u = x + 0.063 * np.sin(y * 9) + 0.052 * noise(36, 12) + 0.017 * noise(15, 4)
    h = 0.045 + 0.32 * (1 - y) ** 0.65
    save("wisp", edge * bell(u - 0.51, h) * clamp(0.92 + 0.24 * fbm) * smooth(6 * y) * smooth(10 * (1 - y)))
    save(
        "flareTip",
        edge * bell(u - 0.50, 0.15 + 0.23 * y) * bell(y - 0.801, 0.163) * clamp(0.93 + 0.18 * fbm),
    )
    # Polar masks for one continuous basin of ink with broken, turbulent foam.
    a = np.arctan2(y - 0.5, x - 0.5)
    turn = a + 3.2 * r + 0.12 * fbm
    q = r + 0.031 * np.sin(5 * turn) + 0.025 * np.sin(8 * turn + 1.8) + 0.037 * fbm
    rim = smooth((0.98 - r) * 18)
    save("inkRim", rim * smooth((q - 0.44) * 6) * smooth((0.91 - q) * 16) * clamp(0.92 + 0.23 * fbm))
    save("blueWell", rim * smooth((0.94 - q) * 7) * clamp(0.76 + 0.19 * fbm + 0.14 * np.cos(6 * turn)))
    froth = 0.29 * np.cos(5 * turn) + 0.22 * np.sin(8 * turn) + 0.26 * fbm + 0.096 * fine
    save("foam", rim * smooth((0.91 - q) * 9) * smooth((q - 0.06) * 5) * clamp(0.38 + froth))
    if used.intersection({"cutInk", "cutFlare", "cutAura"}):
        from PIL import ImageDraw

        # Angular masks have split points and gaps. Only light spill is blurred.
        def cut(solids, holes=()):
            mask = Image.new("L", (n, n))
            draw = ImageDraw.Draw(mask)
            for shapes, value in ((solids, 255), (holes, 0)):
                for poly in shapes:
                    draw.polygon(
                        [
                            (round(i * (n - 1) / 100), round(j * (n - 1) / 100))
                            for i, j in zip(poly[::2], poly[1::2])
                        ],
                        fill=value,
                    )
            return np.asarray(mask, dtype=float) / 255

        ink = cut(
            [
                [
                    1,
                    53,
                    10,
                    28,
                    16,
                    24,
                    12,
                    33,
                    24,
                    17,
                    32,
                    15,
                    42,
                    6,
                    31,
                    30,
                    33,
                    40,
                    41,
                    40,
                    52,
                    24,
                    45,
                    44,
                    38,
                    51,
                    34,
                    59,
                    42,
                    79,
                    28,
                    67,
                    24,
                    71,
                    14,
                    87,
                    17,
                    70,
                    13,
                    64,
                    6,
                    67,
                ],
                [17, 9, 23, 4, 21, 10, 15, 19],
                [39, 22, 47, 10, 43, 21, 37, 31],
                [
                    47,
                    66,
                    55,
                    47,
                    68,
                    32,
                    72,
                    14,
                    84,
                    33,
                    98,
                    50,
                    87,
                    56,
                    91,
                    75,
                    78,
                    58,
                    71,
                    65,
                    62,
                    89,
                    64,
                    64,
                    61,
                    56,
                    56,
                    55,
                ],
                [73, 81, 78, 66, 82, 74, 80, 86, 74, 93],
                [49, 76, 55, 67, 52, 78],
            ],
            [[19, 48, 29, 34, 23, 51, 20, 60], [60, 46, 69, 40, 65, 47]],
        )
        fire = cut(
            [
                [13, 57, 20, 36, 27, 31, 23, 39, 31, 38, 37, 26, 29, 48, 26, 45, 20, 46],
                [38, 27, 48, 11, 53, 13, 61, 28, 54, 23, 57, 41, 50, 30, 47, 32, 45, 22],
                [54, 54, 61, 42, 65, 43, 69, 26, 76, 32, 86, 55, 74, 45, 70, 54, 69, 43, 63, 49],
                [36, 68, 41, 51, 42, 63, 38, 76],
                [78, 17, 87, 34, 81, 26],
            ]
        )
        # Negative space across the crest prevents a continuous pipe silhouette.
        ink *= (x < 0.44 + y * 0.026) | (x > 0.554 - y * 0.04)
        save("cutInk", ink)
        # Limit the hottest fragments to the brow so the legs stay black.
        fire *= smooth((x - 0.276) * 29) * smooth((0.73 - x) * 27)
        save("cutFlare", fire)
        save("cutAura", edge * clamp(gaussian_filter(fire, 20) * 1.98 + gaussian_filter(fire, 54) * 0.93))
    if used.intersection({"riftFog","riftSun","riftWire"}):
        dx=x*2-1;dy=y*2-1
        R=np.hypot(dx,dy);phi=np.arctan2(dy,dx)
        cloud=noise(24,37)*.36+noise(9,15)*.18+noise(2,5)*.13+noise(.8,2)*.05
        jets=sum(np.cos(k*phi+.19*np.sin(8*phi)+rng.uniform(-3,3)) for k in (47,53,89,113,143,197,248,311))
        sun=bell(R-.524,.078)*.85+bell(R-.54,.17)*.26+bell(R-.60,.155)*np.maximum(.0,jets+.4)*.14
        save("riftSun",edge*sun*clamp(1+cloud*.24))
        save("riftFog",edge*bell(R,.54)*smooth((1-R)*4)*clamp(.64+cloud*.45))
        save("riftWire",edge*(bell(R-.77,.044)*.8+bell(R-.77,.15)*clamp(.41+cloud*.59)+bell(R,.6)*.24))
    if used.intersection({"nebula","filaments"}):
        # Wrap the full longitude and fade to the poles. Keep a broken, brighter horizon.
        warp=noise(22,17)*.022+noise(6,4)*.005
        axis=y-.524+warp+.03*np.sin(6*np.pi*x)+.018*np.sin(12*np.pi*x)
        cloud=.23*noise(18,13)+.13*noise(7,4)+.066*noise(2,1.3)+.037*noise(.5,.5)
        bank=bell(axis,.13)*clamp(.41+cloud)+.14*bell(y-.5,.055)+bell(axis+.218,.137)*clamp(.41-cloud)+bell(axis-.235,.14)*clamp(.32-cloud)
        fil=bell(axis+.025,.055)*clamp(.38+.28*noise(6,10)+.19*noise(2,3)+.1*noise(.6,.8))
        for name,pixels in [("nebula",bank),("filaments",fil)]:
            pixels[:,-1]=pixels[:,0]
            save(name,pixels*smooth((.5-abs(y-.5))*4))
    if used.intersection({"starGas","gleam"}):
        X=x*2-1;Y=y*2-1
        dust=noise(19,24)*.21+noise(6,10)*.14+noise(2,3)*.105+noise(.65,.78)*.08
        warp=noise(24,19)*.052+noise(4,7)*.013
        arm=np.sin(8*(Y+.36*X)+11*X*X+warp*24)
        fade=bell(X,.54)*bell(Y,.57)*smooth((.97-np.hypot(X,Y))*5)
        save("starGas",edge*fade*clamp(.68+dust+.14*arm+.12*noise(2,19)))
        ripples=noise(.76,14)*.015+noise(4,28)*.025
        strip=bell(X+ripples,.39)*bell(Y,.53)
        hits=clamp(.17+.23*noise(.7,8)+.115*noise(.45,31)+.09*noise(2,20))
        save("gleam",edge*strip*hits*clamp(.95+.32*noise(4,17)))
    spec["softMasks"] = raw
