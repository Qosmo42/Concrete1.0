"""Filtering a policy's action before it reaches the car.

A reinforcement-learning policy emits a raw number every frame and nothing stops it
emitting a number the car cannot use: a steering value outside the wheel's range, a
throttle of negative one, or a NaN produced by a diverged network. Any of those, written
straight to a virtual gamepad, is a car that snaps to full lock or stops responding. This
module is the last stage before the device, and its job is to make an impossible action
unrepresentable rather than to detect one afterwards.

The stages run in a fixed order, and the order is the design:

1. **Sanitise.** A non-finite value is replaced with a neutral one and counted as a
   fault. A NaN that reached a comparison would silently pass every clamp.
2. **Clamp the request** to the configured limits, so a wild policy output cannot
   establish a smoothing target far outside the physical range.
3. **Smooth**, exponentially, towards the clamped request. This is what stops the
   20-50 Hz jitter a policy produces from being written to the wheel.
4. **Rate limit**, per channel, so the output cannot move further than the car's
   actuators can physically follow. A jump the filter would otherwise smooth is still a
   jump in the first frame after a step change, and rate limiting is what bounds that.
5. **Clamp again**, because smoothing and rate limiting are linear operations that
   cannot push a clamped value out of range, but the clamp is the invariant and stating
   it last means it cannot be forgotten.
6. **Steering dead zone**, on the output. Small outputs are snapped to zero so a policy
   that wants to go straight does not hold a permanent microscopic steering angle, which
   at speed is a slow, constant wear on the front tyres and a real lap-time cost.

Steering, throttle and brake are filtered independently because they are different
actuators with different limits and different physical time constants. Sharing one
smoothing constant across them would mean tuning the steering feel by changing how fast
the brakes respond.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)


@dataclass(frozen=True)
class ActionFilterConfig:
    """Filtering parameters, mirroring ``controller.action_filter`` in the config.

    Attributes:
        enabled: When false, actions pass through clamped but unsmoothed. Kept so a
            baseline run can be compared against a filtered one.
        smoothing_tau_s: Exponential time constant, seconds. Larger is smoother. A value
            of zero disables smoothing.
        steering_deadzone: Output magnitude below which steering is snapped to zero.
        max_steer_rate_per_s: Maximum steering change per second, 0 to disable.
        max_throttle_rate_per_s: Maximum throttle change per second, 0 to disable.
        max_brake_rate_per_s: Maximum brake change per second, 0 to disable.
        steering_limit: Steering magnitude limit.
        throttle_limit: Throttle limit.
        brake_limit: Brake limit.
        reject_non_finite: Replace non-finite values with neutral instead of passing them.
        reset_on_engage: Zero the filter state when AI control is (re)engaged.
    """

    enabled: bool = True
    smoothing_tau_s: float = 0.08
    steering_deadzone: float = 0.02
    max_steer_rate_per_s: float = 6.0
    max_throttle_rate_per_s: float = 8.0
    max_brake_rate_per_s: float = 12.0
    steering_limit: float = 1.0
    throttle_limit: float = 1.0
    brake_limit: float = 1.0
    reject_non_finite: bool = True
    reset_on_engage: bool = True

    def validated(self) -> "ActionFilterConfig":
        """Return a usable copy, refusing values that would make filtering meaningless.

        Checked here rather than at construction so a bad config file fails when it is
        loaded, instead of producing a filter whose limits are silently not the ones in
        the file.
        """
        if self.smoothing_tau_s < 0.0 or not math.isfinite(self.smoothing_tau_s):
            raise ValueError(f"smoothing_tau_s must be finite and >= 0, got {self.smoothing_tau_s}")
        if not 0.0 <= self.steering_deadzone < 1.0:
            raise ValueError(f"steering_deadzone must be within 0..1, got {self.steering_deadzone}")
        if self.steering_deadzone >= self.steering_limit:
            # A dead zone wider than the reachable range would silently zero every steering
            # command: the filter would appear to work while doing nothing.
            raise ValueError(
                "steering_deadzone must be below steering_limit, got "
                f"{self.steering_deadzone} >= {self.steering_limit}"
            )
        for name in (
            "max_steer_rate_per_s",
            "max_throttle_rate_per_s",
            "max_brake_rate_per_s",
        ):
            value = getattr(self, name)
            if value < 0.0 or not math.isfinite(value):
                raise ValueError(f"{name} must be finite and >= 0, got {value}")
        for name in ("steering_limit", "throttle_limit", "brake_limit"):
            value = getattr(self, name)
            if not 0.0 < value <= 1.0:
                raise ValueError(f"{name} must be within 0..1 exclusive, got {value}")
        return self


@dataclass(frozen=True)
class ControlAction:
    """A normalised control command: steering in ``[-1, 1]``, throttle and brake in ``[0, 1]``.

    Frozen so a filtered action cannot be edited after the safety gate has decided it is
    safe, which would defeat the point of filtering it.

    Throttle and brake are independent channels, not a single throttle-and-brake axis: the
    game reads them as separate pedals, and a car in a spin genuinely needs both. A policy
    asking for full throttle and full brake at once is unusual but not physically
    impossible, so the filter clamps each channel on its own terms and does not invent a
    precedence rule the configuration never asked for. What it does guarantee is that both
    stay inside ``[0, 1]``.
    """

    steering: float = 0.0
    throttle: float = 0.0
    brake: float = 0.0

    @property
    def is_neutral(self) -> bool:
        """Whether this command does nothing at all."""
        return self.steering == 0.0 and self.throttle == 0.0 and self.brake == 0.0

    def scaled(self, factor: float) -> "ControlAction":
        """Scale every channel by ``factor``, used to ramp actuation down on disengage."""
        return ControlAction(
            steering=self.steering * factor,
            throttle=self.throttle * factor,
            brake=self.brake * factor,
        )

    def is_finite(self) -> bool:
        """Whether every channel is a usable number."""
        return all(
            math.isfinite(v) for v in (self.steering, self.throttle, self.brake)
        )

    def __str__(self) -> str:  # pragma: no cover - debug helper
        return f"steer={self.steering:+.3f} throttle={self.throttle:.3f} brake={self.brake:.3f}"


NEUTRAL_ACTION = ControlAction()


class ActionFilter:
    """Turns raw policy output into a command the car can actually execute.

    Usage::

        filt = ActionFilter(ActionFilterConfig())
        for dt in stream:
            command = filt.apply(policy_action, dt)
            device.write(command)

    Args:
        config: Filtering parameters. Validated on construction.
    """

    def __init__(self, config: ActionFilterConfig | None = None) -> None:
        self.config = (config or ActionFilterConfig()).validated()
        self._state = NEUTRAL_ACTION
        self._last_dt_s = 0.0
        #: Non-finite inputs that were replaced, and inputs that had to be clamped.
        self.non_finite_rejected = 0
        self.clamped_inputs = 0
        self.rate_limited_outputs = 0

    def reset(self) -> None:
        """Return the filter to neutral.

        Called when AI control is engaged so a command left over from a previous episode
        is never applied to a car that has just been handed over.
        """
        self._state = NEUTRAL_ACTION
        self._last_dt_s = 0.0

    @property
    def last_output(self) -> ControlAction:
        """The most recent filtered command.

        This is what a safety gate ramps down on disengage: the value already on its way to
        the car, not the policy's current wish, which at the moment of an emergency is
        exactly the input that is no longer safe.
        """
        return self._state

    def apply(self, action: ControlAction, dt_s: float | None) -> ControlAction:
        """Filter one policy output.

        Args:
            action: The raw action from the policy.
            dt_s: Seconds since the previous call. Used for smoothing and rate limiting,
                so an irregular step does not produce a proportional jump. A missing or
                unusable value is treated as zero, which makes this step pass the request
                through the clamps without applying a rate limit that cannot be computed.

        Returns:
            The filtered command. Always finite, always within the configured limits.
        """
        target = self._sanitise(action)
        if not self.config.enabled:
            return target
        dt = _positive_dt(dt_s)

        # Rate limits are per channel and passed explicitly: throttle and brake share the
        # same [0, 1] range, so a rate cannot be recovered from the value alone.
        steer = self._channel(
            self._state.steering, target.steering, dt, self.config.max_steer_rate_per_s
        )
        throttle = self._channel(
            self._state.throttle, target.throttle, dt, self.config.max_throttle_rate_per_s
        )
        brake = self._channel(
            self._state.brake, target.brake, dt, self.config.max_brake_rate_per_s
        )
        command = self._clamp(
            ControlAction(
                steering=self._deadzone(steer), throttle=throttle, brake=brake
            )
        )
        self._state = command
        self._last_dt_s = dt
        return command

    # ------------------------------------------------------------------ internals

    def _sanitise(self, action: ControlAction) -> ControlAction:
        """Replace unusable channels with neutral, then clamp to the configured limits."""
        if not isinstance(action, ControlAction):
            raise TypeError(f"expected a ControlAction, got {type(action).__name__}")
        if not action.is_finite():
            if not self.config.reject_non_finite:
                # Passing a NaN on to a device is never right, so this only decides whether
                # it is counted as a fault, not whether it is sent.
                _log.warning("Non-finite action passed through by configuration: %r", action)
            self.non_finite_rejected += 1
            _log.warning("Policy produced a non-finite action %r; neutralising", action)
            action = NEUTRAL_ACTION
        if (
            abs(action.steering) > self.config.steering_limit
            or action.throttle > self.config.throttle_limit
            or action.brake > self.config.brake_limit
            or action.throttle < 0.0
            or action.brake < 0.0
        ):
            self.clamped_inputs += 1
        return self._clamp(action)

    def _channel(self, current: float, target: float, dt_s: float, rate_per_s: float) -> float:
        """Smooth towards ``target``, then bound the change to the actuator's rate."""
        value = _smooth(current, target, dt_s, self.config.smoothing_tau_s)
        if rate_per_s > 0.0 and dt_s > 0.0:
            maximum = rate_per_s * dt_s
            if abs(value - current) > maximum:
                self.rate_limited_outputs += 1
                value = current + math.copysign(maximum, value - current)
        return value

    def _deadzone(self, steering: float) -> float:
        if self.config.steering_deadzone > 0.0 and abs(steering) < self.config.steering_deadzone:
            return 0.0
        return steering

    def _clamp(self, action: ControlAction) -> ControlAction:
        return ControlAction(
            steering=_clamp(action.steering, -self.config.steering_limit, self.config.steering_limit),
            throttle=_clamp(action.throttle, 0.0, self.config.throttle_limit),
            brake=_clamp(action.brake, 0.0, self.config.brake_limit),
        )


def _clamp(value: float, low: float, high: float) -> float:
    return low if value < low else high if value > high else value


def _positive_dt(dt_s: float) -> float:
    """A usable time step, so a zero or negative delta cannot divide or invert a rate."""
    try:
        dt = float(dt_s)
    except (TypeError, ValueError):
        return 0.0
    if not math.isfinite(dt) or dt <= 0.0:
        return 0.0
    return dt


def _smooth(current: float, target: float, dt_s: float, tau_s: float) -> float:
    """Exact exponential approach to ``target``, stable at any step size.

    Uses the closed form ``1 - exp(-dt / tau)`` rather than ``dt / tau``. The usual
    approximation overshoots and then oscillates once ``dt`` approaches ``tau``, which at
    a 20 Hz policy with a 0.08 s constant is not far away, and an oscillating steering
    command is felt in the car.
    """
    if tau_s <= 0.0 or dt_s <= 0.0:
        return target
    alpha = 1.0 - math.exp(-dt_s / tau_s)
    return current + (target - current) * alpha
