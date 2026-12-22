"""A closed-loop car: the thing that makes ``step()`` mean anything.

An RL environment has to answer one question that a telemetry reader cannot: *what happens
next, given what the policy just asked for?* Everything else in this project is built for
the opposite direction - frames arriving from a socket that somebody else is driving. So
this module supplies the missing half, and it does so as an ordinary
:class:`~apexrl.control.devices.DeviceWriter` and :class:`~apexrl.telemetry.base.TelemetrySource`
pair. Nothing in :mod:`apexrl.environment.f1_env` knows or cares whether the frames it
reads came from here or from F1 2021, because that is the point: the environment is the
composition, and the plant is one interchangeable part of it.

**What this is, and what it is not.** It is a *kinematic bicycle model with a lateral-grip
limit*. It tracks the car's own frame, integrates position along a reference line, and
produces a telemetry frame with the same field semantics the real adapter produces, so the
observation builder, the racing managers and the reward cannot tell the difference. It is
**not** a vehicle dynamics simulation: there is no tyre temperature model, no aero, no
differential, no opponent, no engine map, and the grip is a single number. Every frame it
produces is stamped :data:`~apexrl.telemetry.base.MOCK_MODE` with ``is_f1_2021_data``
false, and it must never be presented as a measurement of the game.

That is a deliberate limit rather than an oversight. The purpose of this plant is to make
the *software* loop - observe, act, reward, terminate - testable and reproducible without a
running game, and for that purpose a model that is stable, deterministic and monotonic in
the steering command is worth more than one that is realistic and occasionally explodes at
20 Hz. The failure modes a reward must survive - understeer, a spin, going off, reversing -
are all *present* here, because they are all consequences of a lateral-grip limit, which is
the single most important behaviour to get right. Everything else is a refinement that
would only make the numbers prettier.

**Determinism.** There is no RNG anywhere in this module. The same initial state and the
same action sequence produce the same frames, which is what lets a test assert a lap time
as a fact and lets a failing training run be reproduced exactly.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

from apexrl.control.actions import ControlAction
from apexrl.telemetry.base import MOCK_MODE, TelemetryFrame, TelemetrySource
from apexrl.tracks.geometry import TrackGeometry
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = ["PlantConfig", "KinematicPlant", "PlantState"]

#: Surface ids as the F1 2021 table numbers them. Reused from the mock driver so a frame
#: from either producer means the same thing to the surface penalty.
SURFACE_TARMAC = 0
SURFACE_GRASS = 7

_STANDARD_G = 9.80665
#: The four tyres' surface ids, in the order the F1 2021 packet uses.
_TYRE_COUNT = 4


@dataclass(frozen=True)
class PlantConfig:
    """Physical parameters of the kinematic car.

    The defaults are chosen to be *stable and lap-able* rather than to match any real car.
    They are the numbers that make a stadium loop produce a sensible lap time, and they are
    exposed so a test can make the car slower, grippier or more nervous without editing
    code.

    Attributes:
        wheelbase_m: Distance between the axles. Sets how much yaw a steering angle produces.
        max_steer_rad: Steering angle at full lock.
        max_accel_ms2: Longitudinal acceleration at full throttle on a stationary car.
        max_brake_ms2: Deceleration at full brake. Deliberately larger than the acceleration,
            because that asymmetry is real and it is what makes braking zones exist.
        drag_coefficient: ``F = drag * v^2``. Sets the top speed.
        rolling_resistance: Constant deceleration, m/s^2.
        max_lateral_g: Peak lateral acceleration the tyres can hold. The single number that
            decides corner speed, and the reason this model can understeer and spin.
        grass_grip_factor: Grip multiplier on grass.
        max_speed_ms: Hard speed ceiling, deliberately above the speed the drag curve
            settles at, so that it is a safety net against a bad config rather than the thing
            silently setting the car's top speed.
        engine_brake_ms2: Deceleration with no throttle and no brake.
        sideslip_restore_per_s: How quickly sideslip bleeds off once the car is back inside
            its grip limit. This restoring term is what makes the car self-correcting rather
            than permanently sideways.
        max_sideslip_rad: Hard cap on the slip angle. A slip angle is an angle, and letting
            it run away would have the car travelling backwards along its own heading at
            full speed, which is not a car in a spin but a broken model.
        sideslip_min_speed_ms: Below this speed the sideslip model is switched off, since a
            slip angle has no meaning while the car is barely moving.
        gear_ratio_kmh: Upper speed of each gear, km/h. Index 0 is unused, matching the
            telemetry convention where 0 is neutral.
    """

    wheelbase_m: float = 3.6
    max_steer_rad: float = 0.5
    max_accel_ms2: float = 12.0
    max_brake_ms2: float = 22.0
    drag_coefficient: float = 0.0012
    rolling_resistance: float = 0.4
    max_lateral_g: float = 5.0
    grass_grip_factor: float = 0.45
    max_speed_ms: float = 120.0
    engine_brake_ms2: float = 1.2
    sideslip_restore_per_s: float = 3.0
    max_sideslip_rad: float = 1.4
    sideslip_min_speed_ms: float = 2.0
    gear_ratio_kmh: tuple[float, ...] = (0.0, 55.0, 90.0, 125.0, 160.0, 200.0, 245.0, 300.0)

    def validated(self) -> "PlantConfig":
        """Refuse values that would make the integration unstable or meaningless."""
        for name in (
            "wheelbase_m", "max_steer_rad", "max_accel_ms2", "max_brake_ms2",
            "max_lateral_g", "max_speed_ms",
        ):
            value = getattr(self, name)
            if not math.isfinite(value) or value <= 0.0:
                raise ValueError(f"{name} must be finite and > 0, got {value!r}")
        for name in ("drag_coefficient", "rolling_resistance", "grass_grip_factor",
                     "engine_brake_ms2"):
            value = getattr(self, name)
            if not math.isfinite(value) or value < 0.0:
                raise ValueError(f"{name} must be finite and >= 0, got {value!r}")
        if self.grass_grip_factor > 1.0:
            # Grass cannot be grippier than tarmac. Allowing it would mean a car could
            # corner harder off the track than on it, and a policy would find that out.
            raise ValueError(f"grass_grip_factor must be <= 1, got {self.grass_grip_factor}")
        if len(self.gear_ratio_kmh) < 2:
            raise ValueError("gear_ratio_kmh must have at least a neutral and one gear")
        if any(not math.isfinite(v) or v < 0.0 for v in self.gear_ratio_kmh):
            raise ValueError(f"gear_ratio_kmh must be finite and non-negative, got {self.gear_ratio_kmh}")
        if any(
            self.gear_ratio_kmh[i] >= self.gear_ratio_kmh[i + 1]
            for i in range(len(self.gear_ratio_kmh) - 1)
        ):
            raise ValueError(
                f"gear_ratio_kmh must be strictly ascending, got {self.gear_ratio_kmh}"
            )
        return self


@dataclass
class PlantState:
    """The car's complete physical state, in the car's own frame plus world pose.

    Attributes:
        x: World x, m.
        y: World y, m.
        yaw: Heading relative to the world x-axis, radians.
        speed_ms: Longitudinal speed in the car frame, m/s. Never negative: the car is in an
            automatic gearbox, so reverse is not reachable from the pedals.
        lateral_ms: Lateral speed in the car frame, m/s. Non-zero means the car is sliding.
        slip_angle_rad: Angle between where the car points and where it is going. Zero when
            the car is tracking, growing when it is past the limit, and the quantity a spin
            is detected from.
        yaw_rate_rad_s: Rotation rate about the vertical axis.
        s_m: Arc length along the reference line, wrapped to ``[0, length)``.
        offset_m: Signed distance from the reference line, positive left.
        lap_number: Following the game's convention: 0 on the formation lap.
        session_time_s: Simulated clock.
        steering_angle_rad: Actual road-wheel angle after the steering rate limit.
        engine_rpm: Engine speed.
        gear: Current gear, 0 for neutral.
        off_track: Whether the wheels are off the racing surface.
        contacts: Consecutive steps spent stationary under throttle, for a stalled car.
    """

    x: float = 0.0
    y: float = 0.0
    yaw: float = 0.0
    speed_ms: float = 0.0
    lateral_ms: float = 0.0
    slip_angle_rad: float = 0.0
    yaw_rate_rad_s: float = 0.0
    s_m: float = 0.0
    offset_m: float = 0.0
    lap_number: int = 0
    session_time_s: float = 0.0
    steering_angle_rad: float = 0.0
    engine_rpm: float = 4000.0
    gear: int = 0
    off_track: bool = False
    contacts: int = 0

    def copy(self) -> "PlantState":
        return PlantState(**vars(self))


class KinematicPlant(TelemetrySource):
    """A car that responds to control commands and reports telemetry frames.

    Implements both halves of the control loop's boundary: :meth:`write` is the
    :class:`~apexrl.control.devices.DeviceWriter` half, and :meth:`read` is the
    :class:`~apexrl.telemetry.base.TelemetrySource` half. Reading advances the simulation
    by exactly one step, so a caller that writes an action and then reads gets the
    consequence of that action - which is what makes the loop closed.

    Args:
        geometry: The reference line to drive against, used for lap distance, lateral
            offset and heading error. The car is *not* constrained to it.
        config: Physical parameters. Validated on construction.
        dt_s: Fixed timestep. Fixed, not variable, so the stream is reproducible frame for
            frame.
        track_half_width_m: How far sideways the car may stray before the wheels leave the
            racing surface.
        start_s_m: Arc length to start at.
        start_offset_m: Lateral offset at the start, for beginning a frame already off line.
        start_speed_ms: Initial speed, 0 for a standing start.
        max_steer_rate_rad_s: How fast the road wheels turn. The car does not teleport to
            the commanded angle; a real steering rack has a limit, and omitting it would let
            a policy achieve any yaw rate instantly.

    Usage::

        plant = KinematicPlant(geometry, dt_s=0.05)
        plant.write(ControlAction(throttle=1.0))
        frame = plant.read()
    """

    def __init__(
        self,
        geometry: TrackGeometry,
        *,
        config: PlantConfig | None = None,
        dt_s: float = 0.05,
        track_half_width_m: float = 8.0,
        start_s_m: float = 0.0,
        start_offset_m: float = 0.0,
        start_speed_ms: float = 0.0,
        max_steer_rate_rad_s: float = 3.0,
    ) -> None:
        if not math.isfinite(dt_s) or dt_s <= 0.0:
            raise ValueError(f"dt_s must be finite and > 0, got {dt_s!r}")
        if not math.isfinite(track_half_width_m) or track_half_width_m <= 0.0:
            raise ValueError(f"track_half_width_m must be finite and > 0, got {track_half_width_m!r}")
        if not math.isfinite(max_steer_rate_rad_s) or max_steer_rate_rad_s <= 0.0:
            raise ValueError(
                f"max_steer_rate_rad_s must be finite and > 0, got {max_steer_rate_rad_s!r}"
            )
        self.geometry = geometry
        self.config = (config or PlantConfig()).validated()
        self.dt_s = float(dt_s)
        self.track_half_width_m = float(track_half_width_m)
        self.max_steer_rate_rad_s = float(max_steer_rate_rad_s)
        # The grid the car was built on, so that a bare ``reset()`` can return here. Storing
        # it is what lets the reset docstring be true: without this, a plant constructed with
        # a rolling start would quietly restart every episode from a standstill, and the
        # difference between those two is the entire first observation of every episode.
        self._grid = {
            "start_s_m": float(start_s_m),
            "start_offset_m": float(start_offset_m),
            "start_speed_ms": float(start_speed_ms),
        }

        length = float(geometry.length_m)
        self.state = PlantState(
            s_m=float(start_s_m) % length if length > 0.0 else 0.0,
            offset_m=float(start_offset_m),
            speed_ms=float(start_speed_ms),
        )
        self._placed = False
        self._closed = False
        #: The command most recently written, held until the next read consumes it.
        self._command = ControlAction()
        #: Set by a caller to make the next read report an invalid frame, so the
        #: environment's handling of bad telemetry is testable without corrupting a packet.
        self.inject_invalid = False
        self.frames = 0
        self._reset_derived_state()
        self._place_on_reference_line()

    def _reset_derived_state(self) -> None:
        """Everything the frame builder reads that is not part of the car's pose.

        Kept in one method because these are exactly the fields that must not survive a
        :meth:`reset`: a leftover ``_last_lap_time_s`` or ``_previous_s_m`` is a lap
        crossing credited to the wrong lap, which is a bookkeeping bug that is invisible in
        a single episode and very visible across a thousand.
        """
        self._previous_s_m: float | None = None
        self._last_throttle = 0.0
        self._last_brake = 0.0
        self._last_longitudinal_accel = 0.0
        self._last_lateral_accel = 0.0
        self._lap_start_time_s: float | None = None
        self._current_lap_time_s: float | None = None
        self._last_lap_time_s: float | None = None
        self._best_lap_time_s: float | None = None

    # ------------------------------------------------------- device (write) side

    def write(self, action: ControlAction) -> None:
        """Accept a control command. Does not advance the car; :meth:`read` does.

        Raises:
            DeviceUnavailable-compatible ``RuntimeError``: never. Unlike a real driver this
            cannot fail, so ``ok`` is always true - which means the environment's
            device-error branch is exercised with :class:`~apexrl.control.devices.SimulatedDevice`
            instead, which *can* be made to fail.
        """
        if self._closed:
            raise RuntimeError("plant is closed")
        if not isinstance(action, ControlAction):
            raise TypeError(f"expected a ControlAction, got {type(action).__name__}")
        self._command = action

    @property
    def ok(self) -> bool:
        """Always true: this device has no driver to fail."""
        return True

    @property
    def last_command(self) -> ControlAction:
        return self._command

    # ------------------------------------------------------ source (read) side

    def read(self, timeout_s: float | None = None) -> TelemetryFrame:
        """Advance one timestep and return the resulting frame.

        Args:
            timeout_s: Ignored. The plant is not a socket: a read always has a frame ready,
                because generating it is what the read *is*.

        Returns:
            A :class:`~apexrl.telemetry.base.TelemetryFrame` stamped ``MOCK`` with
            ``source="plant"``.
        """
        if self._closed:
            raise RuntimeError("plant is closed")
        self._integrate(self._command)
        frame = self._frame()
        self.frames += 1
        self._command = ControlAction()
        return frame

    def close(self) -> None:
        self._closed = True

    def _place_on_reference_line(self) -> None:
        """Snap the pose onto the reference line at the state's current ``s_m``.

        This is what turns ``s_m`` and ``offset_m`` from bookkeeping into an actual starting
        position. Without it the car would sit at the world origin pointing along world x,
        which on most track geometries is somewhere in the run-off with the wrong heading -
        an episode that starts outside the track can never produce a valid lap, and the
        failure looks like a bug in the policy rather than in the reset.
        """
        if self._placed:
            return
        state = self.state
        length = float(self.geometry.length_m)
        if length <= 0.0:
            state.x = 0.0
            state.y = 0.0
            state.yaw = 0.0
            self._placed = True
            return
        state.s_m = float(state.s_m) % length
        try:
            x, y, _z = self.geometry.position_at_s(state.s_m)
            heading = self.geometry.sample_at_s(state.s_m).heading_rad
        except Exception:  # noqa: BLE001
            _log.debug("plant could not sample the grid position", exc_info=True)
            return
        # Step sideways by the requested offset along the left normal, so that a car
        # starting on the racing surface is genuinely on it rather than merely claiming to
        # be. The two agree only after re-projection below, which is why that is not
        # optional.
        offset = float(state.offset_m)
        state.x = x - offset * math.sin(heading)
        state.y = y + offset * math.cos(heading)
        state.yaw = heading
        # Re-project to confirm: the offset asked for and the offset the geometry measures
        # are the same thing only once the geometry has agreed to it.
        try:
            check = self.geometry.project(state.x, state.y, 0.0, car_yaw=state.yaw)
        except Exception:  # noqa: BLE001
            _log.debug("plant could not confirm the grid position", exc_info=True)
            return
        state.s_m = check.s_m
        state.offset_m = check.lateral_offset_m
        self._placed = True

    def reset(
        self,
        *,
        start_s_m: float | None = None,
        start_offset_m: float | None = None,
        start_speed_ms: float | None = None,
    ) -> None:
        """Put the car back on the grid, for a new episode.

        Every argument defaults to the value the plant was constructed with, so a bare
        ``reset()`` always returns the identical starting pose. An episode that began
        somewhere else would make the first observation a different distribution from every
        later one, and the policy's first decision is the one with the fewest samples behind
        it.
        """
        length = float(self.geometry.length_m)
        s_m = self._grid["start_s_m"] if start_s_m is None else float(start_s_m)
        offset_m = self._grid["start_offset_m"] if start_offset_m is None else float(start_offset_m)
        speed_ms = self._grid["start_speed_ms"] if start_speed_ms is None else float(start_speed_ms)
        self.state = PlantState(
            s_m=(s_m % length) if length > 0.0 else 0.0,
            offset_m=offset_m,
            speed_ms=speed_ms,
        )
        self._placed = False
        self._command = ControlAction()
        self.inject_invalid = False
        self.frames = 0
        self._reset_derived_state()
        self._place_on_reference_line()

    @property
    def connected(self) -> bool:
        return not self._closed

    def describe(self) -> str:
        return (
            f"KinematicPlant(track={self.geometry.name!r}, dt_s={self.dt_s}, "
            f"length_m={self.geometry.length_m:.0f})"
        )

    # ------------------------------------------------------------------ physics

    def _integrate(self, action: ControlAction) -> None:
        """One step of the kinematic model with a lateral-grip limit.

        The order is: limit what the steering rack can do, work out the yaw rate the car
        *wants* for that angle, clip it to what the tyres can actually support, and let the
        shortfall become sideslip. That shortfall is the whole model. Without it the car
        turns on a rail and never understeers, so a policy would never learn that entering
        a corner too fast is unrecoverable - the single most important lesson a racing
        policy has to acquire, and the one a no-slip model teaches it not to.
        """
        state = self.state
        config = self.config
        dt = self.dt_s

        # --- steering: the rack has a rate limit ---------------------------------
        requested = _clamp(action.steering, -1.0, 1.0) * config.max_steer_rad
        if not math.isfinite(requested):
            requested = 0.0
        max_change = self.max_steer_rate_rad_s * dt
        state.steering_angle_rad += _clamp(
            requested - state.steering_angle_rad, -max_change, max_change
        )

        # --- surface and grip ----------------------------------------------------
        # Grip is read from the wheels' position, which is offset from the car's centre by
        # the steering angle, so a car pointing into the grass at an angle loses grip on
        # the inside before the outside. A car that only loses grip when fully off line
        # would let a policy run a wheel over the kerb at 300 km/h with no consequence.
        grip = self._grip_at_wheels()
        lateral_limit = config.max_lateral_g * _STANDARD_G * grip

        speed = state.speed_ms
        abs_speed = abs(speed)

        # --- cornering: what the corner demands, then what grip allows ------------
        # A rigid bicycle at speed v and steering angle delta follows a path of curvature
        # tan(delta)/L, so the centripetal acceleration the corner *wants* is v * wanted_yaw.
        # Expressing the grip limit as a force in m/s^2 rather than as a cap on the yaw rate
        # is the whole trick: a bare yaw-rate cap would let the car pull the same rotation
        # at 300 km/h as at 50, and a car that can never understeer is a car a policy can
        # never learn to drive.
        if abs_speed < config.sideslip_min_speed_ms:
            # Below this the model is singular - `v * tan(delta) / L` collapses towards zero,
            # so a stationary car could not steer at all and a policy could never recover a
            # spin. The steering angle is used directly instead, capped so that the car
            # cannot pivot on the spot like a shopping trolley.
            yaw_rate = state.steering_angle_rad * 0.5
            lateral_accel = 0.0
            unmet_accel = 0.0
        else:
            yaw_rate = speed * math.tan(state.steering_angle_rad) / config.wheelbase_m
            demanded_accel = speed * yaw_rate
            lateral_accel = _clamp(demanded_accel, -lateral_limit, lateral_limit)
            unmet_accel = demanded_accel - lateral_accel
        state.yaw_rate_rad_s = yaw_rate
        state.yaw += yaw_rate * dt
        self._last_lateral_accel = lateral_accel

        # --- longitudinal ---------------------------------------------------------
        throttle = _clamp(_finite(action.throttle), 0.0, 1.0)
        brake = _clamp(_finite(action.brake), 0.0, 1.0)
        self._last_throttle = throttle
        self._last_brake = brake
        drive = throttle * config.max_accel_ms2
        # Braking grip is a fraction of the lateral grip available, and is what makes
        # trail braking meaningful: braking hard uses up grip the corner was going to need.
        retarding = brake * config.max_brake_ms2 * math.sqrt(max(grip, 0.05))
        drag = config.drag_coefficient * speed * abs(speed)
        rolling = config.rolling_resistance * (1.0 if abs_speed > 0.05 else 0.0)
        engine_brake = config.engine_brake_ms2 * (1.0 - throttle) if abs_speed > 0.05 else 0.0
        accel = drive - retarding - drag - math.copysign(rolling + engine_brake, speed) if speed != 0.0 else drive - retarding

        new_speed = speed + accel * dt
        # The car is in an automatic gearbox, so reverse is not reachable: the pedals are
        # not a gear selector, and a policy must not be able to fall backwards by standing
        # on the brake at a standstill. Clamping at zero rather than allowing a negative
        # speed also means braking from rest holds the car still, which is the one case an
        # integration test is most likely to assert and the one a signed clamp gets wrong.
        new_speed = _clamp(new_speed, 0.0, config.max_speed_ms)
        state.speed_ms = new_speed
        self._last_longitudinal_accel = accel

        # --- sideslip: the share of the demand the tyres refused ------------------
        # The body rotates at `yaw_rate`, but the velocity vector only rotates at
        # `lateral_accel / v`. The difference is sideslip, and it is the honest measure of
        # how far past the limit the car is: zero while the corner is within grip, growing
        # when it is not, and pulled back towards zero by the tyres once it is again. That
        # restoring term is what makes a slide survivable - without it one over-limit
        # corner would leave the car permanently sideways and every spin would be terminal,
        # which is a model that can only ever be punished, never learned from.
        if abs_speed < config.sideslip_min_speed_ms:
            slip_angle = 0.0
        else:
            slip_rate = unmet_accel / abs_speed - (
                config.sideslip_restore_per_s * grip * state.slip_angle_rad
            )
            slip_angle = state.slip_angle_rad + slip_rate * dt
            slip_angle = _clamp(
                slip_angle, -config.max_sideslip_rad, config.max_sideslip_rad
            )
        state.slip_angle_rad = slip_angle
        state.lateral_ms = state.speed_ms * math.sin(slip_angle)

        # --- integrate the pose --------------------------------------------------
        world_vx = state.speed_ms * math.cos(state.yaw) - state.lateral_ms * math.sin(state.yaw)
        world_vy = state.speed_ms * math.sin(state.yaw) + state.lateral_ms * math.cos(state.yaw)
        state.x += world_vx * dt
        state.y += world_vy * dt

        # --- update the racing position from the reference line ------------------
        self._update_track_position()
        self._update_gear()
        self._update_contacts(action)

        # Lap and sector timing, credited from the unwrapped arc-length delta so a step
        # that crosses the line reports the crossing exactly once.
        self._credit_laps()
        if self._lap_start_time_s is not None:
            self._current_lap_time_s = state.session_time_s - self._lap_start_time_s
        state.session_time_s += dt

    def _grip_at_wheels(self) -> float:
        """Grip available to the tyres, as a fraction of tarmac grip.

        Averaged over all four wheels rather than taken from the worst, because a car with
        one wheel on the grass should not have its whole grip budget halved - the loss is
        real but partial, and modelling it as a cliff makes the off-track penalty land in
        a way no policy can anticipate.
        """
        config = self.config
        state = self.state
        half_track = 0.8
        half_wheelbase = config.wheelbase_m * 0.5
        grip_total = 0.0
        for dx, dy in (
            (half_wheelbase, half_track), (half_wheelbase, -half_track),
            (-half_wheelbase, half_track), (-half_wheelbase, -half_track),
        ):
            wx = state.x + dx * math.cos(state.yaw) - dy * math.sin(state.yaw)
            wy = state.y + dx * math.sin(state.yaw) + dy * math.cos(state.yaw)
            if self._lateral_offset_at(wx, wy) > self.track_half_width_m:
                grip_total += config.grass_grip_factor
            else:
                grip_total += 1.0
        return grip_total / _TYRE_COUNT

    def _lateral_offset_at(self, x: float, y: float) -> float:
        """Signed distance from the reference line, or a large value if unmeasurable."""
        try:
            projection = self.geometry.project(x, y, 0.0)
        except Exception:  # noqa: BLE001 - a bad projection must not end the episode
            _log.debug("plant projection failed for (%s, %s)", x, y, exc_info=True)
            return 1e6
        return float(projection.lateral_offset_m)

    def _update_track_position(self) -> None:
        """Re-measure the car against the reference line.

        The measurement is what the observation, the reward and the racing managers all
        read, so it is taken once per step here and the result is what the frame reports.
        Sampling it separately in each of those would allow them to disagree, which is the
        same seam the racing package is careful about.
        """
        state = self.state
        length = float(self.geometry.length_m)
        try:
            projection = self.geometry.project(state.x, state.y, 0.0, car_yaw=state.yaw)
        except Exception:  # noqa: BLE001
            _log.debug("plant projection failed", exc_info=True)
            return
        state.offset_m = float(projection.lateral_offset_m)
        if length > 0.0:
            state.s_m = float(projection.s_m) % length
        state.off_track = abs(state.offset_m) > self.track_half_width_m
        if not self._placed:
            # The first placement defines the grid. Doing it here rather than in `__init__`
            # means the car is always placed from a real projection, so a circuit whose
            # geometry does not start at the origin cannot put the car in the barriers.
            self._placed = True

    def _update_gear(self) -> None:
        """Pick a gear from speed, and derive an engine speed from it."""
        state = self.state
        ratios = self.config.gear_ratio_kmh
        speed_kmh = abs(state.speed_ms) * 3.6
        gear = 1
        for index in range(len(ratios) - 1, 0, -1):
            if speed_kmh >= ratios[index]:
                gear = index
                break
        state.gear = gear
        low = ratios[gear]
        high = ratios[min(gear + 1, len(ratios) - 1)]
        span = max(1e-6, high - low)
        ceiling = 8000.0 + 1000.0 * gear
        idle = 3500.0
        # Reverse and neutral both report an idle-ish engine speed, because a car moving
        # backwards is not "in gear 0 at the top of the rev range" and a policy that is
        # told otherwise learns to read rpm as speed.
        if state.speed_ms < -0.5:
            state.engine_rpm = idle
        else:
            fraction = _clamp((speed_kmh - low) / span, 0.0, 1.0)
            state.engine_rpm = _clamp(idle + fraction * (ceiling - idle), idle, ceiling)

    def _update_contacts(self, action: ControlAction) -> None:
        """Track how long the car has been stationary under throttle, for a stall."""
        state = self.state
        if abs(state.speed_ms) < 1.0 and _finite(action.throttle) > 0.5:
            state.contacts += 1
        else:
            state.contacts = 0

    def _credit_laps(self) -> None:
        """Increment the lap number, and time the lap, when the car crosses the line.

        The car's arc length is wrapped by the projection, so the crossing is detected as a
        decrease in ``s_m``. Following the game's convention, the first crossing ends the
        formation lap and starts lap 1 without banking a time - which is exactly what the
        lap manager is written to expect from F1 2021, and reproducing it is what lets the
        same racing code validate both this plant and the real adapter.
        """
        state = self.state
        current = state.s_m
        previous = self._previous_s_m
        self._previous_s_m = current
        length = float(self.geometry.length_m)
        if previous is None or length <= 0.0:
            return
        if current >= previous:
            return
        now = state.session_time_s
        if self._lap_start_time_s is None:
            self._lap_start_time_s = now
            self._current_lap_time_s = 0.0
            state.lap_number = 1
            return
        lap_time = now - self._lap_start_time_s
        self._last_lap_time_s = lap_time
        if self._best_lap_time_s is None or lap_time < self._best_lap_time_s:
            self._best_lap_time_s = lap_time
        self._lap_start_time_s = now
        self._current_lap_time_s = 0.0
        state.lap_number += 1

    # ------------------------------------------------------------------- frames

    def _frame(self) -> TelemetryFrame:
        """Assemble the telemetry frame for the current state.

        The field semantics match :class:`~apexrl.telemetry.f1_2021.adapter.F1_2021Adapter`
        exactly, because the observation builder and reward read these fields and must not
        need to know which producer made them. The acceleration tuple is in g, in car axes,
        and the velocity tuples are the car's own frame - the three conventions a consumer
        is most likely to get wrong.
        """
        state = self.state
        length = float(self.geometry.length_m)
        try:
            projection = self.geometry.sample_at_s(state.s_m)
        except Exception:  # noqa: BLE001
            _log.debug("plant sample failed", exc_info=True)
            return self._degraded_frame()

        fraction = (state.s_m / length) if length > 0.0 else 0.0
        surfaces = (
            (SURFACE_GRASS,) * _TYRE_COUNT if state.off_track else (SURFACE_TARMAC,) * _TYRE_COUNT
        )
        speed = state.speed_ms
        lateral = state.lateral_ms
        # The felt lateral acceleration, already limited by grip when it was computed, so
        # this channel is the load actually going through the tyres rather than the corner
        # the policy asked for. The difference between the two is the sideslip, which is
        # reported separately below - conflating them would let a drifting car look like a
        # hard cornering one.
        lateral_accel = self._last_lateral_accel
        longitudinal_accel = self._last_longitudinal_accel

        frame = TelemetryFrame(
            speed_kmh=abs(speed) * 3.6,
            throttle=_clamp(_finite(self._last_throttle), 0.0, 1.0),
            brake=_clamp(_finite(self._last_brake), 0.0, 1.0),
            steering=_clamp(
                state.steering_angle_rad / max(self.config.max_steer_rad, 1e-6), -1.0, 1.0
            ),
            gear=state.gear,
            rpm=state.engine_rpm,
            drs=0,
            clutch=0,
            lap_distance_m=state.s_m,
            lap_percentage=fraction * 100.0,
            current_lap_num=state.lap_number,
            sector=_sector_of(fraction),
            current_lap_time_s=self._current_lap_time_s,
            last_lap_time_s=self._last_lap_time_s,
            best_lap_time_s=self._best_lap_time_s,
            sector_times_s=(None, None, None),
            session_time_s=state.session_time_s,
            track_length_m=length,
            world_position=(state.x, state.y, 0.0),
            local_velocity=(speed, lateral, 0.0),
            world_velocity=(
                speed * math.cos(state.yaw) - lateral * math.sin(state.yaw),
                speed * math.sin(state.yaw) + lateral * math.cos(state.yaw),
                0.0,
            ),
            yaw_rad=state.yaw,
            acceleration=(
                longitudinal_accel / _STANDARD_G,
                lateral_accel / _STANDARD_G,
                state.yaw_rate_rad_s,
            ),
            surface_types=surfaces,
            engine_damage=0.0,
            engine_temperature_c=90.0 + abs(speed) * 0.4,
            tyre_surface_temperature_c=(70.0, 70.0, 70.0, 70.0),
            tyre_internal_temperature_c=(65.0, 65.0, 65.0, 65.0),
            tyre_wear=(0.0, 0.0, 0.0, 0.0),
            tyre_pressure=(0.0, 0.0, 0.0, 0.0),
            ers_mode=0,
            valid=not self.inject_invalid,
            invalid_reason="plant injected invalid frame" if self.inject_invalid else None,
            lap_valid=True,
            mode=MOCK_MODE,
            source="plant",
            extra={
                "is_f1_2021_data": False,
                "plant_side_slip_rad": state.slip_angle_rad,
                "plant_offset_m": state.offset_m,
                "plant_contacts": state.contacts,
            },
        )
        return frame

    def _degraded_frame(self) -> TelemetryFrame:
        """A well-formed but empty frame, for when the geometry cannot be sampled.

        The plant must never hand the environment a malformed frame: a missing projection
        is a degraded reading, and the honest response is a valid frame that says "no
        information" plus ``valid=False``, which the safety gate already treats as a stop
        condition.
        """
        state = self.state
        return TelemetryFrame(
            speed_kmh=abs(state.speed_ms) * 3.6,
            gear=state.gear,
            rpm=state.engine_rpm,
            world_position=(state.x, state.y, 0.0),
            local_velocity=(state.speed_ms, state.lateral_ms, 0.0),
            yaw_rad=state.yaw,
            valid=False,
            invalid_reason="plant could not sample the reference line",
            mode=MOCK_MODE,
            source="plant",
            extra={"is_f1_2021_data": False},
        )


def _clamp(value: float, low: float, high: float) -> float:
    if not math.isfinite(value):
        return 0.0
    return low if value < low else high if value > high else value


def _finite(value: Any, default: float = 0.0) -> float:
    try:
        result = float(value)
    except (TypeError, ValueError):
        return default
    return result if math.isfinite(result) else default


def _sector_of(fraction: float) -> int:
    """F1 2021 splits the lap into thirds."""
    return 0 if fraction < 1.0 / 3.0 else 1 if fraction < 2.0 / 3.0 else 2
