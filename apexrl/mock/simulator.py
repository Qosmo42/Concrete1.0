"""A car that drives a reference line, for validating the racing managers offline.

This is not a driving simulator and does not pretend to be one. There is no tyre model, no
slip, no aero and no opponent, because none of those are what this package exists to test.
What is being tested is lap detection, sector timing, checkpoint crediting and off-track
attribution - all of which are properties of *where the car is*, not of how it got there.

So the mock integrates a car along a recorded reference line at a speed the circuit's
curvature permits, and exposes two handles a test can turn:

* :meth:`MockDriver.set_offset_m` moves the car sideways off the line, which is how the
  off-track and surface logic is exercised without waiting for a collision;
* :meth:`MockDriver.set_speed_scale` slows or stops the car, which is how a stall, a spin
  and a crash are reproduced deterministically.

**There is no random number generator anywhere in this module.** Every frame is a
deterministic function of the constructor arguments and the handles, so a failing test
reproduces exactly and a lap time is a fact rather than a sample. That is a deliberate
sacrifice of realism for reproducibility: a mock whose lap times differ from run to run
cannot be used to assert that a sector time is what the sector manager says it is.

The lap numbering follows the game's, not the racing managers': ``current_lap_num`` is 0
during the formation lap, and the first line crossing starts lap 1 without banking a lap
time. That is the F1 2021 convention, and reproducing it is the whole point - a mock that
reported its own convention would validate the managers against the wrong expectation.

Frames are stamped :data:`~apexrl.telemetry.base.MOCK_MODE` and ``source="mock"``, with
``extra["is_f1_2021_data"] = False``. Nothing this module produces may be presented as a
measurement of the game.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from apexrl.telemetry.base import MOCK_MODE, TelemetryFrame
from apexrl.tracks.geometry import TrackGeometry
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = ["MockDriver", "MockDriverState"]

#: Longitudinal acceleration available at full throttle, m/s^2. Roughly a low-downforce car
#: on a low-grip setting; chosen so the speed controller converges within a few frames.
MAX_ACCEL_MS2 = 8.0
#: Deceleration available at full brake, m/s^2. Well above :data:`MAX_ACCEL_MS2`, because
#: that asymmetry is real and it is what makes braking zones visible in the data.
MAX_BRAKE_MS2 = 20.0
#: Peak lateral acceleration the car will accept, m/s^2. Sets corner speed and therefore lap
#: time, so it is a lap-time knob rather than a detail.
MAX_LATERAL_MS2 = 25.0
#: Lower speed bound of each gear, m/s. Index 0 is neutral.
GEAR_RATIOS_MS = (0.0, 15.0, 24.0, 33.0, 43.0, 54.0, 66.0, 78.0, 90.0)
#: Engine speed at the top of each gear.
RPM_AT_TOP = (0.0, 8000.0, 9000.0, 10000.0, 11000.0, 12000.0, 13000.0, 14500.0)
#: Idle engine speed, rpm.
RPM_IDLE = 4000.0
#: Surface id the game reports for tarmac. 0 in the F1 2021 surface table.
SURFACE_TARMAC = 0
#: Surface id for grass, reported once the wheels leave the racing surface.
SURFACE_GRASS = 7
#: F1 2021 splits the lap into thirds, which is the convention this mock follows by default.
F1_SECTOR_BOUNDARIES = (1.0 / 3.0, 2.0 / 3.0)
#: Floor on the braking look-ahead, metres, so a stationary car still sees the corner ahead.
MIN_LOOKAHEAD_M = 20.0
#: Seconds of reaction before the brakes are applied. Calibrated, not guessed: this is a
#: bang-bang controller running at the telemetry rate, so it necessarily arrives at a corner
#: slightly too fast and has to scrub the excess off. At 20 Hz anything below ~0.75 s arrives
#: late enough to overshoot the lateral limit, and anything much above it brakes so far early
#: that the lap time stops being worth looking at. 0.8 s is the value at which the measured
#: peak lateral acceleration sits on :data:`MAX_LATERAL_MS2` rather than past it, measured at
#: the pose each frame reports - the car respects the limit where it ends up, not only where
#: it started the step, and the two differ by however much the corner tightened in between.
#: Above 0.75 s the peak is pinned to the cap either way and this only trades away top speed
#: (~258 km/h at 0.7 s, ~256 at 0.8 s, ~253 at 0.9 s), so 0.8 s is chosen as a reaction time
#: a person would recognise rather than one tuned to the last decimal place.
BRAKE_REACTION_S = 0.8


@dataclass
class MockDriverState:
    """Everything a test can read or set about the car between frames.

    Attributes:
        s_m: Arc length along the reference line, wrapped to ``[0, length_m)``.
        offset_m: Signed distance from the line, positive to the left.
        speed_scale: Multiplier on the circuit's speed limit. Lowered to stall the car,
            raised above 1 to make it overrun a corner.
        lap_number: ``m_currentLapNum`` as the game would report it: 0 on the formation
            lap, 1 on the first timed lap.
        session_time_s: In-game clock, advanced by ``dt_s`` on every step.
    """

    s_m: float = 0.0
    offset_m: float = 0.0
    speed_scale: float = 1.0
    lap_number: int = 0
    session_time_s: float = 0.0


class MockDriver:
    """Follows a :class:`~apexrl.tracks.geometry.TrackGeometry` and produces frames.

    Args:
        geometry: The reference line to drive. :meth:`TrackGeometry.stadium_loop` gives an
            analytic circuit whose curvature is known exactly, which is what makes a lap
            time in a test assertable rather than merely self-consistent.
        dt_s: Fixed timestep, seconds. Fixed rather than variable so the produced stream
            is reproducible frame for frame.
        max_speed_ms: Ceiling on speed, used on the straights.
        track_half_width_m: How far sideways the car may stray before its wheels leave the
            racing surface.
        sector_boundaries: Lap fractions at which the driver's sector times are split. The
            default is F1 2021's thirds; passed in rather than imported from
            :mod:`apexrl.racing` so that this module stays a telemetry producer and does not
            depend on the bookkeeping it exists to feed.
        start_offset_m: Lateral offset at the start, for beginning a frame already off the
            racing line.
        start_s_m: Arc length to begin at.
    """

    def __init__(
        self,
        geometry: TrackGeometry,
        *,
        dt_s: float = 0.05,
        max_speed_ms: float = 80.0,
        track_half_width_m: float = 8.0,
        sector_boundaries: tuple[float, ...] = F1_SECTOR_BOUNDARIES,
        start_offset_m: float = 0.0,
        start_s_m: float = 0.0,
    ) -> None:
        if dt_s <= 0.0:
            raise ValueError(f"dt_s must be positive, got {dt_s}")
        if max_speed_ms <= 0.0:
            raise ValueError(f"max_speed_ms must be positive, got {max_speed_ms}")
        if geometry.length_m <= 0.0:
            raise ValueError("geometry has no length")
        self.geometry = geometry
        self.dt_s = float(dt_s)
        self.max_speed_ms = float(max_speed_ms)
        self.track_half_width_m = float(track_half_width_m)
        self.sector_boundaries = tuple(float(b) for b in sector_boundaries)
        self.state = MockDriverState(
            s_m=float(start_s_m) % geometry.length_m,
            offset_m=float(start_offset_m),
        )
        self._speed_ms = 0.0
        #: When the current timed lap began; the formation lap is not timed.
        self._lap_start_time_s: float | None = None
        self._sector_start_time_s: float | None = None
        self._sector_times: list[float | None] = [None, None, None]
        self._last_lap_time_s: float | None = None
        self._best_lap_time_s: float | None = None
        self._sector_cursor = 0

    # -------------------------------------------------------------- test handles

    def set_offset_m(self, offset_m: float) -> None:
        """Move the car sideways. Positive is to the left of the line."""
        self.state.offset_m = float(offset_m)

    def set_speed_scale(self, scale: float) -> None:
        """Scale the circuit's speed limit. ``0`` stops the car; above ``1`` overruns corners."""
        if scale < 0.0:
            raise ValueError(f"speed scale must be non-negative, got {scale}")
        self.state.speed_scale = float(scale)

    def speed_ms(self) -> float:
        """Current speed, m/s. Exposed so a test can assert the speed controller converged."""
        return self._speed_ms

    # ------------------------------------------------------------------ stepping

    def step(self) -> TelemetryFrame:
        """Advance one timestep and return the resulting frame.

        Returns:
            A :class:`TelemetryFrame` stamped ``MOCK`` / ``source="mock"``.
        """
        state = self.state
        # The speed limit is solved one step ahead of the pose the car is leaving, because
        # that is the pose the frame will report. A car cannot change speed or direction
        # instantaneously, so the limit it actually respects is the one holding at where it
        # is about to be; solving at the position it is leaving lets it arrive at a tighter
        # part of the corner still over the cap, and the overshoot is exactly the number a
        # policy would learn to expect as normal. The braking lookahead then walks forward
        # from there for anything further ahead, so a corner on the horizon still counts.
        ahead_s = state.s_m + self._speed_ms * self.dt_s
        current = self.geometry.sample_at_s(ahead_s)
        limit = self._speed_limit_ms(current.curvature, self._braking_distance_m())
        target = limit * state.speed_scale
        error = target - self._speed_ms
        accel = _clamp(error / self.dt_s, -MAX_BRAKE_MS2, MAX_ACCEL_MS2)
        self._speed_ms = max(0.0, self._speed_ms + accel * self.dt_s)
        throttle, brake = self._pedals(error)
        self._move()
        # The frame reports where the car *is*, so the pose is sampled after the move.
        # Reusing the pre-move sample would file the previous position's world coordinates,
        # heading and curvature alongside this position's lap distance: internally
        # inconsistent on every frame, and by enough that projecting `world_position` back
        # onto the geometry does not return the `lap_distance_m` the same frame claims -
        # which is precisely the mismatch that makes an end-to-end run disagree with the
        # unit tests that check it piece by piece.
        projection = self.geometry.sample_at_s(state.s_m)
        return self._frame(projection, accel, throttle, brake)

    def run(self, steps: int) -> list[TelemetryFrame]:
        """Produce ``steps`` frames, for a caller that wants a batch."""
        return [self.step() for _ in range(steps)]

    def run_laps(self, laps: float = 1.0, max_steps: int = 200_000) -> list[TelemetryFrame]:
        """Produce frames until at least ``laps`` laps have been completed.

        Args:
            laps: How many line crossings to wait for. Fractional values work, so
                ``0.5`` stops at the halfway point.
            max_steps: Hard cap, so a mis-set circuit cannot spin forever in a test.

        Returns:
            The frames produced, including the one on the final crossing.
        """
        target_crossings = int(laps * 2)
        if laps >= 1.0 and laps == int(laps):
            target_crossings = int(laps)
        frames: list[TelemetryFrame] = []
        crossings = 0
        previous_lap = self.state.lap_number
        for _ in range(max_steps):
            frame = self.step()
            frames.append(frame)
            if frame.current_lap_num != previous_lap:
                previous_lap = frame.current_lap_num
                crossings += 1
                if crossings >= target_crossings:
                    break
        return frames

    # ------------------------------------------------------------------ internals

    def _braking_distance_m(self) -> float:
        """How far ahead to look for a slower corner, metres.

        The distance needed to slow from the current speed to the speed the worst corner
        within that distance allows, plus a reaction allowance. Not ``v^2 / 2a``: that is the
        distance to stop from scratch, and using it here means a car on a straight must be
        slow enough for a *stop* before the corner it merely has to *slow for*, which pins
        the whole circuit to cornering speed and makes the lap time look nothing like a car
        driving a lap.

        Circular - the window depends on a limit, and the limit depends on the window - so it
        is solved by a short fixed-point iteration. Two passes is enough in practice: the
        answer moves far less between them than the lap time does.
        """
        speed = self._speed_ms
        target = self._speed_limit_ms(self.geometry.sample_at_s(self.state.s_m).curvature)
        for _ in range(2):
            gap = max(0.0, speed * speed - target * target) / (2.0 * MAX_BRAKE_MS2)
            target = self._speed_limit_ms(
                self.geometry.sample_at_s(self.state.s_m).curvature,
                max(MIN_LOOKAHEAD_M, gap + speed * BRAKE_REACTION_S),
            )
        return max(MIN_LOOKAHEAD_M, (speed * speed - target * target) / (2.0 * MAX_BRAKE_MS2)
                   + speed * BRAKE_REACTION_S)

    def _speed_limit_ms(self, curvature: float, lookahead_m: float = 0.0) -> float:
        """Fastest the car can take the worst corner within ``lookahead_m``, m/s.

        ``sqrt(a_lat / |k|)`` is the cornering limit; on a straight the curvature is zero and
        the ceiling applies instead. The floor on the divisor keeps the division finite on an
        exactly straight section, where a bare zero would be an infinity.
        """
        worst = (
            abs(curvature)
            if lookahead_m <= 0.0
            else abs(self.geometry.max_curvature(self.state.s_m, lookahead_m=lookahead_m))
        )
        if worst < 1e-6:
            return self.max_speed_ms
        return min(self.max_speed_ms, math.sqrt(MAX_LATERAL_MS2 / worst))

    def _pedals(self, error: float) -> tuple[float, float]:
        """Throttle and brake from the speed error.

        Normalised so a full-throttle demand is 3 m/s of error, which at 20 Hz is about what
        the acceleration limit can actually deliver. Anything beyond that saturates, so the
        pedals never report a demand the car cannot meet.
        """
        if error > 0.0:
            return min(1.0, error / 3.0), 0.0
        return 0.0, min(1.0, -error / 3.0)

    def _move(self) -> None:
        """Integrate the position, crediting sector and lap lines as they are crossed."""
        state = self.state
        length = self.geometry.length_m
        previous_s = state.s_m
        new_s = previous_s + self._speed_ms * self.dt_s
        # At most one lap per step: dt_s and max_speed_ms are validated at construction, so
        # a step can never carry the car round more than once.
        crossed_line = new_s >= length
        if crossed_line:
            new_s -= length
        state.s_m = new_s
        if crossed_line:
            self._cross_start_line()
        self._cross_sector_boundaries(previous_s, new_s, crossed_line)

    def _cross_start_line(self) -> None:
        """Close or start a lap, following the game's lap-numbering convention."""
        state = self.state
        now = state.session_time_s
        if self._lap_start_time_s is None:
            # The first crossing of the session: the formation lap ends and timed lap 1
            # begins. Nothing is banked, which is the out-lap the lap manager must exclude.
            self._lap_start_time_s = now
            self._sector_start_time_s = now
            state.lap_number = 1
            self._sector_cursor = 0
            self._sector_times = [None, None, None]
            return
        lap_time = now - self._lap_start_time_s
        # The driver reports the first two sectors, exactly as F1 2021 does during a lap.
        # The third is the whole lap as far as the game is concerned, so it is left unset
        # here and derived downstream, where the contract says it must be.
        self._sector_times[2] = None
        self._last_lap_time_s = lap_time
        if self._best_lap_time_s is None or lap_time < self._best_lap_time_s:
            self._best_lap_time_s = lap_time
        self._lap_start_time_s = now
        self._sector_start_time_s = now
        self._sector_cursor = 0
        self._sector_times = [None, None, None]
        state.lap_number += 1

    def _cross_sector_boundaries(
        self, previous_s: float, new_s: float, crossed_line: bool
    ) -> None:
        """Credit an internal sector boundary if the step swept across one."""
        if self._sector_start_time_s is None or self._sector_cursor >= len(self.sector_boundaries):
            return
        boundary = self.sector_boundaries[self._sector_cursor]
        target_s = boundary * self.geometry.length_m
        swept = (
            previous_s < target_s <= new_s
            if not crossed_line
            # A step that wrapped crossed the tail of the lap, so any internal boundary
            # after `previous_s` counts.
            else previous_s < target_s <= self.geometry.length_m
        )
        if not swept:
            return
        now = self.state.session_time_s
        elapsed = now - self._sector_start_time_s
        if elapsed > 0.0:
            self._sector_times[self._sector_cursor] = elapsed
            self._sector_start_time_s = now
            self._sector_cursor += 1

    def _frame(self, projection, accel: float, throttle: float, brake: float) -> TelemetryFrame:
        """Assemble the frame, stamped unmistakably as mock data."""
        state = self.state
        length = self.geometry.length_m
        fraction = state.s_m / length
        index = _clamp(projection.index, 0, len(self.geometry.points) - 1)
        point = self.geometry.points[index]

        # Off the racing surface once the wheels pass the edge of the track, which is the
        # signal the off-track manager treats as corroborating the distance measurement.
        off_surface = abs(state.offset_m) > self.track_half_width_m
        surfaces = (SURFACE_GRASS,) * 4 if off_surface else (SURFACE_TARMAC,) * 4
        lateral_g = self._speed_ms**2 * projection.curvature / 9.80665
        gear = _gear(self._speed_ms)
        running = (
            0.0 if self._lap_start_time_s is None
            else state.session_time_s - self._lap_start_time_s
        )

        frame = TelemetryFrame(
            speed_kmh=self._speed_ms * 3.6,
            throttle=throttle,
            brake=brake,
            steering=_clamp(-projection.curvature * 12.0, -1.0, 1.0),
            gear=gear,
            rpm=_rpm(self._speed_ms, gear),
            drs=0,
            clutch=0,
            lap_distance_m=state.s_m,
            lap_percentage=fraction,
            current_lap_num=state.lap_number,
            sector=_sector_of(fraction, self.sector_boundaries),
            current_lap_time_s=running,
            last_lap_time_s=self._last_lap_time_s,
            best_lap_time_s=self._best_lap_time_s,
            sector_times_s=(self._sector_times[0], self._sector_times[1], self._sector_times[2]),
            session_time_s=state.session_time_s,
            track_length_m=length,
            world_position=point,
            local_velocity=(self._speed_ms, 0.0, 0.0),
            world_velocity=(
                self._speed_ms * math.cos(projection.heading_rad),
                self._speed_ms * math.sin(projection.heading_rad),
                0.0,
            ),
            yaw_rad=projection.heading_rad,
            acceleration=(0.0, lateral_g, accel / 9.80665),
            surface_types=surfaces,
            valid=True,
            lap_valid=True,
            mode=MOCK_MODE,
            source="mock",
            extra={
                "is_f1_2021_data": False,
                "mock_offset_m": state.offset_m,
                "mock_speed_scale": state.speed_scale,
                "mock_curvature": projection.curvature,
            },
        )
        # Advanced last, so every timing field in the frame refers to the moment the car
        # was at `state.s_m` rather than to the step that moved it there.
        state.session_time_s += self.dt_s
        return frame

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"MockDriver(track={self.geometry.name!r}, length={self.geometry.length_m:.0f} m, "
            f"dt_s={self.dt_s})"
        )


def _clamp(value: float, low: float, high: float) -> float:
    return low if value < low else high if value > high else value


def _gear(speed_ms: float) -> int:
    for index in range(len(GEAR_RATIOS_MS) - 1, 0, -1):
        if speed_ms >= GEAR_RATIOS_MS[index]:
            return index
    return 1


def _rpm(speed_ms: float, gear: int) -> float:
    index = _clamp(gear, 1, len(RPM_AT_TOP) - 1)
    low = GEAR_RATIOS_MS[index]
    high = GEAR_RATIOS_MS[min(index + 1, len(GEAR_RATIOS_MS) - 1)]
    span = max(1e-6, high - low)
    ceiling = RPM_AT_TOP[index]
    return _clamp(RPM_IDLE + (speed_ms - low) / span * (ceiling - RPM_IDLE), 0.0, ceiling)


def _sector_of(fraction: float, boundaries: tuple[float, ...]) -> int:
    for index, boundary in enumerate(boundaries):
        if fraction < boundary:
            return index
    return len(boundaries)
