from __future__ import annotations

from typing import Iterable, List, Sequence

import numpy as np


def _point_triangle_inside(
    points: np.ndarray, a: np.ndarray, b: np.ndarray, c: np.ndarray, tol: float = 1e-9
) -> np.ndarray:
    v0 = b - a
    v1 = c - a
    v2 = points - a
    dot00 = float(np.dot(v0, v0))
    dot01 = float(np.dot(v0, v1))
    dot11 = float(np.dot(v1, v1))
    dot02 = v2 @ v0
    dot12 = v2 @ v1
    denom = dot00 * dot11 - dot01 * dot01
    if abs(denom) < 1e-12:
        return np.zeros(points.shape[0], dtype=bool)
    u = (dot11 * dot02 - dot01 * dot12) / denom
    v = (dot00 * dot12 - dot01 * dot02) / denom
    return (u >= -tol) & (v >= -tol) & (u + v <= 1.0 + tol)


def _point_segment_distance(points: np.ndarray, a: np.ndarray, b: np.ndarray) -> np.ndarray:
    ab = b - a
    denom = float(np.dot(ab, ab))
    if denom < 1e-15:
        return np.linalg.norm(points - a, axis=1)
    t = np.clip(((points - a) @ ab) / denom, 0.0, 1.0)
    closest = a + t[:, None] * ab
    return np.linalg.norm(points - closest, axis=1)


class ObstacleMap:
    def __init__(self, quads: Iterable[Sequence[Sequence[float]]]):
        arr = np.asarray(list(quads), dtype=float)
        if arr.ndim != 3 or arr.shape[1:] != (4, 3):
            raise ValueError("expected quadrilaterals with shape (4, 3)")
        self.quads = arr

    @classmethod
    def from_legacy_cm(cls) -> "ObstacleMap":
        return cls(np.asarray(LEGACY_OBSTACLES_CM, dtype=float) / 100.0)

    def transform_from_vicon_mm(
        self, positions_mm: np.ndarray, offset_m: Sequence[float] = (0.0, 0.0, 0.0)
    ) -> np.ndarray:
        return (
            np.asarray(positions_mm, dtype=float).reshape(-1, 3) / 1000.0
            + np.asarray(offset_m, dtype=float).reshape(1, 3)
        )

    def distance_batch(
        self, points: np.ndarray, offset_m: Sequence[float] = (0.0, 0.0, 0.0)
    ) -> np.ndarray:
        pts = np.asarray(points, dtype=float).reshape(-1, 3) + np.asarray(
            offset_m, dtype=float
        ).reshape(1, 3)
        if pts.shape[0] == 0:
            return np.zeros(0)
        best = np.full(pts.shape[0], np.inf)
        for quad in self.quads:
            a, b, c, d = quad
            normal = np.cross(b - a, c - a)
            norm = float(np.linalg.norm(normal))
            if norm < 1e-12:
                continue
            normal /= norm
            signed = (pts - a) @ normal
            projection = pts - signed[:, None] * normal
            inside = _point_triangle_inside(projection, a, b, c) | _point_triangle_inside(
                projection, a, c, d
            )
            plane_dist = np.abs(signed)
            edge_dist = np.minimum.reduce(
                [
                    _point_segment_distance(pts, a, b),
                    _point_segment_distance(pts, b, c),
                    _point_segment_distance(pts, c, d),
                    _point_segment_distance(pts, d, a),
                ]
            )
            best = np.minimum(best, np.where(inside, plane_dist, edge_dist))
        return best

    def distance(
        self, point: Sequence[float], offset_m: Sequence[float] = (0.0, 0.0, 0.0)
    ) -> float:
        return float(self.distance_batch(np.asarray(point, dtype=float), offset_m=offset_m)[0])

    def is_collision(
        self,
        point: Sequence[float],
        radius_m: float = 0.0,
        offset_m: Sequence[float] = (0.0, 0.0, 0.0),
    ) -> bool:
        return self.distance(point, offset_m=offset_m) <= float(radius_m)


def dist_to_all_obs_legacy_cm(p: Sequence[float]) -> float:
    return float(
        ObstacleMap.from_legacy_cm().distance(np.asarray(p, dtype=float) / 100.0)
        * 100.0
    )


if __name__ == "__main__":
    m = ObstacleMap.from_legacy_cm()
    for test in ([0.0, 0.0, 0.5], [-0.2, 0.0, 0.1], [10.0, 10.0, 10.0]):
        print(test, m.distance(test))
