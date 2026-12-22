"""Pure alternative collision geometry and TTC; does not alter sensor observations.

Occupied pixels are closed square cells. Boundary touching is conservatively contact,
including touching the map boundary. All lengths are metres and angles radians.
"""
from dataclasses import dataclass
import numpy as np

DETECTOR_VERSION = 'geometric_contact_clean_closing_ttc_v1'
CONTACT_EPSILON_M = 1e-12


def _finite(value, shape, name):
    array = np.asarray(value, dtype=np.float64)
    if array.shape != shape or not np.all(np.isfinite(array)):
        raise ValueError(f'{name} must be finite with shape {shape}')
    return array


@dataclass(frozen=True)
class OccupancyMap:
    occupied: np.ndarray
    resolution: float
    origin: np.ndarray

    def __post_init__(self):
        original = np.asarray(self.occupied)
        if original.dtype.kind not in 'buif' or not np.all(np.isfinite(original)):
            raise ValueError('occupied must contain finite numeric or boolean values')
        occupied = np.array(self.occupied, dtype=bool, copy=True)
        if occupied.ndim != 2 or not occupied.size:
            raise ValueError('occupied must be a nonempty 2-D array')
        resolution = float(self.resolution)
        if not np.isfinite(resolution) or resolution <= 0:
            raise ValueError('resolution must be positive and finite')
        origin = _finite(self.origin, (3,), 'origin').copy()
        occupied.flags.writeable = False
        origin.flags.writeable = False
        object.__setattr__(self, 'occupied', occupied)
        object.__setattr__(self, 'resolution', resolution)
        object.__setattr__(self, 'origin', origin)

    @classmethod
    def from_scanner(cls, scanner):
        yaw = np.arctan2(scanner.orig_s, scanner.orig_c)
        return cls(np.asarray(scanner.map_img) == 0, scanner.map_resolution,
                   [scanner.orig_x, scanner.orig_y, yaw])


def rectangle_map_corners(occupancy, pose, length=.58, width=.31):
    pose = _finite(pose, (3,), 'pose')
    if not np.all(np.isfinite([length, width])) or min(length, width) <= 0:
        raise ValueError('rectangle dimensions must be positive and finite')
    yaw = occupancy.origin[2]
    co, so = np.cos(yaw), np.sin(yaw)
    dx, dy = pose[:2] - occupancy.origin[:2]
    center = np.array([co*dx + so*dy, -so*dx + co*dy])
    angle = pose[2] - yaw
    c, s = np.cos(angle), np.sin(angle)
    axes = np.array([[c, s], [-s, c]])
    local = np.array([[-length/2, -width/2], [length/2, -width/2],
                      [length/2, width/2], [-length/2, width/2]])
    return center, axes, local @ axes + center


def rectangle_contact(occupancy, pose, length=.58, width=.31):
    """Four-axis OBB/square SAT, vectorized over occupied AABB candidates."""
    center, axes, corners = rectangle_map_corners(occupancy, pose, length, width)
    height, width_cells = occupancy.occupied.shape
    res = occupancy.resolution
    extent = np.array([width_cells*res, height*res])
    eps = CONTACT_EPSILON_M
    outside = bool(np.any(corners <= eps) or np.any(corners >= extent-eps))
    low = np.maximum(np.floor((corners.min(axis=0)-eps)/res).astype(int), 0)
    high = np.minimum(np.floor((corners.max(axis=0)+eps)/res).astype(int),
                      [width_cells-1, height-1])
    hit_cells = np.empty((0, 2), dtype=int)
    if np.all(low <= high):
        rows, cols = np.nonzero(occupancy.occupied[low[1]:high[1]+1, low[0]:high[0]+1])
        rows, cols = rows+low[1], cols+low[0]
        delta = np.column_stack(((cols+.5)*res, (rows+.5)*res)) - center
        c, s = axes[0]
        cellhalf = res/2
        obb_aabb = np.array([length/2*abs(c)+width/2*abs(s),
                             length/2*abs(s)+width/2*abs(c)])
        map_axes_overlap = np.all(np.abs(delta) <= obb_aabb+cellhalf+eps, axis=1)
        local_delta = delta @ axes.T
        obb_axes_overlap = np.all(np.abs(local_delta) <=
            np.array([length/2, width/2])+cellhalf*(abs(c)+abs(s))+eps, axis=1)
        hit = map_axes_overlap & obb_axes_overlap
        hit_cells = np.column_stack((rows[hit], cols[hit]))
    return dict(contact=bool(outside or len(hit_cells)), outside_map=outside,
                occupied_hit_count=int(len(hit_cells)), hit_cells_rc=hit_cells.tolist())


def _ttc_inputs(scan, speed, angles, side_distances, threshold):
    scan = np.asarray(scan, dtype=np.float64)
    if scan.ndim != 1 or not len(scan) or not np.all(np.isfinite(scan)):
        raise ValueError('scan must be a nonempty finite vector')
    angles = _finite(angles, scan.shape, 'angles')
    side = _finite(side_distances, scan.shape, 'side_distances')
    if np.any(side < 0) or not np.isfinite(speed) or not np.isfinite(threshold) or threshold <= 0:
        raise ValueError('invalid speed, envelope or TTC threshold')
    return scan, float(speed)*np.cos(angles), side


def _ttc(scan, speed, angles, side_distances, threshold, closing):
    scan, projected, side = _ttc_inputs(scan, speed, angles, side_distances, threshold)
    clearance = scan-side
    ratio = np.full(scan.shape, np.inf)
    np.divide(clearance, projected, out=ratio, where=projected != 0)
    eligible = (projected > 0) & (clearance >= 0) if closing else projected != 0
    triggers = eligible & (ratio >= 0) & (ratio < threshold)
    eligible_times = ratio[eligible & (ratio >= 0)]
    return dict(ttc=bool(triggers.any()), trigger_indices=np.flatnonzero(triggers).tolist(),
                min_ttc=float(eligible_times.min()) if len(eligible_times) else None)


def closing_ttc(scan, speed, angles, side_distances, threshold=.005):
    """Require closing velocity and nonnegative clearance; supports signed reverse speed."""
    return _ttc(scan, speed, angles, side_distances, threshold, True)


def ttc_components(noisy_scan, clean_scan, speed, angles, side_distances, threshold=.005):
    return dict(native_noisy=_ttc(noisy_scan, speed, angles, side_distances, threshold, False),
                closing_noisy=closing_ttc(noisy_scan, speed, angles, side_distances, threshold),
                native_clean=_ttc(clean_scan, speed, angles, side_distances, threshold, False),
                closing_clean=closing_ttc(clean_scan, speed, angles, side_distances, threshold))


def evaluate_collision(occupancy, pose, speed, clean_scan, angles, side_distances,
                       native_footprint=False):
    if not isinstance(native_footprint, (bool, np.bool_)):
        raise ValueError('native_footprint must be a boolean')
    geometry = rectangle_contact(occupancy, pose)
    ttc = closing_ttc(clean_scan, speed, angles, side_distances)
    return dict(collision=bool(geometry['contact'] or native_footprint or ttc['ttc']),
                geometric_contact=geometry['contact'], closing_ttc=ttc['ttc'],
                native_footprint=bool(native_footprint), geometry=geometry, ttc=ttc,
                version=DETECTOR_VERSION)
