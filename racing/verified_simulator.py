"""Fail-closed map contact checks layered on the vendored F110 simulator."""

import numpy as np
from numba import njit

from racing.collision_detectors import CONTACT_EPSILON_M, DETECTOR_VERSION, OccupancyMap
from racing.simulator_adapter import F1TenthAdapter


@njit(cache=True)
def has_rectangle_contact(occupied, resolution, origin, x, y, heading, length, width):
    """Boolean equivalent of rectangle_contact for the simulation hot path."""
    if not (np.isfinite(x) and np.isfinite(y) and np.isfinite(heading)):
        return True
    eps = CONTACT_EPSILON_M
    dx, dy = x - origin[0], y - origin[1]
    co, so = np.cos(origin[2]), np.sin(origin[2])
    center_x, center_y = co * dx + so * dy, -so * dx + co * dy
    c, s = np.cos(heading - origin[2]), np.sin(heading - origin[2])
    half_l, half_w, half_cell = length / 2, width / 2, resolution / 2
    reach_x = half_l * abs(c) + half_w * abs(s)
    reach_y = half_l * abs(s) + half_w * abs(c)
    low_x, high_x = center_x - reach_x - eps, center_x + reach_x + eps
    low_y, high_y = center_y - reach_y - eps, center_y + reach_y + eps
    rows, cols = occupied.shape
    if low_x <= 0 or low_y <= 0 or high_x >= cols * resolution or high_y >= rows * resolution:
        return True

    cell_reach = half_cell * (abs(c) + abs(s))
    for row in range(int(low_y / resolution), int(high_y / resolution) + 1):
        for col in range(int(low_x / resolution), int(high_x / resolution) + 1):
            if occupied[row, col]:
                dx = (col + .5) * resolution - center_x
                dy = (row + .5) * resolution - center_y
                if (abs(dx) <= reach_x + half_cell + eps
                        and abs(dy) <= reach_y + half_cell + eps
                        and abs(c * dx + s * dy) <= half_l + cell_reach + eps
                        and abs(-s * dx + c * dy) <= half_w + cell_reach + eps):
                    return True
    return False


@njit(cache=True)
def has_closing_ttc(scan, speed, cosines, side_distances, threshold):
    """Boolean closing-only TTC using the same ray envelope as the audited detector."""
    for i in range(len(scan)):
        projected = speed * cosines[i]
        clearance = scan[i] - side_distances[i]
        if projected > 0 and clearance >= 0 and clearance / projected < threshold:
            return True
    return False


class VerifiedF1TenthAdapter(F1TenthAdapter):
    """Preserve native noisy TTC by default and also test exact body contact."""

    def __init__(self, *args, collision_detector="native", **kwargs):
        if collision_detector not in ("native", DETECTOR_VERSION):
            raise ValueError(f"Unknown collision detector: {collision_detector}")
        super().__init__(*args, **kwargs)
        self.collision_detector = collision_detector
        self._occupancy = None
        self.wall_contact = None

    @property
    def ttc_triggered(self):
        return bool(self._sim is not None and self._sim.agents[0].in_collision)

    def step(self, action):
        self.wall_contact = None
        result = super().step(action)
        if self.wall_contact is None:
            # The base adapter short-circuits its footprint test on a TTC event.
            self._footprint_collision()
        return result

    def _init_simulator(self):
        super()._init_simulator()
        car = self._sim.agents[0]
        scanner = car.scan_simulator
        self._occupancy = OccupancyMap.from_scanner(scanner)
        if self.collision_detector == DETECTOR_VERSION:
            self._install_clean_ttc(car)

    @staticmethod
    def _install_clean_ttc(car):
        scanner = car.scan_simulator
        raycast = scanner.scan
        clean_scan = None

        def scan(pose, rng, std_dev=0.01):
            nonlocal clean_scan
            clean_scan = raycast(pose, None)
            if rng is None:
                return clean_scan.copy()
            # Match the vendored scanner's noise draw without a second raycast.
            return clean_scan + rng.normal(0., std_dev, size=scanner.num_beams)

        def check_ttc(_noisy_scan):
            collision = has_closing_ttc(clean_scan, car.state[3], car.cosines,
                                        car.side_distances, car.ttc_thresh)
            if collision:
                car.state[3] = 0.
                car.state[5:] = 0.
                car.accel = 0.
                car.steer_angle_vel = 0.
            car.in_collision = collision
            return collision

        scanner.scan = scan
        car.check_ttc = check_ttc

    def _footprint_collision(self):
        # Exact rectangle intersection includes every point sampled by the legacy test.
        occupancy = self._occupancy
        state = self._sim.agents[0].state
        self.wall_contact = bool(has_rectangle_contact(
            occupancy.occupied, occupancy.resolution, occupancy.origin,
            state[0], state[1], state[4], self._sim_params['length'], self._sim_params['width']))
        return self.wall_contact

    def close(self):
        super().close()
        self._occupancy = None
        self.wall_contact = None
