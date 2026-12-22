import numpy as np

from common import FAR, fit_residual, inverse_distances, landmarks, mismatch, own_shape, share_removed
from stepback import cmdp, distance, model

NEAR_SHOTS = (0, 1, 2)

dataset = cmdp.load()
points = landmarks()
focal = np.load(cmdp.ROOT / "scale.npz")
calibration = np.load(cmdp.ROOT / "calibration.npz")
lens = distance.Lens(*calibration["lens"][:2], calibration["lens_cov"], *calibration["lens"][2:])
shape_calibration = distance.ShapeCalibration(*calibration["shape"])
inverse = inverse_distances(dataset)
face = model.train(points[dataset.train], inverse)
left, right = distance.iris_pixels(points)


def measured(person, shot):
    raw_w, fit_sigma, _ = model.estimate(face, points[person, shot])
    shape_w, shape_u = distance.shape_inverse_distance(shape_calibration, raw_w, fit_sigma)
    focal_mm, focal_px = focal["f_mm"][person, shot], focal["f_px"][person, shot]
    if np.isnan(focal_mm):
        return shape_w
    scale_z, scale_u = distance.scale_distance(lens, focal_mm, focal_px, left[person, shot], right[person, shot])
    return distance.combine(shape_w, shape_u, 1000.0 / scale_z, 1000.0 * scale_u / scale_z ** 2)[0]


for near_shot in NEAR_SHOTS:
    removed, removed_oracle, before_all, after_all = [], [], [], []
    for person in dataset.test:
        fits = [face.fit(points[person, shot], inverse[shot]) for shot in range(len(inverse))]
        own = own_shape(face, fits, inverse)
        floor = np.hypot(fit_residual(face, fits[near_shot], own, inverse[near_shot]), fit_residual(face, fits[FAR], own, inverse[FAR]))
        tilt = fits[FAR].tilt
        near, far = points[person, near_shot], points[person, FAR]
        before = mismatch(near, far)
        after = mismatch(model.correct(face, near, measured(person, near_shot), inverse[FAR], tilt), far)
        oracle = mismatch(model.correct(face, near, inverse[near_shot], inverse[FAR], tilt), far)
        removed.append(share_removed(before, after, floor))
        removed_oracle.append(share_removed(before, oracle, floor))
        before_all.append(before)
        after_all.append(after)
    print(f"{dataset.distances_mm[near_shot] / 10:4.0f} cm -> 488 cm: before {np.median(before_all) * 100:.2f}% after {np.median(after_all) * 100:.2f}%, perspective part removed median {np.median(removed) * 100:.0f}% (true distance {np.median(removed_oracle) * 100:.0f}%)")