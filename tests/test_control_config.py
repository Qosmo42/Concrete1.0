"""Tests for reading the controller settings from ``config/controller.yaml``.

The safety contract only means something if the code reads the numbers from the file, so
these tests load the real shipped config and check the values that matter, then check that
a config missing any of them fails rather than inheriting a default.
"""

from __future__ import annotations

import pytest

from apexrl.control.actions import ActionFilterConfig
from apexrl.control.config import load_control_settings
from apexrl.control.safety import SafetyConfig
from apexrl.utils.config import ConfigError, load_config


class _Config:
    def __init__(self, values: dict) -> None:
        self._values = values

    def get_path(self, dotted, default=None):
        return self._values.get(dotted, default)


def _values(**overrides) -> dict:
    """A complete controller section, as a flat dotted mapping.

    Complete on purpose: these tests check that one key is refused, and a fixture that
    quietly omits the others would test the wrong thing.
    """
    values = {
        "controller.device": "vgamepad",
        "controller.safety.ai_enabled": False,
        "controller.safety.emergency_key": "f8",
        "controller.safety.emergency_key_secondary": "escape",
        "controller.safety.stop_on_stale_telemetry_s": 1.0,
        "controller.safety.stop_on_invalid_telemetry": True,
        "controller.safety.stop_on_device_error": True,
        "controller.safety.stop_on_offtrack_m": 60.0,
        "controller.safety.disengage_ramp_s": 0.15,
        "controller.action_filter.enabled": True,
        "controller.action_filter.smoothing_tau_s": 0.08,
        "controller.action_filter.steering_deadzone": 0.02,
        "controller.action_filter.max_steer_rate_per_s": 6.0,
        "controller.action_filter.max_throttle_rate_per_s": 8.0,
        "controller.action_filter.max_brake_rate_per_s": 12.0,
        "controller.action_filter.steering_limit": 1.0,
        "controller.action_filter.throttle_limit": 1.0,
        "controller.action_filter.brake_limit": 1.0,
        "controller.action_filter.reject_non_finite": True,
        "controller.action_filter.reset_on_engage": True,
        "controller.keyboard.toggle_ai_key": "f9",
        "controller.keyboard.steer_left_keys": ["a", "left"],
        "controller.keyboard.steer_right_keys": ["d", "right"],
        "controller.keyboard.throttle_keys": ["w", "up"],
        "controller.keyboard.brake_keys": ["s", "down"],
        "controller.keyboard.keyboard_ramp_per_s": 6.0,
        "controller.keyboard.keyboard_return_rate_per_s": 9.0,
    }
    values.update(overrides)
    return values


def _shipped():
    # The controller section alone cannot be loaded: the config validator checks keys
    # that live in the telemetry bundle, so the full default bundle is what real callers
    # pass in.
    return load_config("default")


def test_the_shipped_config_loads():
    settings = load_control_settings()
    assert isinstance(settings.safety, SafetyConfig)
    assert isinstance(settings.filter, ActionFilterConfig)
    assert settings.device == "vgamepad"


def test_the_key_bindings_come_from_the_config():
    keyboard = load_control_settings(_shipped()).keyboard
    assert keyboard.toggle_ai_key == "f9"
    assert keyboard.steer_left_keys == ("a", "left")
    assert keyboard.steer_right_keys == ("d", "right")
    assert keyboard.throttle_keys == ("w", "up")
    assert keyboard.brake_keys == ("s", "down")
    assert keyboard.ramp_per_s == 6.0
    assert keyboard.return_rate_per_s == 9.0


def test_the_toggle_key_is_available_on_the_settings():
    settings = load_control_settings(_shipped())
    assert settings.toggle_ai_key == settings.keyboard.toggle_ai_key == "f9"


def test_a_configured_device_is_read():
    assert load_control_settings(_Config(_values(**{"controller.device": "simulated"}))).device == "simulated"


@pytest.mark.parametrize(
    "key, value, message",
    [
        ("controller.keyboard.steer_left_keys", [], "non-empty list"),
        ("controller.keyboard.steer_left_keys", "a", "non-empty list"),
        ("controller.keyboard.throttle_keys", ["w", 3], "unusable key name"),
        ("controller.keyboard.keyboard_ramp_per_s", 0.0, "ramp rates must be > 0"),
        ("controller.keyboard.keyboard_return_rate_per_s", -1.0, "ramp rates must be > 0"),
    ],
)
def test_unusable_keyboard_settings_fail_at_startup(key, value, message):
    with pytest.raises((ConfigError, ValueError), match=message):
        load_control_settings(_Config(_values(**{key: value})))


def test_ai_control_ships_off():
    # The single most important line in the file. If this ever inverts, the project has
    # changed from a supervised tool into something that drives unasked.
    assert _shipped().get_path("controller.safety.ai_enabled") is False
    assert load_control_settings(_shipped()).safety.ai_enabled is False


def test_the_emergency_keys_come_from_the_config():
    settings = load_control_settings(_shipped())
    assert settings.emergency_key == "f8"
    assert settings.emergency_key_secondary == "escape"
    assert settings.emergency_keys == ("f8", "escape")
    assert settings.toggle_ai_key == "f9"


def test_the_filter_constants_come_from_the_config():
    filt = load_control_settings(_shipped()).filter
    assert filt.enabled is True
    assert filt.smoothing_tau_s == 0.08
    assert filt.steering_deadzone == 0.02
    assert filt.max_steer_rate_per_s == 6.0
    assert filt.max_throttle_rate_per_s == 8.0
    assert filt.max_brake_rate_per_s == 12.0
    assert filt.reject_non_finite is True
    assert filt.reset_on_engage is True


def test_the_safety_constants_come_from_the_config():
    safety = load_control_settings(_shipped()).safety
    assert safety.stop_on_stale_telemetry_s == 1.0
    assert safety.stop_on_invalid_telemetry is True
    assert safety.stop_on_device_error is True
    assert safety.stop_on_offtrack_m == 60.0
    assert safety.disengage_ramp_s == 0.15


def test_a_change_to_the_file_changes_the_settings():
    settings = load_control_settings(
        _Config(
            _values(
                **{
                    "controller.safety.ai_enabled": True,
                    "controller.safety.emergency_key": "f7",
                    "controller.safety.stop_on_stale_telemetry_s": 0.5,
                    "controller.safety.stop_on_offtrack_m": 30.0,
                    "controller.safety.disengage_ramp_s": 0.0,
                }
            )
        )
    )
    assert settings.safety.ai_enabled is True
    assert settings.emergency_key == "f7"
    assert settings.safety.stop_on_stale_telemetry_s == 0.5
    assert settings.safety.stop_on_offtrack_m == 30.0
    assert settings.safety.disengage_ramp_s == 0.0


def test_a_missing_safety_field_fails_rather_than_defaulting():
    # Defaulting ai_enabled to False would leave the AI silently off forever; defaulting
    # it to True would let the car drive. Neither may be decided by an absent key.
    values = _values()
    del values["controller.safety.ai_enabled"]
    with pytest.raises(ConfigError, match="controller.safety.ai_enabled is missing"):
        load_control_settings(_Config(values))


def test_a_missing_filter_field_is_also_refused():
    # A filter that silently loses its rate limits is worse than no filter at all, because
    # the rest of the file still says the policy cannot command an impossible input.
    values = _values()
    del values["controller.action_filter.max_steer_rate_per_s"]
    with pytest.raises(ConfigError, match="max_steer_rate_per_s is missing"):
        load_control_settings(_Config(values))


@pytest.mark.parametrize(
    "key, value, message",
    [
        ("controller.safety.ai_enabled", "yes", "true or false"),
        ("controller.safety.stop_on_stale_telemetry_s", "fast", "must be a number"),
        ("controller.safety.stop_on_stale_telemetry_s", True, "must be a number"),
        ("controller.safety.emergency_key", "", "non-empty"),
        ("controller.safety.emergency_key", 8, "non-empty"),
        ("controller.safety.emergency_key", None, "missing"),
    ],
)
def test_an_unusable_value_fails_at_startup(key, value, message):
    with pytest.raises(ConfigError, match=message):
        load_control_settings(_Config(_values(**{key: value})))


@pytest.mark.parametrize(
    "key, value, message",
    [
        # A zero budget would stop the car on a single dropped packet.
        ("controller.safety.stop_on_stale_telemetry_s", 0.0, "stop_on_stale_telemetry_s"),
        ("controller.safety.stop_on_stale_telemetry_s", -1.0, "stop_on_stale_telemetry_s"),
        ("controller.safety.stop_on_offtrack_m", -1.0, "stop_on_offtrack_m"),
        ("controller.safety.disengage_ramp_s", -0.1, "disengage_ramp_s"),
        ("controller.action_filter.smoothing_tau_s", -0.1, "smoothing_tau_s"),
        ("controller.action_filter.steering_deadzone", 1.5, "steering_deadzone"),
        ("controller.action_filter.max_steer_rate_per_s", -1.0, "max_steer_rate_per_s"),
        ("controller.action_filter.steering_limit", 0.0, "steering_limit"),
    ],
)
def test_an_out_of_range_value_is_refused(key, value, message):
    with pytest.raises(ValueError, match=message):
        load_control_settings(_Config(_values(**{key: value})))
