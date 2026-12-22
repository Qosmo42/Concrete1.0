import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from stepback import cmdp, distance, model

CASES = ((2, 0), (7, 3), (50, 6))
TARGET_INVERSE = 0.3

params = json.loads((ROOT / "web" / "params.json").read_text())
face = model.FaceModel(np.array(params["shape"]), np.array(params["depth"]), np.array(params["noise"]), np.array(params["spread"]))
points = np.load(cmdp.ROOT / "landmarks.npz")["points"]
focal = np.load(cmdp.ROOT / "scale.npz")
calibration = np.load(cmdp.ROOT / "calibration.npz")
lens = distance.Lens(*calibration["lens"][:2], calibration["lens_cov"], params["iris"]["pixelNoise"], params["iris"]["inflate"])
shape_calibration = distance.ShapeCalibration(*params["shapeCalibration"])
left, right = distance.iris_pixels(points)
cases = []
for person, shot in CASES:
    photo = points[person, shot]
    f_mm, f_px = focal["f_mm"][person, shot], focal["f_px"][person, shot]
    raw_w, sigma, chi2nu = model.estimate(face, photo)
    corrected = model.correct(face, photo, raw_w, TARGET_INVERSE)
    shape_w, shape_u = distance.shape_inverse_distance(shape_calibration, raw_w, sigma)
    scale_z, scale_u = distance.scale_distance(lens, f_mm, f_px, left[person, shot], right[person, shot])
    combined = distance.combine(shape_w, shape_u, 1000.0 / scale_z, 1000.0 * scale_u / scale_z ** 2)
    cases.append({"points": photo.ravel().tolist(), "w": raw_w, "sigma": sigma, "chi2nu": chi2nu, "corrected": corrected.ravel().tolist(),
                  "focal": {"mm": float(f_mm), "px": float(f_px)}, "combined": list(combined)})
lens_json = {"a": lens.a_mm, "b": lens.b, "cov": lens.cov.tolist()}
(ROOT / "tests" / "fixture.json").write_text(json.dumps({"lens": lens_json, "cases": cases}))
print("cases", len(cases))