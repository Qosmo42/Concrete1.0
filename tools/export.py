import json
from pathlib import Path

import numpy as np
from mediapipe.tasks.python.vision import FaceLandmarksConnections

from common import inverse_distances, landmarks
from stepback import cmdp, distance, model

OUT = Path(__file__).resolve().parent.parent / "web" / "params.json"


def oval_loop():
    following = {edge.start: edge.end for edge in FaceLandmarksConnections.FACE_LANDMARKS_FACE_OVAL}
    loop = [next(iter(following))]
    while following[loop[-1]] != loop[0]:
        loop.append(following[loop[-1]])
    return loop


def triangles():
    edges = [(edge.start, edge.end) for edge in FaceLandmarksConnections.FACE_LANDMARKS_TESSELATION]
    neighbours = {}
    for start, end in edges:
        neighbours.setdefault(start, set()).add(end)
        neighbours.setdefault(end, set()).add(start)
    return sorted({tuple(sorted((start, end, third))) for start, end in edges for third in neighbours[start] & neighbours[end]})


def rounded(values, digits):
    return np.round(values, digits).tolist()


dataset = cmdp.load()
calibration = np.load(cmdp.ROOT / "calibration.npz")
face = model.train(landmarks()[dataset.train], inverse_distances(dataset))
loop = oval_loop()
mesh = triangles()
params = {
    "shape": rounded(face.shape, 6),
    "depth": rounded(face.depth, 6),
    "noise": rounded(face.noise, 7),
    "spread": rounded(face.spread, 7),
    "shapeCalibration": [round(float(x), 6) for x in calibration["shape"]],
    "iris": {"mm": distance.IRIS_MM, "sdMm": distance.IRIS_SD_MM, "pixelNoise": round(float(calibration["lens"][2]), 6), "inflate": round(float(calibration["lens"][3]), 6)},
    "oval": loop,
    "triangles": mesh,
}
OUT.parent.mkdir(exist_ok=True)
OUT.write_text(json.dumps(params, separators=(",", ":")))
print("oval", len(loop), "triangles", len(mesh), "bytes", OUT.stat().st_size)