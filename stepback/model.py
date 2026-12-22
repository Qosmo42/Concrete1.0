from dataclasses import dataclass

import numpy as np


def similarity(source, target, weights):
    w = weights / weights.sum()
    ms = w @ source
    mt = w @ target
    a = source - ms
    b = target - mt
    norm = np.sum(w * np.sum(a * a, axis=1))
    dot = np.sum(w * np.sum(a * b, axis=1))
    cross = np.sum(w * (a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]))
    scale = np.hypot(dot, cross) / norm
    angle = np.arctan2(cross, dot)
    c, s = np.cos(angle), np.sin(angle)
    rotation = np.array([[c, -s], [s, c]])
    offset = mt - scale * ms @ rotation.T
    return scale, rotation, offset


def project(shape, depth, inverse_distance, tilt=(0.0, 0.0)):
    return (shape + depth[:, None] * np.asarray(tilt)) / (1.0 + depth * inverse_distance)[:, None]


@dataclass
class Fit:
    scale: float
    rotation: np.ndarray
    offset: np.ndarray
    tilt: np.ndarray
    local: np.ndarray
    chi2: float


def align(shape, depth, points, inverse_distance, weights, rounds=3):
    tilt = np.zeros(2)
    lever = depth / (1.0 + depth * inverse_distance)
    for _ in range(rounds):
        model = project(shape, depth, inverse_distance, tilt)
        scale, rotation, offset = similarity(model, points, weights)
        local = (points - offset) @ rotation / scale
        rest = local - shape / (1.0 + depth * inverse_distance)[:, None]
        norm = np.sum(weights * lever * lever)
        tilt = (weights * lever) @ rest / norm if norm > 1e-12 else np.zeros(2)
    model = project(shape, depth, inverse_distance, tilt)
    scale, rotation, offset = similarity(model, points, weights)
    local = (points - offset) @ rotation / scale
    chi2 = float(np.sum(weights * np.sum((local - model) ** 2, axis=1)))
    return Fit(scale, rotation, offset, tilt, local, chi2)


@dataclass
class FaceModel:
    shape: np.ndarray
    depth: np.ndarray
    noise: np.ndarray
    spread: np.ndarray

    def weights(self):
        return 1.0 / (self.noise ** 2 + self.spread ** 2)

    def fit(self, points, inverse_distance):
        return align(self.shape, self.depth, points, inverse_distance, self.weights())


def fit_depths(views, inverse_distances, tilts, grid):
    persons, _, count, _ = views.shape
    cost = np.zeros((count, grid.size))
    for column, candidate in enumerate(grid):
        shrink = 1.0 / (1.0 + candidate * inverse_distances)
        for i in range(persons):
            untilted = views[i] - (candidate * shrink)[:, None, None] * tilts[i][:, None, :]
            person = np.einsum("j,jkc->kc", shrink, untilted) / np.sum(shrink * shrink)
            cost[:, column] += np.sum((untilted - shrink[:, None, None] * person[None]) ** 2, axis=(0, 2))
    return grid[np.argmin(cost, axis=1)]


def train(points, inverse_distances, iterations=8, grid=np.linspace(-0.2, 0.2, 401)):
    persons, distances, count, _ = points.shape
    far = int(np.argmin(inverse_distances))
    weights = np.ones(count)
    reference = points[0, far] - points[0, far].mean(axis=0)
    reference /= np.sqrt(np.mean(np.sum(reference ** 2, axis=1)))
    depth = np.zeros(count)
    shape = reference
    for _ in range(iterations):
        fits = [[align(shape, depth, points[i, j], inverse_distances[j], weights) for j in range(distances)] for i in range(persons)]
        views = np.array([[fit.local for fit in row] for row in fits])
        tilts = np.array([[fit.tilt for fit in row] for row in fits])
        depth = fit_depths(views, inverse_distances, tilts, grid)
        shrink = 1.0 / (1.0 + depth[None, :] * inverse_distances[:, None])
        clean = views - (depth[None, :] * shrink)[None, :, :, None] * tilts[:, :, None, :]
        person = np.einsum("jk,ijkc->ikc", shrink, clean) / np.sum(shrink * shrink, axis=0)[None, :, None]
        shape = person.mean(axis=0)
        center = shape.mean(axis=0)
        size = np.sqrt(np.mean(np.sum((shape - center) ** 2, axis=1)))
        shape = (shape - center) / size
        person = (person - center) / size
        predicted = shrink[None, :, :, None] * person[:, None]
        noise = np.sqrt(np.mean(np.sum((clean / size - predicted) ** 2, axis=3), axis=(0, 1)) / 2)
        spread = np.sqrt(np.mean(np.sum((person - shape) ** 2, axis=2), axis=0) / 2)
        weights = 1.0 / (noise ** 2 + spread ** 2)
    return FaceModel(shape=shape, depth=depth, noise=noise, spread=spread)


def estimate(model, points, grid=np.linspace(0.0, 4.0, 401)):
    chi2 = np.array([model.fit(points, w).chi2 for w in grid])
    best = int(np.argmin(chi2))
    dof = 2 * points.shape[0] - 7
    if 0 < best < grid.size - 1:
        y0, y1, y2 = chi2[best - 1], chi2[best], chi2[best + 1]
        step = grid[1] - grid[0]
        curvature = (y0 - 2 * y1 + y2) / step ** 2
        w = grid[best] + 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2) * step
        sigma = np.sqrt(2.0 / curvature) if curvature > 0 else np.inf
    else:
        w, sigma = grid[best], np.inf
    return w, sigma, chi2[best] / dof


def correct(model, points, inverse_distance, target_inverse_distance, target_tilt=None):
    fit = model.fit(points, inverse_distance)
    tilt = fit.tilt if target_tilt is None else np.asarray(target_tilt)
    stretch_now = 1.0 + model.depth * inverse_distance
    stretch_target = 1.0 + model.depth * target_inverse_distance
    own = fit.local * stretch_now[:, None] - model.depth[:, None] * fit.tilt
    moved = (own + model.depth[:, None] * tilt) / stretch_target[:, None]
    return fit.scale * moved @ fit.rotation.T + fit.offset