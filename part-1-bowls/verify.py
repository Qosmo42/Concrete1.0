"""Check paired trials and summarize either archived or newly computed data."""
from pathlib import Path
import sys
import numpy as np
from shapes import names

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "data"
rows = np.genfromtxt(root / "runs.csv", delimiter=",", names=True, dtype=None, encoding="utf8")
profiles = np.loadtxt(root / "profiles.csv", delimiter=",")
with np.load(root / "study.npz", allow_pickle=False) as data:
    np.testing.assert_array_equal(profiles, data["pop"])
    fit, val = data["fit"], data["val"]
    medians = np.median(fit[:, :, 0], axis=1)
    winners = [medians[:6].argmin(), 6 + medians[6:].argmin()]
    np.testing.assert_array_equal(winners, [data["ref"].item(), data["best"].item()])

for stage, ids, results, count in [("fit", range(54), fit, 12), ("validation", winners, val, 120)]:
    trials = rows[rows["stage"] == stage]
    np.testing.assert_array_equal(trials["profile"], np.repeat(ids, count))
    for field in ("radius_mm", "offset_mm"):
        paired = trials[field].reshape(len(ids), count)
        np.testing.assert_array_equal(paired, np.broadcast_to(paired[0], paired.shape))
    for col, field in enumerate(("peak_mm", "markers_above_97mm")):
        np.testing.assert_array_equal(trials[field], results[:, :, col].ravel())

peaks = np.median(val[:, :, 0], axis=1)
high = (val[:, :, 1] >= 3).sum(axis=1)
for i, idx in enumerate(winners):
    label = names[idx] if idx < 6 else f"Custom #{idx - 5:02}"
    print(f"{label} | median {peaks[i]:.2f} mm | high splashes {high[i]}/120")
for name, values in [("Median peak", peaks), ("High splash count", high)]:
    if values[0]:
        print(f"{name} change {(values[1] / values[0] - 1):+.1%}")
