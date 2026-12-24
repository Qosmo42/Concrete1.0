"""Reusable non-directional, tiling finish maps and an original ignition atlas."""

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter


def bake(out, spec):
    rng = np.random.default_rng(spec["seed"])
    y, x = np.mgrid[:512, :512] / 512
    grain = rng.normal(size=x.shape)

    def store(n, a):
        Image.fromarray(np.uint8(np.clip(a * 255, 0, 255))).save(out / (n + ".png"))

    for name in ("Steel", "Filigree", "Wrap"):
        h = gaussian_filter(grain, (3.2, 0.56), mode="wrap") * 0.14
        if name == "Wrap":
            h += 0.14 * (np.sin(2 * np.pi * (11 * y + 2 * x)) > 0.65)
        else:
            h += 0.06 * np.sin(2 * np.pi * (x * 12 + np.sin(y * 2 * np.pi) * 0.7))
        d, u = np.gradient(h)
        store(name + "Roughness", (0.73 if name == "Wrap" else 0.29) + h)
        store(name + "Normal", np.stack([0.5 - u, 0.5 - d, 0.995 + 0 * h], 2))
    u = (x * 4) % 1 - 0.5
    v = (y * 4) % 1 - 0.5
    t = ((y * 4).astype(int) * 4 + (x * 4).astype(int)) / 16
    r = np.hypot(u, v) + 0.024 * np.sin(11 * np.arctan2(v, u) + 6 * t)
    alpha = np.exp(-(((r - 0.06 - 0.38 * t) / (0.068 - 0.038 * t)) ** 2)) * (1 - t)
    store("Ignition4x4", np.stack([x * 0 + 1] * 3 + [alpha], 2))
