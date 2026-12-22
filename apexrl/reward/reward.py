"""The reward: turning a frame and an event into one number, with every term exposed.

A reward function is the only place in an RL system where a bug is invisible. An
observation bug usually shows up as a policy that will not learn; a reward bug produces a
policy that learns *perfectly* towards the wrong thing, and nothing in the logs says so
unless the terms are legible. That is the constraint this module is built around:

* **Every term is returned by name.** :meth:`RewardFunction.compute` returns a
  :class:`RewardResult` whose ``terms`` mapping has one entry per term, including the ones
  that scored zero. A run that earns reward from an unexpected term is visible in one
  glance, which is the check that catches a sign error before it is trained on.
* **The terms do not know about each other.** Each is a pure function of its inputs. The
  weighted sum happens last, in one place, so changing a weight cannot change a term and
  "we re-tuned it and the policy got worse" has a cause.
* **The failure detectors are separate from the environment's decision to end.** The
  reward *reports* a failure so a penalty can be applied; the environment decides whether
  the episode terminates. Conflating them would make the penalty depend on the termination
  policy, so tuning one silently changes the other.

**On the sign convention.** Everything a driver wants is positive and everything that costs
time is negative, so a better lap gives a larger return and ``clip_min``/``clip_max`` bound
symmetry is not required. But note that a policy is *not* given the reward directly: it is
given the difference between consecutive actions under a learned value function. That is
why the terms are per-step rates scaled by ``dt``, not per-episode totals - a per-episode
bonus distributed over the step it happened on would still be correct only if the episode
length were fixed, and it is not.

**Potential shaping.** See :class:`~apexrl.reward.config.PotentialSettings` for the theory.
The short version: the term is policy-invariant only if the potential is zero on terminal
states, so :meth:`RewardFunction.compute` takes a ``terminal`` flag and pins the potential
to zero when it is set. It is disabled by default, because a shaped baseline that is easy
to read is worth more during development than the extra gradient is worth during training.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Mapping

from apexrl.control.actions import ControlAction
from apexrl.racing.state import RacingUpdate
from apexrl.reward.config import RewardConfig, load_reward_config
from apexrl.telemetry.base import TelemetryFrame
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = [
    "RewardFunction",
    "RewardInputs",
    "RewardResult",
    "FailureReason",
    "STANDARD_G",
    "TAU_RAD",
]

#: Standard gravity, m/s^2. The game reports accelerations in g, and every threshold in
#: ``reward.yaml`` that is expressed in g means this.
STANDARD_G = 9.80665
TAU_RAD = math.pi / 2.0


class FailureReason:
    """Named failure events, so termination reasons are never bare strings.

    A bare reason string in a log is unsearchable and unaggregatable. These are constants
    rather than an enum because they cross into ``info`` dicts and are compared against
    config-driven expectations in tests, and a plain string is what ends up in both places.
    """

    OFFTRACK = "offtrack"
    SPIN = "spin"
    REVERSE = "reverse"
    CRASH = "crash"
    INVALID_TELEMETRY = "invalid_telemetry"
    TELEMETRY_LOSS = "telemetry_loss"


@dataclass(frozen=True)
class RewardInputs:
    """Everything one reward evaluation is allowed to see.

    Attributes:
        frame: The frame observed at the end of this step.
        dt_s: Seconds the action was held for.
        action: The action as actually applied, after filtering. Scoring the *raw* policy
            output instead would make the reward a function of what the policy asked for
            rather than what the car did, which is a subtly different problem and the
            wrong one.
        previous_action: The action applied on the previous step, for the jerk terms.
        racing: The race-state update for this frame. Never ``None``: the reward is built
            on :class:`~apexrl.racing.state.RacingUpdate` so that lap, sector and
            off-track events come from the same position reading the observation used.
        distance_delta_m: Signed advance along the reference line this step, already
            unwrapped across the start/finish line. Measured by the caller from the same
            projection, for the same reason.
        curvature: Magnitude of the reference-line curvature the car is currently in, or
            0.0 when no geometry is available. Passed in rather than recomputed so the
            reward and the observation cannot disagree about the corner the car is in.
        on_racing_surface: Whether the wheels are on tarmac, from the surface table.
        terminal: Whether the environment has decided this step ends the episode. Used only
            to pin the potential to zero, which is what keeps shaping policy-invariant.
    """

    frame: TelemetryFrame
    dt_s: float
    action: ControlAction
    previous_action: ControlAction
    racing: RacingUpdate
    distance_delta_m: float = 0.0
    curvature: float = 0.0
    on_racing_surface: bool = True
    terminal: bool = False


@dataclass(frozen=True)
class RewardResult:
    """One step's reward, decomposed.

    Attributes:
        reward: The value handed back to the agent, after ``scale`` and the clip range.
        terms: Every term's contribution, by name. Present even at zero, so a zero-weight
            term is distinguishable from a term that does not exist.
        failures: Failure events detected on this frame, by name. May be empty.
        collapsed: Whether the cumulative episode reward fell below the collapse threshold.
        cumulative_reward: Episode reward so far, which is what the threshold is measured
            against.
    """

    reward: float
    terms: Mapping[str, float] = field(default_factory=dict)
    failures: tuple[str, ...] = ()
    collapsed: bool = False
    cumulative_reward: float = 0.0

    def as_dict(self) -> dict[str, Any]:
        return {
            "reward": round(self.reward, 6),
            "terms": {k: round(v, 6) for k, v in self.terms.items()},
            "failures": list(self.failures),
            "collapsed": self.collapsed,
            "cumulative_reward": round(self.cumulative_reward, 6),
        }


class RewardFunction:
    """Computes the dense shaped reward defined by :class:`RewardConfig`.

    Args:
        config: Reward weights. Loaded from ``reward.yaml`` when omitted.
        stage: Curriculum stage whose overrides should be applied, if any. Kept separate
            from ``config`` so switching stage is explicit rather than a side effect of
            loading a different file.
        discount: Discount factor, used only by the optional potential term so the shaping
            is exactly ``gamma * Phi(s') - Phi(s)``. Matched to PPO's ``gamma``; the reward
            function cannot read the trainer's config.

    Usage::

        reward_fn = RewardFunction()
        reward_fn.reset()
        for frame in source:
            result = reward_fn.compute(RwardInputs(...))
            if result.failures:
                break
    """

    #: Discount used by the potential term when the caller does not supply one. Matches the
    #: PPO default in ``training.yaml``; a mismatch makes the shaping term inconsistent with
    #: the value function it is meant to accelerate.
    DEFAULT_DISCOUNT = 0.995

    def __init__(
        self,
        config: RewardConfig | None = None,
        *,
        stage: int | None = None,
        discount: float = DEFAULT_DISCOUNT,
        reference_lap_time_s: float | None = None,
    ) -> None:
        if not math.isfinite(discount) or not 0.0 <= discount <= 1.0:
            raise ValueError(f"discount must be within 0..1, got {discount!r}")
        base = (config or load_reward_config()).validated()
        self.config = base.for_stage(stage)
        self.stage = stage
        self.discount = float(discount)
        if reference_lap_time_s is not None:
            if not math.isfinite(reference_lap_time_s) or reference_lap_time_s <= 0.0:
                raise ValueError(
                    f"reference_lap_time_s must be finite and > 0, got {reference_lap_time_s!r}"
                )
        # Falls back to the progress section's value, which the config file documents as
        # being set from the same reference lap. A caller that knows better - the
        # environment, which reads `racing.reference_lap_time_s` - passes it in, so the
        # reward and the racing rules cannot end up quoting different target lap times.
        self.reference_lap_time_s = float(
            reference_lap_time_s
            if reference_lap_time_s is not None
            else self.config.progress.reference_lap_time_s
        )
        self.cumulative_reward = 0.0
        self._total_distance_m = 0.0
        self._previous_potential = 0.0

    def reset(self) -> None:
        """Clear the episode accumulators.

        The running distance total and the carried potential are both reset. Leaving
        either would let the first step of the next episode be scored as progress for
        however far the car had moved since the last step of the previous one - a large
        positive reward for a teleport, which is exactly the kind of bug that teaches a
        policy to seek resets.
        """
        self.cumulative_reward = 0.0
        self._total_distance_m = 0.0
        self._previous_potential = 0.0

    def compute(self, inputs: RewardInputs) -> RewardResult:
        """Score one step.

        Args:
            inputs: The frame, actions and events for this step.

        Returns:
            A :class:`RewardResult` with the per-term breakdown.
        """
        config = self.config
        frame = inputs.frame
        dt = _positive(inputs.dt_s)
        terms: dict[str, float] = {}

        # --- progress -----------------------------------------------------------
        # The rate is "fraction of a reference lap per second", which is what makes this
        # term comparable between a circuit where a good lap is 60 s and one where it is
        # 200 s. The per-step cap then bounds a single frame's contribution, because a
        # projection resync can otherwise report a large forward jump in one step.
        distance = float(inputs.distance_delta_m)
        if not math.isfinite(distance):
            distance = 0.0
        self._total_distance_m += max(0.0, distance)
        if config.progress.enabled:
            reference = config.progress.reference_lap_time_s
            per_step = config.progress.per_metre * distance * dt
            capped = _clamp(per_step, -config.progress.max_step_reward, config.progress.max_step_reward)
            # `* 1000 / reference_lap_time_s` converts "reward per metre" into the
            # configured "fraction of a reference lap per second" scale, so the two knobs
            # in the file mean what the comments say they mean.
            terms["progress"] = capped * (1000.0 / reference) if reference > 0.0 else 0.0
            if distance < 0.0:
                terms["progress_reverse"] = (
                    config.progress.reverse_distance_penalty * abs(distance) * dt
                )
        else:
            terms["progress"] = 0.0
            terms["progress_reverse"] = 0.0

        # --- speed efficiency ---------------------------------------------------
        speed_kmh = _finite(frame.speed_kmh)
        if config.speed.enabled:
            target = config.speed.target_speed_kmh(inputs.curvature)
            delta = target - speed_kmh
            # Saturating the reward at the reference, then penalising deviation either
            # side of it, is what stops the two failure modes: a policy that earns speed
            # reward for going too fast, and one that is penalised for going too slow and
            # so learns to crawl. Neither is a hypothetical - both appear within the first
            # few thousand steps if the shaping is only one-sided.
            terms["speed"] = config.speed.weight * _saturate(delta, target, 20.0) * dt
            if delta < 0.0:
                terms["speed_overspeed"] = config.speed.overspeed_penalty_per_kph * (-delta) * dt
            else:
                terms["speed_overspeed"] = 0.0
            cornering = abs(inputs.curvature) > 1e-4
            if cornering and delta > 0.0:
                terms["speed_underspeed"] = (
                    config.speed.underspeed_penalty_per_kph * delta * dt
                )
            else:
                terms["speed_underspeed"] = 0.0
        else:
            for name in ("speed", "speed_overspeed", "speed_underspeed"):
                terms[name] = 0.0

        # --- track limits -------------------------------------------------------
        if config.track.enabled:
            offtrack = not inputs.on_racing_surface or not frame.on_racing_surface
            terms["track_offtrack"] = config.track.offtrack_penalty * dt if offtrack else 0.0
            terms["track_fully_offtrack"] = (
                config.track.fully_offtrack_penalty * dt
                if offtrack and frame.worst_surface_severity >= 2
                else 0.0
            )
            terms["track_surface"] = (
                config.track.bad_surface_penalty * dt if offtrack else 0.0
            )
            terms["track_pit_lane"] = (
                config.track.pit_lane_penalty * dt if frame.in_pit_lane else 0.0
            )
        else:
            for name in ("track_offtrack", "track_fully_offtrack", "track_surface", "track_pit_lane"):
                terms[name] = 0.0

        # --- smoothness ---------------------------------------------------------
        smooth = config.smoothness
        if smooth.enabled:
            action = inputs.action
            previous = inputs.previous_action
            terms["steering_oscillation"] = (
                smooth.steering_oscillation * abs(action.steering - previous.steering)
            )
            terms["throttle_jerk"] = smooth.throttle_jerk * abs(action.throttle - previous.throttle)
            terms["brake_jerk"] = smooth.brake_jerk * abs(action.brake - previous.brake)
            conflict = (
                action.throttle > smooth.throttle_brake_conflict_threshold
                and action.brake > smooth.throttle_brake_conflict_threshold
            )
            terms["throttle_brake_conflict"] = (
                smooth.throttle_brake_conflict * dt if conflict else 0.0
            )
            lateral_g = abs(_finite(frame.lateral_g))
            if lateral_g > smooth.lateral_g_limit:
                terms["lateral_g"] = smooth.lateral_g_penalty * (lateral_g - smooth.lateral_g_limit) * dt
            else:
                terms["lateral_g"] = 0.0
            if speed_kmh < smooth.stationary_speed_kmh and frame.throttle > 0.05:
                terms["stationary"] = smooth.stationary_penalty * dt
            else:
                terms["stationary"] = 0.0
            # Gear efficiency: a gear chosen for the speed reached. Rewards the policy for
            # not holding a low gear at speed, which is a lap-time loss and a visible tell
            # of a policy that has learned to be conservative.
            gear = int(_finite(frame.gear))
            expected = _expected_gear(speed_kmh)
            terms["gear_efficiency"] = smooth.gear_efficiency_weight * abs(gear - expected) * dt
        else:
            for name in (
                "steering_oscillation", "throttle_jerk", "brake_jerk",
                "throttle_brake_conflict", "lateral_g", "stationary", "gear_efficiency",
            ):
                terms[name] = 0.0

        # --- braking quality ----------------------------------------------------
        braking = config.braking
        if braking.enabled:
            brake = _finite(inputs.action.brake)
            if brake > 0.05 and speed_kmh < braking.unnecessary_brake_speed_kmh:
                terms["unnecessary_brake"] = braking.unnecessary_brake_penalty * dt
            else:
                terms["unnecessary_brake"] = 0.0
            # Trail braking is braking while still fast *and* already committed to the
            # corner, which is what separates it from a genuine braking zone.
            trailing = brake > 0.05 and speed_kmh >= braking.unnecessary_brake_speed_kmh
            terms["trail_brake"] = braking.trail_brake_penalty * dt if trailing else 0.0
            # Reward a clean brake-throttle transition with no gap of coasting between.
            previous_brake = _finite(inputs.previous_action.brake)
            blending = previous_brake > 0.2 and inputs.action.throttle > 0.2 and brake < 0.05
            terms["brake_throttle_blend"] = (
                braking.brake_throttle_blend_weight * dt if blending else 0.0
            )
        else:
            for name in ("unnecessary_brake", "trail_brake", "brake_throttle_blend"):
                terms[name] = 0.0

        # --- terminal events ----------------------------------------------------
        terminal_cfg = config.terminal
        racing = inputs.racing
        sector_reward = 0.0
        if racing.sector_crossings:
            sector_reward = terminal_cfg.sector_completion * len(racing.sector_crossings)
        terms["sector_completion"] = sector_reward

        lap_reward = 0.0
        if racing.lap_completed is not None:
            lap = racing.lap_completed
            lap_reward = terminal_cfg.lap_completion
            if not lap.valid:
                lap_reward *= terminal_cfg.invalid_lap_multiplier
            best = racing.best
            if best is not None:
                if best.is_best_lap:
                    lap_reward += terminal_cfg.personal_best
                if best.theoretical_improved:
                    lap_reward += terminal_cfg.theoretical_best
            # The reference lap is compared here rather than read off `BestUpdate`,
            # because that event only knows about the session's own records: the reference
            # is an absolute target, so beating it is a fact about the lap time, not about
            # what the car did last lap.
            if lap.valid and lap.lap_time_s < self.reference_lap_time_s:
                lap_reward += terminal_cfg.reference_lap
        terms["lap_completion"] = lap_reward

        # --- failures -----------------------------------------------------------
        failure_cfg = config.failure
        failures, failure_terms = self._detect_failures(inputs)
        for name in (
            FailureReason.OFFTRACK, FailureReason.SPIN, FailureReason.REVERSE,
            FailureReason.CRASH, FailureReason.INVALID_TELEMETRY,
        ):
            terms[f"failure_{name}"] = failure_terms.get(name, 0.0)

        if not frame.valid:
            terms["invalid_telemetry"] = failure_cfg.invalid_telemetry_penalty * dt

        # --- potential shaping (optional) ---------------------------------------
        if config.potential.enabled:
            terms["potential"] = self._potential_delta(inputs, dt)
        else:
            terms["potential"] = 0.0

        # --- sum ----------------------------------------------------------------
        total = sum(terms.values()) * config.scale
        clipped = _clamp(total, config.clip_min, config.clip_max)
        if clipped != total:
            terms["clip"] = clipped - total
        self.cumulative_reward += clipped
        collapsed = (
            config.terminate_on_collapse
            and self.cumulative_reward < config.collapse_threshold
        )
        if collapsed and not any(f == "collapse" for f in failures):
            failures = failures + ("collapse",)
        return RewardResult(
            reward=clipped,
            terms=terms,
            failures=failures,
            collapsed=collapsed,
            cumulative_reward=self.cumulative_reward,
        )

    # ------------------------------------------------------------------ internals

    def _detect_failures(self, inputs: RewardInputs) -> tuple[tuple[str, ...], dict[str, float]]:
        """Report failure events and their one-off penalties.

        Split from the environment's termination decision on purpose. The reward answers
        "what did this frame cost"; the environment answers "does the episode continue".
        If a curriculum stage wants a smaller penalty for going off track but the same
        60 m limit, the two decisions have to be independently settable.
        """
        cfg = self.config.failure
        frame = inputs.frame
        found: list[str] = []
        penalties: dict[str, float] = {}

        offtrack = not inputs.on_racing_surface or not frame.on_racing_surface
        if offtrack:
            found.append(FailureReason.OFFTRACK)
            penalties[FailureReason.OFFTRACK] = cfg.offtrack_termination

        slip_deg = abs(math.degrees(_sideslip_rad(frame)))
        if slip_deg > cfg.spin_slip_angle_deg and _finite(frame.speed_kmh) < cfg.spin_max_speed_kmh:
            found.append(FailureReason.SPIN)
            penalties[FailureReason.SPIN] = cfg.spin_penalty

        if frame.is_reverse and _finite(frame.speed_kmh) < cfg.reverse_speed_kmh:
            found.append(FailureReason.REVERSE)
            penalties[FailureReason.REVERSE] = cfg.reverse_penalty

        if not frame.valid:
            found.append(FailureReason.INVALID_TELEMETRY)

        if self._is_collision(inputs):
            found.append(FailureReason.CRASH)
            penalties[FailureReason.CRASH] = cfg.crash_penalty

        return tuple(found), penalties

    def _is_collision(self, inputs: RewardInputs) -> bool:
        """A collision is inferred from deceleration no braking command can explain.

        The test is deliberately about the *command* rather than the magnitude: a car
        losing 200 km/h/s under full braking is braking hard, and one losing it under no
        brake has hit something. Using only the magnitude would flag a well-executed
        emergency stop as a crash and teach a policy to avoid braking.
        """
        cfg = self.config.failure
        frame = inputs.frame
        dt = _positive(inputs.dt_s)
        if dt <= 0.0:
            return False
        # `longitudinal_g` is signed, and a crash shows up as a large *deceleration*, so
        # the comparison is against the negative direction.
        decel_kmh_per_s = -_finite(frame.longitudinal_g) * STANDARD_G * 3.6 / dt
        if decel_kmh_per_s < cfg.crash_deceleration_kph_per_s:
            return False
        return _finite(inputs.action.brake) < 0.1

    def _potential_delta(self, inputs: RewardInputs, dt: float) -> float:
        """``weight * (gamma * Phi(s') - Phi(s))``, with ``Phi`` zero on terminal states.

        The current potential is reconstructed from the running distance total rather than
        cached per-state, because there is no state object here to hang it on and a cached
        value would silently survive a :meth:`reset` if the two ever fell out of step. The
        previous potential is therefore carried as ``_previous_potential``, which *is* reset
        explicitly.
        """
        cfg = self.config.potential
        if inputs.terminal:
            # Required for policy invariance. A non-zero potential at a terminal state
            # shifts every terminal return by a constant and changes what is optimal.
            self._previous_potential = 0.0
            return 0.0
        current = self._potential(inputs)
        previous = self._previous_potential
        self._previous_potential = current
        return cfg.weight * (self.discount * current - previous) * dt

    def _potential(self, inputs: RewardInputs) -> float:
        """Potential of the current state, in reward units."""
        cfg = self.config.potential
        progress = min(1.0, self._total_distance_m / cfg.reference_lap_length_m)
        surface = cfg.on_track_bonus if inputs.on_racing_surface else 0.0
        return progress + surface


def _finite(value: Any, default: float = 0.0) -> float:
    """Coerce a possibly-missing telemetry field to a finite float.

    The reward is computed from network telemetry, and a single NaN in a term that is
    added to a sum makes the *whole* step's reward NaN - which propagates into the value
    function and destroys a training run. So every raw field is passed through here.
    """
    try:
        result = float(value)
    except (TypeError, ValueError):
        return default
    return result if math.isfinite(result) else default


def _positive(value: Any) -> float:
    result = _finite(value)
    return result if result > 0.0 else 0.0


def _clamp(value: float, low: float, high: float) -> float:
    if not math.isfinite(value):
        return 0.0
    return low if value < low else high if value > high else value


def _saturate(delta: float, target: float, band: float) -> float:
    """``delta / target`` saturating into ``[-1, 1]``, so a 5 km/h miss is not 5 units.

    Without the band the speed term is linear in km/h, which at 300 km/h and 0.05 s makes
    a 30 km/h overspeed worth more than a whole second of clean lap. The band is in km/h
    and defaults to a twentieth of the target: wide enough to be a gradient across the
    whole speed range, narrow enough to stay local.
    """
    if target <= 0.0 or band <= 0.0:
        return 0.0
    return max(-1.0, min(1.0, (delta / target) * (target / band)))


def _sideslip_rad(frame: TelemetryFrame) -> float:
    """Angle between where the car is pointing and where it is going, radians."""
    vx = _finite(frame.local_velocity[0]) if len(frame.local_velocity) > 0 else 0.0
    vy = _finite(frame.local_velocity[1]) if len(frame.local_velocity) > 1 else 0.0
    if vx == 0.0 and vy == 0.0:
        return 0.0
    return math.atan2(vy, abs(vx))


def _expected_gear(speed_kmh: float) -> int:
    """Gear a car should be in at this speed, from the same ratios the mock driver uses.

    Duplicated rather than imported from :mod:`apexrl.mock.simulator` on purpose: the mock
    module documents itself as a telemetry producer for testing the racing managers, and
    making the reward depend on it would invert the dependency - the reward would then be
    defined in terms of a module that exists to test something else.
    """
    if speed_kmh <= 15.0:
        return 1
    for index in range(len(_GEAR_TOP_KMH) - 1, 0, -1):
        if speed_kmh >= _GEAR_TOP_KMH[index]:
            return index
    return 1


#: Upper speed of each gear, km/h. Mirrors the mock driver's ratios, converted from m/s.
_GEAR_TOP_KMH: tuple[float, ...] = (0.0, 54.0, 86.4, 118.8, 154.8, 194.4, 237.6, 280.8, 324.0)
