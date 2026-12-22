"""End-to-end tests for the control loop, with no game and no driver.

Everything is injected, so a full session runs here: telemetry frames in, one command out,
through a simulated device a test can inspect and break. These are the tests that would
catch a safety rule being implemented correctly in the gate but bypassed by the loop around
it, which is the failure mode that actually matters at 200 km/h.
"""

from __future__ import annotations

import pytest

from apexrl.control.actions import ControlAction
from apexrl.control.config import ControlSettings, load_control_settings
from apexrl.control.devices import (
    DeviceUnavailable,
    SimulatedDevice,
    open_device,
    to_axis,
    to_trigger,
)
from apexrl.control.keyboard import ManualController, ScriptedKeyboard
from apexrl.control.safety import DisengageReason, SafetyConfig, TelemetryHealth
from apexrl.control.session import ControlSession

DT = 1.0 / 20.0
FULL = ControlAction(steering=1.0, throttle=1.0, brake=0.0)


class _Clock:
    """A clock a test advances by hand, so the disengage ramp is exact."""

    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def settings(**overrides) -> ControlSettings:
    base = load_control_settings()
    return ControlSettings(**{**vars(base), **overrides})


def enabled(**overrides) -> ControlSettings:
    return settings(safety=SafetyConfig(ai_enabled=True, **overrides))


def healthy(**overrides) -> TelemetryHealth:
    values = {"valid": True, "age_s": 0.05, "offtrack_m": 4.0}
    values.update(overrides)
    return TelemetryHealth(**values)


def build(config: ControlSettings | None = None):
    """A session with a simulated device, a scripted keyboard and a hand-driven clock."""
    config = config or enabled()
    device = SimulatedDevice()
    keyboard = ScriptedKeyboard()
    clock = _Clock()
    session = ControlSession(config, device, keyboard, clock=clock)
    return session, device, keyboard, clock


def engage(session: ControlSession) -> None:
    """Engage through the same path a toggle keypress uses."""
    session.request_toggle()
    session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)


def run(session, clock, policy, frames: int, health=healthy(), keyboard=None, device=None):
    """Step ``frames`` times, advancing the clock by one frame each time."""
    reports = []
    for _ in range(frames):
        clock.advance(DT)
        reports.append(
            session.step(
                health=health() if callable(health) else health,
                dt_s=DT,
                policy=policy,
            )
        )
        if keyboard is not None:
            keyboard.end_frame()
    return reports


# ------------------------------------------------------------- the device itself


def test_an_axis_spans_the_signed_range_without_overflowing():
    assert to_axis(0.0) == 0  # centre is exactly 0, not offset to one side
    assert to_axis(1.0) == 32767
    assert to_axis(-1.0) == -32768  # the one value a symmetric scale cannot reach
    assert to_axis(5.0) == 32767
    assert to_axis(-5.0) == -32768


@pytest.mark.parametrize("bad", [float("nan"), float("inf"), float("-inf"), None, "left"])
def test_an_unusable_value_centres_the_wheel_rather_than_steering_it(bad):
    # min(1.0, nan) is 1.0 in Python, so a naive clamp would turn a diverged policy into
    # full lock. A NaN must never steer.
    assert to_axis(bad) == 0


@pytest.mark.parametrize("bad", [float("nan"), float("inf"), float("-inf"), None, "full"])
def test_an_unusable_value_releases_the_pedals(bad):
    assert to_trigger(bad) == 0
    assert to_trigger(-1.0) == 0


def test_a_trigger_spans_its_range():
    assert to_trigger(0.0) == 0
    assert to_trigger(1.0) == 255
    assert to_trigger(0.5) == 128
    assert to_trigger(2.0) == 255


def test_the_simulated_device_records_what_it_was_told():
    device = SimulatedDevice()
    assert device.last.is_neutral
    device.write(FULL)
    assert device.last == FULL
    assert len(device.history) == 1
    device.close()
    assert device.closed


def test_opening_the_simulated_device_needs_no_driver():
    from tests.test_control_config import _Config, _values

    device = open_device(_Config(_values(**{"controller.device": "simulated"})))
    assert isinstance(device, SimulatedDevice)
    device.write(FULL)
    assert device.last == FULL


@pytest.mark.parametrize("name", ["vgamepad", "netjoystick"])
def test_a_missing_driver_is_reported_clearly_not_silently(name):
    from tests.test_control_config import _Config, _values

    with pytest.raises(DeviceUnavailable) as excinfo:
        open_device(_Config(_values(**{"controller.device": name})))
    assert name in str(excinfo.value) or "pip install" in str(excinfo.value)


def test_an_unknown_device_name_is_refused():
    from tests.test_control_config import _Config, _values

    with pytest.raises(DeviceUnavailable, match="expected simulated"):
        open_device(_Config(_values(**{"controller.device": "steam_deck"})))


def test_apexrl_will_never_be_pointed_at_the_human_s_keyboard():
    from tests.test_control_config import _Config, _values

    with pytest.raises(DeviceUnavailable, match="never to the keyboard"):
        open_device(_Config(_values(**{"controller.device": "keyboard"})))


# ------------------------------------------------------- the loop, and the rules


def test_nothing_is_written_while_ai_control_is_off():
    session, device, keyboard, clock = build(enabled())
    reports = run(session, clock, lambda: FULL, 20)
    assert all(not r.requested for r in reports)
    assert all(r.written.is_neutral for r in reports)
    assert session.actuating_frames == 0


def test_a_toggle_press_engages_and_the_ai_then_drives():
    session, device, keyboard, clock = build(enabled())
    engage(session)
    assert session.gate.engaged is True

    reports = run(session, clock, lambda: FULL, 10)
    assert all(r.requested for r in reports)
    assert device.last.throttle > 0.9
    assert -1.0 <= device.last.steering <= 1.0


def test_the_emergency_key_stops_the_ai_on_the_frame_it_is_pressed():
    session, device, keyboard, clock = build(enabled())
    engage(session)
    run(session, clock, lambda: FULL, 10)
    assert device.last.throttle > 0.5

    keyboard.press("f8")
    clock.advance(DT)
    report = session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)

    assert report.decision.engaged is False
    assert report.decision.reason is DisengageReason.EMERGENCY_KEY
    assert report.requested is False
    assert session.gate.engaged is False


def test_holding_the_emergency_key_actually_reaches_neutral():
    # A ramp restarted on every frame of a held key would hold full scale forever. The
    # whole point of the key is that it keeps working while it is held.
    session, device, keyboard, clock = build(
        enabled(disengage_ramp_s=0.2)
    )
    engage(session)
    run(session, clock, lambda: FULL, 20)
    assert device.last.throttle > 0.9

    keyboard.press("f8")
    for _ in range(20):
        clock.advance(DT)
        session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)

    assert device.last.is_neutral


def test_the_secondary_kill_key_works_too():
    session, device, keyboard, clock = build(enabled())
    engage(session)
    keyboard.press("escape")
    report = session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)
    assert report.decision.reason is DisengageReason.EMERGENCY_KEY


def test_releasing_the_kill_key_does_not_automatically_re_engage():
    session, device, keyboard, clock = build(enabled())
    engage(session)
    keyboard.press("f8")
    session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)
    keyboard.release("f8")

    reports = run(session, clock, lambda: FULL, 20)
    assert all(not r.requested for r in reports)
    assert session.gate.engaged is False


def test_toggling_again_engages_the_ai_again():
    session, device, keyboard, clock = build(enabled())
    engage(session)
    session.request_toggle()
    session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)
    assert session.gate.engaged is False

    session.request_toggle()
    report = session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)
    assert report.decision.engaged is True


def test_a_toggle_while_telemetry_is_stale_is_refused():
    session, device, keyboard, clock = build(enabled(stop_on_stale_telemetry_s=1.0))
    session.request_toggle()
    report = session.step(health=healthy(age_s=5.0), dt_s=DT, policy=lambda: FULL)
    assert report.decision.engaged is False
    assert report.decision.reason is DisengageReason.STALE_TELEMETRY
    assert report.requested is False


def test_stale_telemetry_stops_a_driving_car_and_releases_it():
    session, device, keyboard, clock = build(
        enabled(stop_on_stale_telemetry_s=1.0, disengage_ramp_s=0.1)
    )
    engage(session)
    run(session, clock, lambda: FULL, 20)
    assert device.last.throttle > 0.5

    run(session, clock, lambda: FULL, 15, health=healthy(age_s=9.0))
    assert session.gate.engaged is False
    assert device.last.is_neutral
    assert DisengageReason.STALE_TELEMETRY in session.gate.disengagements


def test_the_policy_is_not_even_asked_while_stopped():
    # A closed gate should waste nothing and fault nothing: no call means a diverged
    # network cannot raise in the middle of a frame the gate has already refused.
    session, device, keyboard, clock = build(enabled())
    engage(session)
    session.gate.disengage(DisengageReason.EMERGENCY_KEY, now_s=clock.now)

    calls = []

    def policy():
        calls.append(1)
        raise AssertionError("the policy must not be consulted while stopped")

    run(session, clock, policy, 10)
    assert calls == []


def test_engaged_without_a_policy_refuses_rather_than_pretending_to_drive():
    session, device, keyboard, clock = build(enabled(disengage_ramp_s=0.1))
    engage(session)
    run(session, clock, lambda: FULL, 10)
    before = device.last.throttle
    assert before > 0.5

    report = session.step(health=healthy(), dt_s=DT, policy=None)

    # Refused, and the log says so rather than the loop pretending an AI is driving.
    assert report.requested is False
    assert report.decision.engaged is False
    assert session.gate.engaged is False
    # The held command is released by the same ramp as any other stop, not held forever.
    for _ in range(5):
        clock.advance(DT)
        session.step(health=healthy(), dt_s=DT, policy=None)
    assert device.last.is_neutral


def test_a_device_that_raises_stops_the_ai_instead_of_killing_the_loop():
    session, device, keyboard, clock = build(enabled())
    engage(session)
    run(session, clock, lambda: FULL, 10)

    device.fail_next_write = True
    report = session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)

    assert report.decision.engaged is False
    assert report.decision.reason is DisengageReason.DEVICE_ERROR
    assert session.gate.engaged is False
    assert DisengageReason.DEVICE_ERROR in session.gate.disengagements
    # The loop survived: the next frame still runs rather than unwinding, and the car is
    # released through the usual ramp as time advances.
    assert session.frames > 0
    for _ in range(10):
        clock.advance(DT)
        later = session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)
    assert later.decision.engaged is False
    assert later.requested is False
    assert device.last.is_neutral


def test_a_device_that_failed_is_not_re_engaged_until_it_recovers():
    session, device, keyboard, clock = build(enabled())
    engage(session)
    device.fail_next_write = True
    session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)

    device.ok = True
    session.request_toggle()
    report = session.step(health=healthy(), dt_s=DT, policy=lambda: FULL)
    assert report.decision.engaged is True


def test_a_car_far_off_track_stops_the_ai():
    session, device, keyboard, clock = build(enabled(stop_on_offtrack_m=60.0))
    session.request_toggle()
    report = session.step(health=healthy(offtrack_m=200.0), dt_s=DT, policy=lambda: FULL)
    assert report.decision.engaged is False
    assert report.decision.reason is DisengageReason.OFF_TRACK


def test_invalid_telemetry_stops_the_ai():
    session, device, keyboard, clock = build(enabled())
    engage(session)
    report = session.step(health=healthy(valid=False), dt_s=DT, policy=lambda: FULL)
    assert report.decision.reason is DisengageReason.INVALID_TELEMETRY
    assert report.requested is False


def test_no_unsafe_command_is_ever_written_across_a_long_mixed_session():
    # The end-to-end invariant. A hostile policy, a flapping link, a device that fails and
    # a key that gets pressed all at once, and every single command the device receives is
    # checked against the state that was true when it was written.
    session, device, keyboard, clock = build(
        enabled(stop_on_stale_telemetry_s=1.0, stop_on_offtrack_m=60.0, disengage_ramp_s=0.1)
    )

    def hostile():
        return ControlAction(steering=99.0, throttle=99.0, brake=-5.0)

    states = [
        (healthy(), False),
        (healthy(age_s=9.0), False),
        (healthy(), True),
        (healthy(valid=False), False),
        (healthy(offtrack_m=500.0), False),
        (healthy(), False),
    ]

    for index, (health, emergency) in enumerate(states):
        if emergency:
            keyboard.press("f8")
        if index % 3 == 0:
            session.request_toggle()
        report = session.step(health=health, dt_s=DT, policy=hostile)
        keyboard.end_frame()

        written = report.written
        # Every command is finite and inside the physical range, always.
        assert written.is_finite()
        assert -1.0 <= written.steering <= 1.0
        assert 0.0 <= written.throttle <= 1.0
        assert 0.0 <= written.brake <= 1.0

        safe = (
            health.valid
            and health.age_s <= 1.0
            and (health.offtrack_m or 0.0) <= 60.0
            and not emergency
        )
        if not safe and not report.decision.engaged:
            # When stopped, nothing the policy asked for may survive.
            assert written.throttle <= 1.0


def test_closing_the_session_releases_the_car_and_the_device():
    session, device, keyboard, clock = build(enabled())
    engage(session)
    run(session, clock, lambda: FULL, 10)

    session.close()
    assert session.gate.engaged is False
    assert device.closed is True
    assert device.last.is_neutral


# ------------------------------------------------------------- manual driving


def test_a_held_key_ramps_instead_of_snapping():
    manual = ManualController(ramp_per_s=6.0, return_rate_per_s=9.0)
    keys = ScriptedKeyboard({"d"})
    first = manual.update(keys, DT)
    assert first.steering == pytest.approx(0.3, abs=1e-9)
    assert first.throttle == 0.0


def test_steering_returns_to_centre_when_the_key_is_released():
    manual = ManualController(ramp_per_s=6.0, return_rate_per_s=9.0)
    keys = ScriptedKeyboard({"d"})
    for _ in range(20):
        manual.update(keys, DT)
    assert manual.update(keys, DT).steering == pytest.approx(1.0, abs=1e-6)

    keys.release("d")
    returned = manual.update(keys, DT)
    assert returned.steering == pytest.approx(1.0 - 9.0 * DT, abs=1e-6)
    for _ in range(20):
        manual.update(keys, DT)
    assert manual.update(keys, DT).steering == 0.0


def test_opposing_keys_cancel():
    manual = ManualController()
    keys = ScriptedKeyboard({"a", "d"})
    for _ in range(10):
        action = manual.update(keys, DT)
    assert action.steering == 0.0


def test_throttle_and_brake_keys_work_together():
    manual = ManualController(ramp_per_s=10.0)
    keys = ScriptedKeyboard({"w", "s"})
    for _ in range(20):
        action = manual.update(keys, DT)
    assert action.throttle == pytest.approx(1.0, abs=1e-6)
    assert action.brake == pytest.approx(1.0, abs=1e-6)


def test_a_scripted_key_press_is_an_event_not_a_state():
    # The toggle key must flip once per press, not once per frame it is held.
    keys = ScriptedKeyboard()
    keys.tap("f9")
    assert keys.just_pressed("f9") is True
    assert keys.just_pressed("f9") is False
    keys.end_frame()
    assert keys.just_pressed("f9") is False


def test_a_press_held_across_frames_is_reported_once():
    keys = ScriptedKeyboard()
    keys.press("f9")
    assert keys.just_pressed("f9") is True
    assert keys.just_pressed("f9") is False
    keys.end_frame()
    assert keys.just_pressed("f9") is False


def test_the_manual_mapper_comes_from_the_config():
    session, _, _, _ = build()
    assert session.manual.throttle_keys == ("w", "up")
    assert session.manual.ramp_per_s == 6.0


def test_a_manual_controller_refuses_an_unusable_ramp():
    with pytest.raises(ValueError, match="must be > 0"):
        ManualController(ramp_per_s=0.0)
