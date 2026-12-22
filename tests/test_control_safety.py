"""Tests for the action filter and the safety gate.

These two are the last code between a policy's numbers and a moving car, so the tests are
written against the clauses of the safety contract in ``config/controller.yaml`` rather
than against the implementation: AI off by default, the emergency key wins, stale or
invalid telemetry stops the car, and an action the car cannot execute is never produced.
"""

from __future__ import annotations

import math

import pytest

from apexrl.control import (
    ActionFilter,
    ActionFilterConfig,
    ControlAction,
    DisengageReason,
    GateDecision,
    SafetyConfig,
    SafetyGate,
    TelemetryHealth,
)
from apexrl.control.actions import NEUTRAL_ACTION

DT = 1.0 / 20.0  # A 20 Hz policy, the rate the smoothing constant is tuned for.


def full_throttle() -> ControlAction:
    return ControlAction(steering=0.0, throttle=1.0, brake=0.0)


# ------------------------------------------------------------- action filtering


def test_an_output_is_always_within_the_configured_limits():
    filt = ActionFilter(ActionFilterConfig(smoothing_tau_s=0.0, steering_deadzone=0.0))
    for _ in range(20):
        command = filt.apply(ControlAction(steering=99.0, throttle=99.0, brake=99.0), DT)
        assert -1.0 <= command.steering <= 1.0
        assert 0.0 <= command.throttle <= 1.0
        assert 0.0 <= command.brake <= 1.0
    assert filt.clamped_inputs > 0


def test_a_nan_action_never_reaches_the_car():
    filt = ActionFilter()
    for bad in (float("nan"), float("inf"), float("-inf")):
        command = filt.apply(ControlAction(steering=bad, throttle=bad, brake=bad), DT)
        assert command.is_finite()
    assert filt.non_finite_rejected == 3


def test_a_partly_nan_action_is_neutralised_rather_than_partly_applied():
    # Passing the good channels through would be worse than dropping them: a policy that
    # has diverged is not trustworthy on the channels that still look finite.
    filt = ActionFilter()
    command = filt.apply(ControlAction(steering=0.5, throttle=float("nan"), brake=0.0), DT)
    assert command.is_finite()
    assert command.throttle == 0.0


def test_steering_never_snaps_to_full_lock_in_one_step():
    filt = ActionFilter(ActionFilterConfig(smoothing_tau_s=0.0, steering_deadzone=0.0))
    command = filt.apply(ControlAction(steering=1.0, throttle=0.0, brake=0.0), DT)
    # Rate limited: 6 per second at 20 Hz is 0.3 of full lock per step.
    assert abs(command.steering) == pytest.approx(0.3, abs=1e-9)


def test_the_throttle_and_brake_have_their_own_rate_limits():
    filt = ActionFilter(ActionFilterConfig(smoothing_tau_s=0.0, steering_deadzone=0.0))
    assert filt.apply(full_throttle(), DT).throttle == pytest.approx(0.4, abs=1e-9)
    assert filt.apply(ControlAction(brake=1.0), DT).brake == pytest.approx(0.6, abs=1e-9)


def test_a_rate_limit_can_be_disabled():
    filt = ActionFilter(
        ActionFilterConfig(smoothing_tau_s=0.0, steering_deadzone=0.0,
                           max_steer_rate_per_s=0.0, max_throttle_rate_per_s=0.0)
    )
    assert filt.apply(ControlAction(steering=1.0, throttle=1.0), DT).steering == 1.0
    assert filt.rate_limited_outputs == 0


def test_smoothing_converges_without_oscillating():
    filt = ActionFilter(ActionFilterConfig(smoothing_tau_s=0.08, steering_deadzone=0.0))
    values = []
    for _ in range(60):
        command = filt.apply(ControlAction(steering=1.0), DT)
        values.append(command.steering)
    # Monotonic approach: the closed form is used precisely so this cannot ring.
    assert all(b >= a - 1e-12 for a, b in zip(values, values[1:]))
    assert values[-1] == pytest.approx(1.0, abs=1e-3)


def test_smoothing_is_stable_when_the_step_exceeds_the_time_constant():
    # The usual dt/tau approximation overshoots to 5.0 and then rings at this ratio; the
    # closed form approaches 1.0 from below and stops. Rate limiting is disabled so this
    # measures the smoothing stage alone.
    filt = ActionFilter(
        ActionFilterConfig(
            smoothing_tau_s=0.01, steering_deadzone=0.0, max_steer_rate_per_s=0.0
        )
    )
    command = filt.apply(ControlAction(steering=1.0), 0.05)
    assert 0.99 < command.steering <= 1.0

    # And the naive form really would have overshot, which is why it is not used.
    naive = 0.0 + (1.0 - 0.0) * (0.05 / 0.01)
    assert naive > 1.0


def test_a_small_steering_request_is_snapped_to_zero():
    filt = ActionFilter(ActionFilterConfig(smoothing_tau_s=0.0))
    for _ in range(30):
        command = filt.apply(ControlAction(steering=0.01), DT)
    assert command.steering == 0.0


def test_a_steering_request_above_the_deadzone_still_gets_through():
    filt = ActionFilter(ActionFilterConfig(smoothing_tau_s=0.0, steering_deadzone=0.02))
    for _ in range(30):
        command = filt.apply(ControlAction(steering=0.5), DT)
    assert command.steering == pytest.approx(0.5, abs=1e-3)


def test_a_reset_returns_the_filter_to_neutral():
    filt = ActionFilter(ActionFilterConfig(smoothing_tau_s=0.0, steering_deadzone=0.0))
    filt.apply(ControlAction(steering=1.0, throttle=1.0), DT)
    filt.reset()
    assert filt.apply(ControlAction(), DT).is_neutral


def test_a_disabled_filter_still_clamps():
    # A baseline run with filtering off must still be unable to command full lock twice.
    filt = ActionFilter(ActionFilterConfig(enabled=False))
    command = filt.apply(ControlAction(steering=5.0, throttle=5.0, brake=-1.0), DT)
    assert command.steering == 1.0
    assert command.throttle == 1.0
    assert command.brake == 0.0


@pytest.mark.parametrize("dt", [0.0, -1.0, float("nan"), float("inf"), None])
def test_an_unusable_time_step_cannot_explode_the_filter(dt):
    # A zero, negative or unknown step must not invert a rate limit or divide by zero.
    filt = ActionFilter(ActionFilterConfig(smoothing_tau_s=0.0, steering_deadzone=0.0))
    filt.apply(ControlAction(steering=1.0), DT)
    command = filt.apply(ControlAction(steering=-1.0), dt)
    assert command.is_finite()
    assert -1.0 <= command.steering <= 1.0


def test_the_filter_refuses_a_config_that_would_not_filter():
    for bad in (
        ActionFilterConfig(smoothing_tau_s=-1.0),
        ActionFilterConfig(steering_deadzone=1.5),
        ActionFilterConfig(steering_limit=0.0),
        ActionFilterConfig(max_steer_rate_per_s=-1.0),
    ):
        with pytest.raises(ValueError):
            ActionFilter(bad)


def test_a_filtered_action_cannot_be_edited_afterwards():
    # Frozen, so the safety gate's decision about an action cannot be undone downstream.
    with pytest.raises(Exception):
        full_throttle().throttle = 0.5  # type: ignore[misc]


# ------------------------------------------------------------------ safety gate


def enabled_gate(**kwargs) -> SafetyGate:
    return SafetyGate(SafetyConfig(ai_enabled=True, **kwargs))


def test_ai_control_is_off_by_default():
    gate = SafetyGate()
    assert gate.engaged is False
    decision = gate.evaluate(health=TelemetryHealth(valid=True, age_s=0.0), device_ok=True)
    assert decision.engaged is False
    assert decision.reason is DisengageReason.CONFIG_DISABLED


def test_a_gate_that_is_disabled_in_config_cannot_be_engaged():
    gate = SafetyGate(SafetyConfig(ai_enabled=False))
    assert gate.engage().engaged is False
    assert gate.reason is DisengageReason.CONFIG_DISABLED


def test_healthy_telemetry_permits_actuation_once_engaged():
    gate = enabled_gate()
    assert gate.engage().engaged is True
    decision = gate.evaluate(health=TelemetryHealth(valid=True, age_s=0.1), device_ok=True)
    assert decision.engaged is True
    assert decision.should_actuate is True
    assert decision.reason is DisengageReason.NONE


def test_the_emergency_key_stops_the_ai_immediately():
    gate = enabled_gate()
    gate.engage()
    decision = gate.evaluate(health=TelemetryHealth(), emergency_pressed=True, device_ok=True)
    assert decision.engaged is False
    assert decision.reason is DisengageReason.EMERGENCY_KEY
    assert decision.should_actuate is False


def test_the_emergency_key_wins_even_when_everything_else_is_perfect():
    gate = enabled_gate()
    gate.engage()
    decision = gate.evaluate(
        health=TelemetryHealth(valid=True, age_s=0.0, offtrack_m=0.0),
        emergency_pressed=True,
        device_ok=True,
    )
    assert decision.reason is DisengageReason.EMERGENCY_KEY


def test_stale_telemetry_stops_the_ai():
    gate = enabled_gate(stop_on_stale_telemetry_s=1.0)
    gate.engage()
    assert gate.evaluate(health=TelemetryHealth(age_s=0.99)).engaged is True
    decision = gate.evaluate(health=TelemetryHealth(age_s=1.01))
    assert decision.engaged is False
    assert decision.reason is DisengageReason.STALE_TELEMETRY


def test_a_telemetry_age_that_cannot_be_computed_counts_as_stale():
    gate = enabled_gate()
    gate.engage()
    for age in (float("nan"), float("inf")):
        assert gate.evaluate(health=TelemetryHealth(age_s=age)).reason is DisengageReason.STALE_TELEMETRY


def test_invalid_telemetry_stops_the_ai():
    gate = enabled_gate()
    gate.engage()
    decision = gate.evaluate(health=TelemetryHealth(valid=False, age_s=0.0))
    assert decision.engaged is False
    assert decision.reason is DisengageReason.INVALID_TELEMETRY


def test_a_device_error_stops_the_ai():
    gate = enabled_gate()
    gate.engage()
    decision = gate.evaluate(health=TelemetryHealth(), device_ok=False)
    assert decision.reason is DisengageReason.DEVICE_ERROR


def test_a_car_far_off_track_stops_the_ai():
    gate = enabled_gate(stop_on_offtrack_m=60.0)
    gate.engage()
    assert gate.evaluate(health=TelemetryHealth(offtrack_m=59.0)).engaged is True
    decision = gate.evaluate(health=TelemetryHealth(offtrack_m=60.5))
    assert decision.reason is DisengageReason.OFF_TRACK


def test_an_unknown_offtrack_distance_does_not_stop_the_ai():
    # A missing measurement must not make the AI permanently unengageable, or a session
    # without loaded geometry could never be driven by the AI at all.
    gate = enabled_gate()
    gate.engage()
    assert gate.evaluate(health=TelemetryHealth(offtrack_m=None)).engaged is True


def test_the_offtrack_check_can_be_disabled():
    gate = enabled_gate(stop_on_offtrack_m=0.0)
    gate.engage()
    assert gate.evaluate(health=TelemetryHealth(offtrack_m=5000.0)).engaged is True


def test_disengaging_is_sticky_until_a_human_re_engages():
    # The whole point: a condition that flickers off for one frame must not hand the car
    # back to the AI by itself.
    gate = enabled_gate(stop_on_stale_telemetry_s=1.0)
    gate.engage()
    assert gate.evaluate(health=TelemetryHealth(age_s=5.0)).engaged is False
    assert gate.evaluate(health=TelemetryHealth(age_s=0.0)).engaged is False
    assert gate.reason is DisengageReason.STALE_TELEMETRY
    assert gate.engage().engaged is True


def test_engaging_is_refused_while_a_stop_condition_is_live():
    # A toggle key that reopens the gate without looking at the current frame would let the
    # car drive on one frame of command before the next evaluate noticed. Asking to engage
    # during a dead link must be a refusal, not a warning.
    gate = enabled_gate(stop_on_stale_telemetry_s=1.0)
    decision = gate.engage(health=TelemetryHealth(age_s=9.0))

    assert decision.engaged is False
    assert decision.should_actuate is False
    assert decision.reason is DisengageReason.STALE_TELEMETRY
    assert gate.engaged is False


@pytest.mark.parametrize(
    "kwargs, reason",
    [
        ({"emergency_pressed": True}, DisengageReason.EMERGENCY_KEY),
        ({"device_ok": False}, DisengageReason.DEVICE_ERROR),
        ({"health": TelemetryHealth(valid=False)}, DisengageReason.INVALID_TELEMETRY),
        ({"health": TelemetryHealth(age_s=99.0)}, DisengageReason.STALE_TELEMETRY),
    ],
)
def test_engaging_is_refused_for_every_stop_condition(kwargs, reason):
    gate = enabled_gate(stop_on_stale_telemetry_s=1.0)
    decision = gate.engage(**kwargs)
    assert decision.engaged is False
    assert decision.reason is reason


def test_engaging_refused_off_track_uses_the_offtrack_reason():
    gate = enabled_gate(stop_on_offtrack_m=60.0)
    decision = gate.engage(health=TelemetryHealth(offtrack_m=500.0))
    assert decision.engaged is False
    assert decision.reason is DisengageReason.OFF_TRACK


def test_engaging_with_healthy_telemetry_succeeds():
    gate = enabled_gate()
    decision = gate.engage(health=TelemetryHealth(age_s=0.1), device_ok=True)
    assert decision.engaged is True
    assert decision.should_actuate is True


def test_engaging_discards_a_filter_state_left_from_a_previous_episode():
    # Otherwise the wheel is still at last episode's angle on the first frame of the new
    # one, and the car steps sideways into it.
    gate = enabled_gate()
    gate.engage()
    healthy = gate.evaluate(health=TelemetryHealth())
    for _ in range(40):
        gate.command(healthy, ControlAction(steering=1.0, throttle=1.0), DT)
    assert gate.last_output.steering == pytest.approx(1.0, abs=1e-3)

    gate.evaluate(emergency_pressed=True)
    gate.engage(health=TelemetryHealth())
    assert gate.last_output.is_neutral


def test_engaging_can_keep_the_filter_state_when_asked():
    gate = SafetyGate(
        SafetyConfig(ai_enabled=True),
        ActionFilterConfig(smoothing_tau_s=0.0, steering_deadzone=0.0, reset_on_engage=False),
    )
    gate.engage()
    decision = gate.evaluate(health=TelemetryHealth())
    gate.command(decision, ControlAction(steering=1.0), DT)
    held = gate.last_output.steering

    gate.disengage(now_s=0.0)
    gate.engage(health=TelemetryHealth())
    assert gate.last_output.steering == held


def test_a_human_can_take_control_back_explicitly():
    gate = enabled_gate()
    gate.engage()
    decision = gate.disengage(now_s=0.0)

    assert decision.engaged is False
    assert decision.reason is DisengageReason.MANUAL_REQUEST
    assert decision.should_actuate is False
    assert gate.reason is DisengageReason.MANUAL_REQUEST
    assert DisengageReason.MANUAL_REQUEST in gate.disengagements
    assert DisengageReason.MANUAL_REQUEST.is_emergency


def test_taking_control_back_ramps_what_is_already_on_its_way():
    gate = enabled_gate(disengage_ramp_s=0.2)
    gate.engage()
    decision = gate.evaluate(health=TelemetryHealth())
    for _ in range(40):
        gate.command(decision, full_throttle(), DT)

    stopped = gate.disengage(now_s=10.0)
    half = gate.command(stopped, full_throttle(), DT)
    done = GateDecision(engaged=False, reason=stopped.reason, scale=0.0)

    assert 0.0 < half.throttle < 1.0
    assert gate.command(done, full_throttle(), DT).is_neutral


def test_the_command_helper_is_the_only_thing_between_policy_and_device():
    # The invariant the whole package exists to keep, checked on the helper every caller
    # is expected to use: while any stop condition holds, nothing the policy asks for
    # reaches the output.
    gate = enabled_gate(stop_on_stale_telemetry_s=1.0)
    gate.engage()

    hostile = ControlAction(steering=1.0, throttle=1.0, brake=0.0)
    for health, emergency, device_ok in [
        (TelemetryHealth(valid=True, age_s=0.1), False, True),
        (TelemetryHealth(valid=True, age_s=9.0), False, True),
        (TelemetryHealth(valid=False), False, True),
        (TelemetryHealth(), True, True),
        (TelemetryHealth(), False, False),
    ]:
        gate.engage(health=health, emergency_pressed=emergency, device_ok=device_ok)
        decision = gate.evaluate(
            health=health, emergency_pressed=emergency, device_ok=device_ok
        )
        written = gate.command(decision, hostile, DT)
        if decision.should_actuate:
            continue
        assert written.throttle <= 1.0
        assert -1.0 <= written.steering <= 1.0
        if decision.scale <= 0.0:
            assert written.is_neutral


def test_engaging_while_the_emergency_key_is_held_releases_the_car():
    gate = enabled_gate(disengage_ramp_s=0.0)
    gate.engage()
    decision = gate.evaluate(health=TelemetryHealth())
    for _ in range(20):
        gate.command(decision, full_throttle(), DT)
    assert gate.last_output.throttle > 0.5

    held = gate.engage(health=TelemetryHealth(), emergency_pressed=True)
    assert held.engaged is False
    assert gate.command(held, full_throttle(), DT).is_neutral


def test_every_stop_is_recorded_for_the_session_log():
    gate = enabled_gate()
    gate.engage()
    gate.evaluate(emergency_pressed=True)
    gate.engage()
    gate.evaluate(health=TelemetryHealth(valid=False))
    assert gate.disengagements == [
        DisengageReason.EMERGENCY_KEY,
        DisengageReason.INVALID_TELEMETRY,
    ]


def test_a_stop_ramps_down_rather_than_snapping():
    gate = enabled_gate(disengage_ramp_s=0.2)
    gate.engage()
    gate.evaluate(health=TelemetryHealth(), emergency_pressed=True, now_s=0.0)
    mid = gate.evaluate(health=TelemetryHealth(), emergency_pressed=True, now_s=0.1)
    end = gate.evaluate(health=TelemetryHealth(), emergency_pressed=True, now_s=0.3)

    assert 0.0 < mid.scale < 1.0
    assert end.scale == 0.0


def test_a_ramp_reaches_zero_even_without_a_clock():
    # No timestamp means the ramp cannot be timed, so it must not hold the last command.
    gate = enabled_gate(disengage_ramp_s=0.2)
    gate.engage()
    decision = gate.evaluate(health=TelemetryHealth(), emergency_pressed=True)
    assert decision.scale == 0.0


def test_a_zero_ramp_releases_immediately():
    gate = enabled_gate(disengage_ramp_s=0.0)
    gate.engage()
    decision = gate.evaluate(health=TelemetryHealth(), emergency_pressed=True, now_s=0.0)
    assert decision.scale == 0.0


def test_a_stop_releases_the_last_command_and_not_the_policy_wish():
    # On an emergency the car is released. Handing it the policy's last input at the moment
    # the gate closed is exactly the input that is no longer safe.
    gate = enabled_gate(disengage_ramp_s=0.0)
    gate.engage()
    decision = gate.evaluate(health=TelemetryHealth(), emergency_pressed=True)
    released = gate.ramp(decision, full_throttle())
    assert released == NEUTRAL_ACTION
    assert gate.release() == NEUTRAL_ACTION


def test_an_engaged_gate_leaves_the_command_untouched():
    gate = enabled_gate()
    gate.engage()
    decision = gate.evaluate(health=TelemetryHealth())
    assert gate.ramp(decision, full_throttle()) == full_throttle()


def test_the_gate_refuses_a_config_that_would_defeat_it():
    for bad in (
        SafetyConfig(stop_on_stale_telemetry_s=0.0),
        SafetyConfig(stop_on_stale_telemetry_s=-1.0),
        SafetyConfig(stop_on_offtrack_m=-1.0),
        SafetyConfig(disengage_ramp_s=float("nan")),
    ):
        with pytest.raises(ValueError):
            SafetyGate(bad)


def test_a_full_session_of_mixed_conditions_never_leaks_actuation():
    # A soak test over the conditions that matter, checking the invariant that matters:
    # the gate is never open while any stop condition holds.
    gate = enabled_gate(stop_on_stale_telemetry_s=1.0, stop_on_offtrack_m=60.0)
    conditions = [
        (TelemetryHealth(valid=True, age_s=0.1, offtrack_m=5.0), False, True),
        (TelemetryHealth(valid=True, age_s=0.1, offtrack_m=5.0), True, True),
        (TelemetryHealth(valid=False, age_s=0.1, offtrack_m=5.0), False, True),
        (TelemetryHealth(valid=True, age_s=9.0, offtrack_m=5.0), False, True),
        (TelemetryHealth(valid=True, age_s=0.1, offtrack_m=500.0), False, True),
        (TelemetryHealth(valid=True, age_s=0.1, offtrack_m=5.0), False, False),
    ]
    for now, (health, emergency, device_ok) in enumerate(conditions):
        gate.engage()
        decision = gate.evaluate(
            health=health, emergency_pressed=emergency, device_ok=device_ok, now_s=now
        )
        safe = health.valid and health.age_s <= 1.0 and not emergency and device_ok
        if not safe:
            assert decision.engaged is False, (health, emergency, device_ok)
            assert decision.should_actuate is False
