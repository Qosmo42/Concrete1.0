import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from stepback import camera, cmdp

dataset = cmdp.load()
people, shots = dataset.paths.shape
f_mm = np.full((people, shots), np.nan)
f_px = np.full((people, shots), np.nan)
for person in range(people):
    for shot in range(shots):
        focal_mm, focal_px = camera.focal(dataset.paths[person, shot])
        if focal_mm is not None:
            f_mm[person, shot], f_px[person, shot] = focal_mm, focal_px
np.savez(cmdp.ROOT / "scale.npz", f_mm=f_mm, f_px=f_px)
print("with focal:", np.sum(~np.isnan(f_mm)))