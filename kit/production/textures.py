"""Tileable masks (RGBA) and a periodic, advected 4x4 sprite sheet."""

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates


def bake(out, seed, n=512):
    rand = np.random.default_rng(seed)

    def noise(a):
        raw = gaussian_filter(rand.normal(size=(n, n)), a, mode="wrap")
        return raw / raw.std()

    def rgba(m, a):
        return Image.fromarray(np.uint8(np.clip(np.stack([m] * 3 + [a], -1), 0, 1) * 255))

    y, x = np.mgrid[0:n, 0:n] / n
    flow = 0.64 * noise((22, 41)) + 0.27 * noise((6, 16)) + 0.09 * noise((1, 6))
    grain = noise((1.5, 17))
    rib = np.abs(y - 0.5) * 2
    for name in ("silk", "frost", "fire", "rim"):
        a = np.ones_like(x)
        if name == "silk":
            m = 0.21 + 0.62 * x**2 + 0.67 * rib**6 + 0.26 * np.exp(-rib * 42) + 0.06 * grain + 0.05 * flow
        elif name == "rim":
            m = 0.69 + 0.18 * flow
        elif name == "frost":
            m = 0.62 + 0.22 * flow + 0.22 * grain + 0.26 * rib**5
            a = (1 - rib**3) * 1.45 + flow * 0.34
        else:
            m = 0.86 - 0.76 * rib + 0.28 * flow + 0.08 * grain
            a = (1 - rib) * 1.62 + flow * 0.48
        rgba(m, a).save(out / (name + ".png"))
    r0 = np.hypot(x - 0.5, y - 0.5) * 2
    wisps = noise(35) * 0.44 + noise(14) * 0.27 + noise(6) * 0.12 + noise(2) * 0.08 + noise(1) * 0.03
    mist = np.clip((1 - r0) * 4, 0, 1) * np.clip(0.72 - 0.54 * r0 + wisps, 0, 1) ** 1.4
    rgba(0.58 + wisps * 0.48, mist).save(out / "mist.png")
    sheet = Image.new("RGBA", (1024, 1024))
    r = np.hypot(x - 0.5, y - 0.5) * 2
    for i in range(16):
        t = i / 16
        warp = map_coordinates(
            flow, [(y + t) * n, (x + 0.03 * np.sin(6.283185 * t + flow)) * n], mode="grid-wrap", order=1
        )
        b = 1 - r + 0.18 * warp
        tile = rgba(0.82 + 0.14 * warp, np.clip(b * 2, 0, 1) ** 1.6 * np.clip((1 - r) * 7, 0, 1))
        sheet.paste(tile.resize((256, 256), Image.Resampling.LANCZOS), (256 * (i % 4), 256 * (i // 4)))
    sheet.save(out / "plume.png")


def pack(path, out):
    paths = sorted(path.glob("*.png"))
    if len(paths) not in (4, 16, 64):
        raise ValueError("supply 4/16/64 numbered PNG frames")
    k = int(len(paths) ** 0.5)
    n = 1024 // k
    sheet = Image.new("RGBA", (1024, 1024))
    for i, p in enumerate(paths):
        with Image.open(p) as img:
            if img.width != img.height:
                raise ValueError("use square frames")
            sheet.paste(
                img.convert("RGBA").resize((n, n), Image.Resampling.LANCZOS), (n * (i % k), n * (i // k))
            )
    with out.open("xb") as h:
        sheet.save(h, format="PNG")
