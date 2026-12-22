import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from stepback import cmdp, model

LANDMARK_COUNT = 478
FAR = 6


def landmarks():
    return np.load(cmdp.ROOT / "landmarks.npz")["points"]


def inverse_distances(dataset):
    return 1000.0 / dataset.distances_mm


def mismatch(moved, reference, index=slice(None)):
    scale, rotation, offset = model.similarity(moved[index], reference[index], np.ones(len(moved[index])))
    aligned = scale * moved[index] @ rotation.T + offset
    return np.sqrt(np.mean(np.sum((aligned - reference[index]) ** 2, axis=1))) / np.ptp(reference[:, 0])


def above_floor(value, floor):
    return np.sqrt(max(value ** 2 - floor ** 2, 0.0))


def share_removed(before, after, floor):
    return 1 - above_floor(after, floor) / above_floor(before, floor)


def own_shape(face, fits, inverse):
    stretch = 1.0 + face.depth[None, :] * inverse[:, None]
    return np.mean([fit.local * stretch[shot][:, None] - face.depth[:, None] * fit.tilt for shot, fit in enumerate(fits)], axis=0)


def fit_residual(face, fit, own, inverse_distance):
    predicted = model.project(own, face.depth, inverse_distance, fit.tilt)
    return np.sqrt(np.mean(np.sum((fit.local - predicted) ** 2, axis=1))) / np.ptp(predicted[:, 0])