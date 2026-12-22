import numpy as np

from common import LANDMARK_COUNT
from stepback import cmdp, landmarks

dataset = cmdp.load()
detector = landmarks.landmarker()
people, shots = dataset.paths.shape
points = np.full((people, shots, LANDMARK_COUNT, 2), np.nan)
for person in range(people):
    for shot in range(shots):
        found = landmarks.detect(detector, dataset.paths[person, shot])
        if found is not None:
            points[person, shot] = found
    print(person, flush=True)
missing = np.isnan(points[..., 0, 0]).sum()
np.savez_compressed(cmdp.ROOT / "landmarks.npz", points=points)
print("missing", missing)