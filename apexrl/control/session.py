"""The control loop: telemetry in, one safe command out.

This is where the pieces meet, and it is deliberately the only place a command is written
to a device. The ordering inside :meth:`ControlSession.step` is the safety contract:

1. Read the kill key *first*, before anything can actuate. The human's override is checked
   before the policy is even consulted, so no request from the policy can outrank it.
2. Apply a pending toggle or manual request.
3. Evaluate every stop condition with the frame's own health and the device's own state.
4. Only if the gate is open, ask the policy for an action. A closed gate does not merely
   discard the action, it never asks for one, so a diverged network cannot spend a frame
   producing numbers that are thrown away, and cannot fault in the middle of doing it.
5. Filter and gate the action into exactly one command, and write that.

Everything is injected: a device, a keyboard, a clock. There is no I/O in this module that
a test cannot replace, which is what makes :mod:`tests.test_control_session` able to run a
full session, including a device failure and a kill keypress, with no game and no driver.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Callable

from apexrl.control.actions import ControlAction
from apexrl.control.config import ControlSettings
from apexrl.control.devices import DeviceWriter
from apexrl.control.keyboard import KeyboardSource, ManualController
from apexrl.control.safety import DisengageReason, GateDecision, SafetyGate, TelemetryHealth
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

#: A source of the policy's raw action. Called only while the gate is open.
PolicyAction = Callable[[], ControlAction]

#: A source of the current time, for the disengage ramp.
Clock = Callable[[], float]


@dataclass
class StepReport:
    """What one frame did, for logging and for tests.

    Attributes:
        decision: The gate's answer for this frame.
        written: The command actually sent to the device.
        requested: Whether the policy was asked for an action at all.
        engaged_before: Whether the gate was open at the start of the frame.
        engaged_after: Whether it is open at the end.
    """

    decision: GateDecision
    written: ControlAction
    requested: bool
    engaged_before: bool
    engaged_after: bool

    @property
    def changed(self) -> bool:
        """Whether this frame altered the AI's permission to drive."""
        return self.engaged_before != self.engaged_after


class ControlSession:
    """Drives the loop described in this module's docstring.

    Args:
        settings: Validated controller settings.
        device: Where commands are written.
        keyboard: Source of human input, read every frame.
        manual: Manual-driving mapper. One is built from ``settings`` if omitted.
        gate: An existing gate, for tests that want to inspect one. One is built if omitted.
        clock: Source of time for the disengage ramp. Defaults to
            :func:`time.monotonic`, and a test can pass a counter to make the ramp exact.
    """

    def __init__(
        self,
        settings: ControlSettings,
        device: DeviceWriter,
        keyboard: KeyboardSource,
        *,
        manual: ManualController | None = None,
        gate: SafetyGate | None = None,
        clock: Clock | None = None,
    ) -> None:
        self.settings = settings
        self.device = device
        self.keyboard = keyboard
        self.gate = gate or SafetyGate(settings.safety, settings.filter)
        self.manual = manual if manual is not None else _manual_from(settings)
        self._clock: Clock = clock or time.monotonic
        self._toggle_requested = False
        #: Frames stepped, and how many the AI was permitted to actuate on.
        self.frames = 0
        self.actuating_frames = 0

    # ------------------------------------------------------------------ lifecycle

    def request_toggle(self) -> None:
        """Ask to flip the AI's engagement. Applied at the start of the next frame.

        Queued rather than applied immediately so that a keypress is acted on once, in the
        same place in the ordering as every other check, and never mid-frame after a
        command has already been written.
        """
        self._toggle_requested = True

    def disengage(self, reason: DisengageReason = DisengageReason.MANUAL_REQUEST) -> GateDecision:
        """Close the gate now, for a reason the human or a device asserted directly."""
        return self.gate.disengage(reason)

    def close(self) -> None:
        """Release the car and the device.

        Writes a neutral command before closing, so a device that is being torn down is not
        left holding the last command the AI asked for.
        """
        self.gate.disengage(DisengageReason.MANUAL_REQUEST)
        self._write(self.gate.release())
        self.manual.reset()
        self.device.close()

    # ----------------------------------------------------------------------- loop

    def step(
        self,
        *,
        health: TelemetryHealth,
        dt_s: float,
        policy: PolicyAction | None = None,
    ) -> StepReport:
        """Run one frame and write exactly one command.

        Args:
            health: Telemetry validity, age and off-track distance for this frame.
            dt_s: Seconds since the previous frame.
            policy: Source of the policy's action. Not called while the gate is closed.

        Returns:
            A :class:`StepReport` describing the frame.
        """
        self.frames += 1
        engaged_before = self.gate.engaged
        now_s = self._clock()
        device_ok = device_ok_of(self.device)

        # The kill key is read first, and acted on by closing the gate once, not once per
        # frame. Restarting the ramp on every frame of a held key would hold the last
        # command at full scale for as long as the key was down, which is the opposite of
        # what the key is for.
        if self._emergency_pressed():
            if self.gate.engaged:
                decision = self.gate.disengage(DisengageReason.EMERGENCY_KEY, now_s=now_s)
            else:
                # Already closed: record the priority without restarting the ramp, so the
                # reason still reads as the human's override.
                decision = self.gate.evaluate(
                    health=health,
                    emergency_pressed=True,
                    device_ok=device_ok,
                    now_s=now_s,
                )
        else:
            if self._toggle_requested:
                self._toggle_requested = False
                if self.gate.engaged:
                    decision = self.gate.disengage(DisengageReason.MANUAL_REQUEST, now_s=now_s)
                else:
                    decision = self.gate.engage(health=health, device_ok=device_ok, now_s=now_s)
            else:
                decision = self.gate.evaluate(
                    health=health, emergency_pressed=False, device_ok=device_ok, now_s=now_s
                )

        action: ControlAction | None = None
        if decision.should_actuate:
            if policy is None:
                # Engaged with nothing to drive it. Refusing is honest; writing neutral at
                # full permission would look like a working AI that has stalled.
                _log.error("AI is engaged but no policy was supplied to the session")
                self.gate.disengage(DisengageReason.MANUAL_REQUEST, now_s=now_s)
                decision = self.gate.evaluate(
                    health=health, device_ok=device_ok, now_s=now_s
                )
            else:
                action = policy()
                self.actuating_frames += 1

        written = self.gate.command(decision, action or ControlAction(), dt_s)
        if not self._write(written):
            # The write failed, so the gate has closed behind this frame's back. Report what
            # is actually true now rather than the permission that existed when the
            # decision was made: a log that says the AI was driving after the device died
            # is exactly the kind of record that makes a failure hard to diagnose.
            decision = self.gate.evaluate(
                health=health, device_ok=device_ok_of(self.device), now_s=now_s
            )

        return StepReport(
            decision=decision,
            written=written,
            requested=action is not None,
            engaged_before=engaged_before,
            engaged_after=self.gate.engaged,
        )

    # ------------------------------------------------------------------ internals

    def _emergency_pressed(self) -> bool:
        """Whether any configured kill key is held, read before anything may actuate."""
        return any(self.keyboard.is_pressed(key) for key in self.settings.emergency_keys)

    def _apply_pending_toggle(self, *, health: TelemetryHealth, device_ok: bool) -> GateDecision:
        """Act on a queued toggle, or pass the current frame's health through unchanged."""
        if not self._toggle_requested:
            return self.gate.evaluate(
                health=health, device_ok=device_ok
            )
        self._toggle_requested = False
        if self.gate.engaged:
            return self.gate.disengage(DisengageReason.MANUAL_REQUEST)
        return self.gate.engage(health=health, device_ok=device_ok)

    def _write(self, action: ControlAction) -> bool:
        """Write to the device, treating a failure as a device error for the gate.

        A device that raises is the one failure the caller cannot see, because the exception
        would otherwise unwind the whole control loop and stop the frames entirely. Catching
        it here and letting the gate see ``ok is False`` keeps the car stopping through the
        same rules as everything else.

        Returns:
            Whether the command reached the device.
        """
        try:
            self.device.write(action)
            return True
        except Exception as exc:
            _log.error("output device write failed: %s", exc)
            setattr(self.device, "ok", False)
            self.gate.disengage(DisengageReason.DEVICE_ERROR)
            # One more attempt at neutral, best effort: if the device has recovered in the
            # same frame the car is still released.
            try:
                self.device.write(self.gate.release())
            except Exception:
                pass
            return False


def device_ok_of(device: DeviceWriter) -> bool:
    """A device's health, tolerating one that does not expose ``ok``."""
    return bool(getattr(device, "ok", True))


def _manual_from(settings: ControlSettings) -> ManualController:
    """Build the manual mapper from the keyboard section, or defaults if absent."""
    keyboard = getattr(settings, "keyboard", None)
    if keyboard is None:
        return ManualController()
    return ManualController(
        steer_left_keys=tuple(keyboard.steer_left_keys),
        steer_right_keys=tuple(keyboard.steer_right_keys),
        throttle_keys=tuple(keyboard.throttle_keys),
        brake_keys=tuple(keyboard.brake_keys),
        ramp_per_s=keyboard.ramp_per_s,
        return_rate_per_s=keyboard.return_rate_per_s,
    )
