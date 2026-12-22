import numpy as np

from common import inverse_distances, landmarks
from stepback import cmdp, distance, model

FOLDS = 4
DRAWS = 40000
CHI2_95 = 3.84
NEAR_SHOTS = 3

dataset = cmdp.load()
points = landmarks()
focal = np.load(cmdp.ROOT / "scale.npz")
f_mm, f_px = focal["f_mm"], focal["f_px"]
inverse = inverse_distances(dataset)
people, shots = dataset.paths.shape
true_mm = np.tile(dataset.distances_mm, (people, 1))
left, right = distance.iris_pixels(points)

has_focal = ~np.isnan(f_mm)
lens_rows = np.zeros((people, shots), bool)
lens_rows[dataset.train] = True
lens_rows &= has_focal
lens, lens_chi2nu = distance.fit_lens(f_mm[lens_rows], f_px[lens_rows], left[lens_rows], right[lens_rows], true_mm[lens_rows])
print(f"lens offset a={lens.a_mm:.0f} mm b={lens.b:.2f}, pixel noise {lens.pixel_noise*100:.2f}%, chi2/nu {lens_chi2nu:.2f}, inflate {lens.inflate:.2f}")

rng = np.random.default_rng(0)
folds = np.array_split(rng.permutation(dataset.train), FOLDS)
raw, truth = [], []
for held in folds:
    face = model.train(points[np.setdiff1d(dataset.train, held)], inverse)
    for person in held:
        for shot in range(shots):
            raw.append(model.estimate(face, points[person, shot])[:2])
            truth.append(inverse[shot])
raw = np.array(raw)
shape_calibration = distance.calibrate_shape(raw[:, 0], np.array(truth))
print(f"shape calibration: w = {shape_calibration.intercept:.3f} + {shape_calibration.slope:.3f} raw, common Type B {shape_calibration.common:.3f} /m")

face = model.train(points[dataset.train], inverse)
shot_of, low, high, shape_low, shape_high, consistency, combined_w, combined_u = ([] for _ in range(8))
for person in dataset.test:
    for shot in range(shots):
        raw_w, fit_sigma, _ = model.estimate(face, points[person, shot])
        shape_w, shape_u = distance.shape_inverse_distance(shape_calibration, raw_w, fit_sigma)
        if has_focal[person, shot]:
            scale_z, scale_u = distance.scale_distance(lens, f_mm[person, shot], f_px[person, shot], left[person, shot], right[person, shot])
            w, u, chi2 = distance.combine(shape_w, shape_u, 1000.0 / scale_z, 1000.0 * scale_u / scale_z ** 2)
        else:
            w, u, chi2 = shape_w, shape_u, np.nan
        interval = distance.interval(w, u, rng, draws=DRAWS)
        shape_interval = distance.interval(shape_w, shape_u, rng, draws=DRAWS)
        shot_of.append(shot)
        low.append(interval[0])
        high.append(interval[1])
        shape_low.append(shape_interval[0])
        shape_high.append(shape_interval[1])
        consistency.append(chi2)
        combined_w.append(w)
        combined_u.append(u)
shot_of, low, high, shape_low, shape_high, consistency = map(np.array, (shot_of, low, high, shape_low, shape_high, consistency))
truth_mm = dataset.distances_mm[shot_of]
inside = (low <= truth_mm) & (truth_mm <= high)
shape_inside = (shape_low <= truth_mm) & (truth_mm <= shape_high)
print("test coverage of 95% intervals and median width:")
for shot in range(shots):
    rows = shot_of == shot
    print(f"  {dataset.distances_mm[shot]/10:4.0f} cm: combined {inside[rows].mean()*100:3.0f}% [{np.median(low[rows])/10:.0f}, {np.median(high[rows])/10:.0f}] cm | shape only {shape_inside[rows].mean()*100:3.0f}% [{np.median(shape_low[rows])/10:.0f}, {np.median(shape_high[rows])/10:.0f}] cm")
measured = consistency[~np.isnan(consistency)]
print(f"two-path consistency chi2 (1 dof): median {np.median(measured):.2f}, over {CHI2_95}: {np.mean(measured > CHI2_95)*100:.0f}%")
print(f"61-122 cm combined coverage: {inside[shot_of < NEAR_SHOTS].mean()*100:.0f}% (target 90-98%)")
w, u = combined_w[0], combined_u[0]
gum = (1000 / (w + 1.96 * u), 1000 / (w - 1.96 * u))
monte_carlo = distance.interval(w, u, rng)
print(f"one photo: GUM-style [{gum[0]/10:.1f}, {gum[1]/10:.1f}] cm vs Monte Carlo shortest [{monte_carlo[0]/10:.1f}, {monte_carlo[1]/10:.1f}] cm")
np.savez(cmdp.ROOT / "calibration.npz", lens=[lens.a_mm, lens.b, lens.pixel_noise, lens.inflate], lens_cov=lens.cov, shape=[shape_calibration.intercept, shape_calibration.slope, shape_calibration.common])