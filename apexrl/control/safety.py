"""The safety gate: everything that can stop the AI from driving.

This is the most safety-critical code in the project, so it is written to be boring and
obvious rather than clever. Five independent conditions can stop actuation, any one of
them is sufficient, and stopping is always immediate.

The design rule is that **disengaging is one-way**. Once the gate closes, it stays closed
until a human explicitly re-engages it. A gate that re-closes and re-opens by itself
would let a transient telemetry glitch start the car moving again without anyone asking,
which is the failure mode this whole module exists to prevent.

The conditions, and what each is really guarding against:

* **Disabled in config.** The default. An AI that drives because nobody stopped it from
  being enabled is not a feature.
* **Emergency key.** Read globally, so it works when the APEXRL window is not focused.
  This is the human's own override and it outranks everything else.
* **Stale telemetry.** If nothing has arrived for a second, the AI is reasoning about a
  car that has moved somewhere it cannot see. A dead link must stop the car, not leave it
  holding the last command.
* **Invalid telemetry.** Structurally impossible data means the stream is being
  misinterpreted, so nothing derived from it can be trusted.
* **Device error.** If the output path has failed, the command is going somewhere
  unknown.
* **Off track.** A car far outside the circuit is either somewhere the reference line
  says nothing useful about, or not being driven by this system at all.

``disengage_ramp_s`` is the one softening. Cutting steering and throttle to zero in one
frame makes the car snap, which at speed is a spin the human then has to catch. So
actuation is scaled down over a fraction of a second. The ramp only ever *reduces* output
and is applied after the gate has already decided actuation is not allowed; it is not a
grace period during which the AI keeps driving.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from enum import Enum

from apexrl.control.actions import (
    ActionFilter,
    ActionFilterConfig,
    ControlAction,
    NEUTRAL_ACTION,
)
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)


class DisengageReason(Enum):
    """Why AI actuation was stopped, most to least urgent.

    The first member is the default so an unlabelled stop still reports something true.
    """

    NONE = "none"
    EMERGENCY_KEY = "emergency key"
    MANUAL_REQUEST = "manual control requested"
    STALE_TELEMETRY = "telemetry stale"
    INVALID_TELEMETRY = "telemetry invalid"
    DEVICE_ERROR = "output device error"
    OFF_TRACK = "car off track"
    CONFIG_DISABLED = "ai disabled in config"

    @property
    def is_emergency(self) -> bool:
        """Whether a human pressed something, rather than a condition being detected."""
        return self in (DisengageReason.EMERGENCY_KEY, DisengageReason.MANUAL_REQUEST)


@dataclass(frozen=True)
class SafetyConfig:
    """Safety parameters, mirroring ``controller.safety`` in the config.

    Attributes:
        ai_enabled: Master switch. Actuation is refused while this is false.
        stop_on_stale_telemetry_s: Seconds without a telemetry update before stopping.
        stop_on_invalid_telemetry: Whether invalid telemetry stops actuation.
        stop_on_device_error: Whether an output device failure stops actuation.
        stop_on_offtrack_m: Distance beyond the track that stops actuation, 0 to disable.
        disengage_ramp_s: Seconds over which actuation is ramped to zero when stopping.
    """

    ai_enabled: bool = False
    stop_on_stale_telemetry_s: float = 1.0
    stop_on_invalid_telemetry: bool = True
    stop_on_device_error: bool = True
    stop_on_offtrack_m: float = 60.0
    disengage_ramp_s: float = 0.15

    def validated(self) -> "SafetyConfig":
        """Return a usable copy, refusing values that would defeat the gate.

        A zero staleness budget would stop the car on a single dropped packet, and a
        negative one is nonsense; both are startup errors rather than runtime surprises.
        """
        if not math.isfinite(self.stop_on_stale_telemetry_s) or self.stop_on_stale_telemetry_s <= 0.0:
            raise ValueError(
                f"stop_on_stale_telemetry_s must be finite and > 0, got {self.stop_on_stale_telemetry_s}"
            )
        if not math.isfinite(self.stop_on_offtrack_m) or self.stop_on_offtrack_m < 0.0:
            raise ValueError(
                f"stop_on_offtrack_m must be finite and >= 0, got {self.stop_on_offtrack_m}"
            )
        if not math.isfinite(self.disengage_ramp_s) or self.disengage_ramp_s < 0.0:
            raise ValueError(
                f"disengage_ramp_s must be finite and >= 0, got {self.disengage_ramp_s}"
            )
        return self


@dataclass(frozen=True)
class TelemetryHealth:
    """What the gate needs to know about the telemetry link, and nothing more.

    Attributes:
        valid: Whether the most recent frame passed structural validation.
        age_s: Seconds since the most recent frame. Non-finite values are treated as
            stale, because an unknown age cannot be shown to be safe.
        offtrack_m: Distance from the reference line, or ``None`` when unknown. Unknown is
            not treated as off track: a missing measurement should not stop the car, or a
            circuit without loaded geometry would make the AI permanently unengageable.
    """

    valid: bool = True
    age_s: float = 0.0
    offtrack_m: float | None = None


@dataclass(frozen=True)
class GateDecision:
    """The gate's answer for one evaluation.

    Attributes:
        engaged: Whether AI actuation is permitted.
        reason: Why actuation is refused, ``NONE`` when engaged.
        scale: Multiplier to apply to the action, which ramps down on disengage.
    """

    engaged: bool
    reason: DisengageReason = DisengageReason.NONE
    scale: float = 1.0

    @property
    def should_actuate(self) -> bool:
        """Whether any non-zero action may be written at all."""
        return self.engaged and self.scale > 0.0


class SafetyGate:
    """Decides, every frame, whether the AI may actuate.

    Owns the action filter as well as the decision, so the two cannot drift apart: a
    command left over from before an engage is discarded by the same call that reopens the
    gate, and there is one method that turns a policy action plus a decision into the exact
    command to write.

    Usage::

        gate = SafetyGate(SafetyConfig(), ActionFilterConfig())
        decision = gate.evaluate(
            health=TelemetryHealth(valid=frame.valid, age_s=clock() - last_update),
            emergency_pressed=keys.pressed("f8"),
            device_ok=pad.ok,
        )
        device.write(gate.command(decision, policy_action, dt))

    Args:
        safety: Safety parameters. Validated on construction.
        filter_config: Filtering parameters. Validated on construction, and the gate resets
            its filter on engage when ``reset_on_engage`` is set.
    """

    def __init__(
        self,
        safety: SafetyConfig | None = None,
        filter_config: ActionFilterConfig | None = None,
    ) -> None:
        self.config = (safety or SafetyConfig()).validated()
        self.filter_config = (filter_config or ActionFilterConfig()).validated()
        self.action_filter = ActionFilter(self.filter_config)
        self._engaged = False
        self._reason = DisengageReason.CONFIG_DISABLED if not self.config.ai_enabled else DisengageReason.NONE
        self._ramp_started_at_s: float | None = None
        self._ramp_from = 1.0
        #: Every reason the gate has closed for, in order, for a session log.
        self.disengagements: list[DisengageReason] = []

    @property
    def engaged(self) -> bool:
        """Whether actuation is currently permitted."""
        return self._engaged

    @property
    def reason(self) -> DisengageReason:
        """Why actuation is currently refused."""
        return self._reason

    @property
    def last_output(self) -> ControlAction:
        """The last filtered command, which is what a disengage ramps down."""
        return self.action_filter.last_output

    def engage(
        self,
        *,
        health: TelemetryHealth | None = None,
        emergency_pressed: bool = False,
        device_ok: bool = True,
        now_s: float | None = None,
    ) -> GateDecision:
        """Engage the AI, if configuration permits and nothing is currently wrong.

        The only way out of a closed gate, and deliberately explicit: a transient condition
        that resolved itself must not restart the car without a human asking.

        The current frame's state is taken as an argument and checked *before* the gate
        opens. That ordering is the whole point. A toggle key that called an argument-free
        ``engage()`` could reopen the gate while the telemetry link was dead or the device
        was failing, hand back a decision of ``engaged=True, scale=1.0``, and let the car
        drive on one frame of command before the next ``evaluate()`` noticed. A refusal
        here is a refusal, not a warning.

        Args:
            health: State of the telemetry link at the moment of the request.
            emergency_pressed: Whether the human's kill key is held.
            device_ok: Whether the output device is healthy.
            now_s: Monotonic time, for the disengage ramp.

        Returns:
            The decision actually in force. Read this rather than assuming the request
            succeeded: it is a refusal if a stop condition is live.
        """
        if not self.config.ai_enabled:
            return self.evaluate(
                health=health, emergency_pressed=emergency_pressed, device_ok=device_ok, now_s=now_s
            )
        health = health or TelemetryHealth()
        blocked = self._first_stop_reason(health, emergency_pressed, device_ok)
        if blocked is not DisengageReason.NONE:
            # Closing through evaluate keeps the reason, the ramp and the session log
            # consistent with every other stop.
            return self.evaluate(
                health=health, emergency_pressed=emergency_pressed, device_ok=device_ok, now_s=now_s
            )
        if not self._engaged:
            _log.info("AI control engaged")
        self._engaged = True
        self._reason = DisengageReason.NONE
        self._ramp_started_at_s = None
        self._ramp_from = 1.0
        if self.filter_config.reset_on_engage:
            self.action_filter.reset()
        return GateDecision(engaged=True, reason=DisengageReason.NONE, scale=1.0)

    def disengage(
        self, reason: DisengageReason = DisengageReason.MANUAL_REQUEST, *, now_s: float | None = None
    ) -> GateDecision:
        """Close the gate on request, without waiting for a condition to be detected.

        This is the path a toggle key uses to hand control back to the human, and the one
        an output-device failure should use. The stop is recorded every time it is called,
        because it represents a decision someone made; the caller is responsible for
        edge-triggering a keypress rather than calling this on every frame the key is held.

        Args:
            reason: Why the gate is closing. Defaults to a human taking control back.
            now_s: Monotonic time, for the disengage ramp.

        Returns:
            The resulting decision, which is always a refusal to actuate.
        """
        if not self._engaged:
            _log.info("AI control already disengaged (%s)", reason.value)
        self.disengagements.append(reason)
        _log.warning("AI control stopped: %s", reason.value)
        self._engaged = False
        self._reason = reason
        # Restart the ramp from the output that is currently on its way to the car, so a
        # late request still releases what was already written.
        self._ramp_started_at_s = now_s
        self._ramp_from = 1.0
        return GateDecision(engaged=False, reason=reason, scale=self._ramp_scale(now_s))

    def command(
        self, decision: GateDecision, action: ControlAction, dt_s: float | None
    ) -> ControlAction:
        """The exact command to write for this frame: the one place both rules are applied.

        When actuation is permitted the policy's action is filtered. When it is not, the
        last command already on its way to the car is ramped down instead, and the
        policy's action is discarded entirely.

        Exists so that a caller cannot accidentally get this wrong by forgetting a branch.
        There is one of these, it is the last thing before the device, and it cannot emit a
        value the filter would not have produced.

        Args:
            decision: The decision from :meth:`evaluate` or :meth:`engage` for this frame.
            action: The raw policy action.
            dt_s: Seconds since the previous frame.

        Returns:
            The command to write to the device.
        """
        if decision.should_actuate:
            return self.action_filter.apply(action, dt_s)
        return self.ramp(decision, self.action_filter.last_output)

    def evaluate(
        self,
        *,
        health: TelemetryHealth | None = None,
        emergency_pressed: bool = False,
        device_ok: bool = True,
        now_s: float | None = None,
    ) -> GateDecision:
        """Evaluate every stop condition and return the resulting decision.

        Sticky by design: once a condition has closed the gate, ``_engaged`` stays false
        until :meth:`engage` is called, so a condition that flickers off for one frame
        does not silently hand the car back.
        """
        health = health or TelemetryHealth()
        reason = self._first_stop_reason(health, emergency_pressed, device_ok)

        if reason is not DisengageReason.NONE:
            if self._engaged or self._reason is not reason:
                if self._engaged:
                    self.disengagements.append(reason)
                    _log.warning("AI control stopped: %s", reason.value)
            self._engaged = False
            self._reason = reason
            if self._ramp_started_at_s is None:
                self._ramp_started_at_s = now_s
                self._ramp_from = 1.0
        elif self._engaged:
            self._ramp_started_at_s = None
            self._ramp_from = 1.0

        return GateDecision(
            engaged=self._engaged,
            reason=self._reason,
            scale=self._ramp_scale(now_s),
        )

    def ramp(self, decision: GateDecision, action: ControlAction) -> ControlAction:
        """Apply the disengage ramp to the last command the filter produced.

        The AI's own action is not used at all here. On a stop the car should be released,
        not handed the policy's last wish, which at the moment of an emergency is exactly
        the input that is no longer safe.
        """
        if decision.engaged:
            return action
        return action.scaled(decision.scale)

    def release(self) -> ControlAction:
        """The command to write when stopped: neutral, for the device to receive directly."""
        return NEUTRAL_ACTION

    # ------------------------------------------------------------------ internals

    def _first_stop_reason(
        self, health: TelemetryHealth, emergency_pressed: bool, device_ok: bool
    ) -> DisengageReason:
        """The first condition that forbids actuation, in priority order.

        Emergency first: it is the one condition a human has expressed directly, and the
        only one that must win even when the telemetry looks perfect.
        """
        if emergency_pressed:
            return DisengageReason.EMERGENCY_KEY
        if not self.config.ai_enabled:
            return DisengageReason.CONFIG_DISABLED
        if not device_ok and self.config.stop_on_device_error:
            return DisengageReason.DEVICE_ERROR
        if not health.valid and self.config.stop_on_invalid_telemetry:
            return DisengageReason.INVALID_TELEMETRY
        if self._is_stale(health):
            return DisengageReason.STALE_TELEMETRY
        if self._is_offtrack(health):
            return DisengageReason.OFF_TRACK
        return DisengageReason.NONE

    def _is_stale(self, health: TelemetryHealth) -> bool:
        age = health.age_s
        if not math.isfinite(age):
            # An age that cannot be computed cannot be shown to be within budget.
            return True
        return age > self.config.stop_on_stale_telemetry_s

    def _is_offtrack(self, health: TelemetryHealth) -> bool:
        limit = self.config.stop_on_offtrack_m
        if limit <= 0.0 or health.offtrack_m is None:
            return False
        distance = health.offtrack_m
        if not math.isfinite(distance):
            return True
        return abs(distance) > limit

    def _ramp_scale(self, now_s: float | None) -> float:
        """How much of the last command to release while disengaging."""
        if self._engaged:
            return 1.0
        ramp_s = self.config.disengage_ramp_s
        if ramp_s <= 0.0 or self._ramp_started_at_s is None or now_s is None:
            return 0.0
        elapsed = now_s - self._ramp_started_at_s
        if not math.isfinite(elapsed) or elapsed <= 0.0:
            return self._ramp_from
        if elapsed >= ramp_s:
            return 0.0
        return max(0.0, self._ramp_from * (1.0 - elapsed / ramp_s))
