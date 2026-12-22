"""Actuating the car, and the safety gate that decides whether it may.

The order here is the order a command travels:

1. :mod:`~apexrl.control.actions` filters the policy's raw output into something a car
   can physically execute.
2. :mod:`~apexrl.control.safety` decides whether the AI is allowed to actuate at all, and
   whether the output should be ramped down instead of cut.
3. A device abstraction writes what survives both. The device is a
   :class:`DeviceWriter` protocol, deliberately narrow, so the filter and the gate are
   testable without a virtual gamepad driver and so a failure anywhere above cannot
   accidentally reach the human's own input device.

Nothing in this package drives the car on its own. It holds the rules; deciding when to
engage the AI is a human decision, and the master switch is off by default.

Typical wiring::

    from apexrl.control import SafetyGate, TelemetryHealth
    from apexrl.control.config import load_control_settings

    settings = load_control_settings()
    gate = SafetyGate(settings.safety, settings.filter)
    decision = gate.evaluate(
        health=TelemetryHealth(valid=frame.valid, age_s=clock() - last_update),
        emergency_pressed=keys.pressed("f8"),
        device_ok=pad.ok,
    )
    device.write(gate.command(decision, policy_action, dt))

The gate owns the action filter, so :meth:`~apexrl.control.SafetyGate.command` is the only
thing that needs to run between a policy and a device.
"""

from __future__ import annotations

from apexrl.control.actions import (
    NEUTRAL_ACTION,
    ActionFilter,
    ActionFilterConfig,
    ControlAction,
)
from apexrl.control.config import ControlSettings, KeyboardSettings, load_control_settings
from apexrl.control.devices import (
    DeviceUnavailable,
    DeviceWriter,
    SimulatedDevice,
    open_device,
    to_axis,
    to_trigger,
)
from apexrl.control.keyboard import (
    KeyboardSource,
    ManualController,
    PollingKeyboard,
    ScriptedKeyboard,
)
from apexrl.control.safety import (
    DisengageReason,
    GateDecision,
    SafetyConfig,
    SafetyGate,
    TelemetryHealth,
)
from apexrl.control.session import ControlSession, StepReport

__all__ = [
    "NEUTRAL_ACTION",
    "ActionFilter",
    "ActionFilterConfig",
    "ControlAction",
    "ControlSession",
    "ControlSettings",
    "DeviceUnavailable",
    "DeviceWriter",
    "DisengageReason",
    "GateDecision",
    "KeyboardSettings",
    "KeyboardSource",
    "ManualController",
    "PollingKeyboard",
    "SafetyConfig",
    "SafetyGate",
    "ScriptedKeyboard",
    "SimulatedDevice",
    "StepReport",
    "TelemetryHealth",
    "load_control_settings",
    "open_device",
    "to_axis",
    "to_trigger",
]
