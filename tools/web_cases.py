import json

import numpy as np
from PIL import Image

from common import landmarks
from stepback import cmdp

dataset = cmdp.load()
points = landmarks()
focal = np.load(cmdp.ROOT / "scale.npz")
calibration = np.load(cmdp.ROOT / "calibration.npz")
cases = []
for person in dataset.test:
    for shot in range(points.shape[1]):
        width, height = Image.open(dataset.paths[person, shot]).size
        f_mm, f_px = focal["f_mm"][person, shot], focal["f_px"][person, shot]
        lens_focal = {"mm": float(f_mm), "px": float(f_px)} if np.isfinite(f_mm) else None
        cases.append({"points": points[person, shot].ravel().tolist(), "width": width, "height": height, "focal": lens_focal, "trueMm": float(dataset.distances_mm[shot])})
lens = {"a": float(calibration["lens"][0]), "b": float(calibration["lens"][1]), "cov": calibration["lens_cov"].tolist()}
(cmdp.ROOT / "web_cases.json").write_text(json.dumps({"lens": lens, "cases": cases}))
print(len(cases))