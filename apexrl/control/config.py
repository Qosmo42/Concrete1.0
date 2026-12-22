"""Reading the control settings out of ``config/controller.yaml``.

The safety contract in that file is only real if the code reads the numbers from it, so
loading is deliberately strict. Every field is required rather than defaulted: a missing
``ai_enabled`` must fail loudly at startup instead of inheriting a default that happens to
be ``False`` and quietly leaving the AI off forever, or ``True`` and letting it drive.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol

from apexrl.control.actions import ActionFilterConfig
from apexrl.control.safety import SafetyConfig
from apexrl.utils.config import Config, ConfigError, load_config
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)


class _ConfigLike(Protocol):
    def get_path(self, dotted: str, default: Any = None) -> Any: ...


@dataclass(frozen=True)
class KeyboardSettings:
    """The keyboard IO section.

    Attributes:
        toggle_ai_key: Key that requests a change of AI engagement.
        steer_left_keys: Keys that steer left when held.
        steer_right_keys: Keys that steer right when held.
        throttle_keys: Keys that apply throttle when held.
        brake_keys: Keys that apply brake when held.
        ramp_per_s: How fast a held key moves its axis towards full.
        return_rate_per_s: How fast steering returns to centre when released.
    """

    toggle_ai_key: str
    steer_left_keys: tuple[str, ...]
    steer_right_keys: tuple[str, ...]
    throttle_keys: tuple[str, ...]
    brake_keys: tuple[str, ...]
    ramp_per_s: float
    return_rate_per_s: float


@dataclass(frozen=True)
class ControlSettings:
    """The controller section of the configuration.

    Attributes:
        device: Name of the output device to open.
        safety: Safety gate parameters.
        filter: Action filter parameters.
        keyboard: Key bindings and manual-driving ramps.
        emergency_key: Primary disengage key, as written in the config.
        emergency_key_secondary: Optional second disengage key.
        toggle_ai_key: Key that requests a change of AI engagement.
    """

    device: str
    safety: SafetyConfig
    filter: ActionFilterConfig
    keyboard: KeyboardSettings
    emergency_key: str
    emergency_key_secondary: str
    toggle_ai_key: str

    @property
    def emergency_keys(self) -> tuple[str, ...]:
        """Every key that disengages the AI, with empties removed."""
        return tuple(k for k in (self.emergency_key, self.emergency_key_secondary) if k)


def load_control_settings(config: _ConfigLike | None = None) -> ControlSettings:
    """Read ``controller`` from the configuration and validate it.

    Args:
        config: An already-loaded configuration. When omitted the full default bundle is
            loaded, because the project's config validator checks structural invariants
            across bundles and needs the telemetry keys alongside the controller ones.

    Returns:
        Validated control settings.

    Raises:
        ConfigError: If a controller key is missing or unusable.
        ValueError: If the values are present but outside the safe range.
    """
    if config is None:
        config = load_config("default")

    safety = SafetyConfig(
        ai_enabled=_bool(config, "controller.safety.ai_enabled"),
        stop_on_stale_telemetry_s=_float(config, "controller.safety.stop_on_stale_telemetry_s"),
        stop_on_invalid_telemetry=_bool(config, "controller.safety.stop_on_invalid_telemetry"),
        stop_on_device_error=_bool(config, "controller.safety.stop_on_device_error"),
        stop_on_offtrack_m=_float(config, "controller.safety.stop_on_offtrack_m"),
        disengage_ramp_s=_float(config, "controller.safety.disengage_ramp_s"),
    ).validated()

    action_filter = ActionFilterConfig(
        enabled=_bool(config, "controller.action_filter.enabled"),
        smoothing_tau_s=_float(config, "controller.action_filter.smoothing_tau_s"),
        steering_deadzone=_float(config, "controller.action_filter.steering_deadzone"),
        max_steer_rate_per_s=_float(config, "controller.action_filter.max_steer_rate_per_s"),
        max_throttle_rate_per_s=_float(config, "controller.action_filter.max_throttle_rate_per_s"),
        max_brake_rate_per_s=_float(config, "controller.action_filter.max_brake_rate_per_s"),
        steering_limit=_float(config, "controller.action_filter.steering_limit"),
        throttle_limit=_float(config, "controller.action_filter.throttle_limit"),
        brake_limit=_float(config, "controller.action_filter.brake_limit"),
        reject_non_finite=_bool(config, "controller.action_filter.reject_non_finite"),
        reset_on_engage=_bool(config, "controller.action_filter.reset_on_engage"),
    ).validated()

    keyboard = KeyboardSettings(
        toggle_ai_key=_str(config, "controller.keyboard.toggle_ai_key"),
        steer_left_keys=_keys(config, "controller.keyboard.steer_left_keys"),
        steer_right_keys=_keys(config, "controller.keyboard.steer_right_keys"),
        throttle_keys=_keys(config, "controller.keyboard.throttle_keys"),
        brake_keys=_keys(config, "controller.keyboard.brake_keys"),
        ramp_per_s=_float(config, "controller.keyboard.keyboard_ramp_per_s"),
        return_rate_per_s=_float(config, "controller.keyboard.keyboard_return_rate_per_s"),
    )
    if keyboard.ramp_per_s <= 0.0 or keyboard.return_rate_per_s <= 0.0:
        raise ValueError(
            "keyboard ramp rates must be > 0, got "
            f"{keyboard.ramp_per_s} and {keyboard.return_rate_per_s}"
        )

    return ControlSettings(
        device=_str(config, "controller.device"),
        safety=safety,
        filter=action_filter,
        keyboard=keyboard,
        emergency_key=_str(config, "controller.safety.emergency_key"),
        emergency_key_secondary=_str(config, "controller.safety.emergency_key_secondary"),
        toggle_ai_key=keyboard.toggle_ai_key,
    )


def _require(config: _ConfigLike, key: str) -> Any:
    value = config.get_path(key)
    if value is None:
        raise ConfigError(f"{key} is missing from the controller configuration")
    return value


def _bool(config: _ConfigLike, key: str) -> bool:
    value = _require(config, key)
    if not isinstance(value, bool):
        raise ConfigError(f"{key} must be true or false, got {value!r}")
    return value


def _float(config: _ConfigLike, key: str) -> float:
    value = _require(config, key)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ConfigError(f"{key} must be a number, got {value!r}")
    return float(value)


def _str(config: _ConfigLike, key: str) -> str:
    value = _require(config, key)
    if not isinstance(value, str) or not value.strip():
        raise ConfigError(f"{key} must be a non-empty key name, got {value!r}")
    return value.strip().lower()


def _keys(config: _ConfigLike, key: str) -> tuple[str, ...]:
    value = _require(config, key)
    if not isinstance(value, (list, tuple)) or not value:
        raise ConfigError(f"{key} must be a non-empty list of key names, got {value!r}")
    keys = []
    for item in value:
        if not isinstance(item, str) or not item.strip():
            raise ConfigError(f"{key} contains an unusable key name: {item!r}")
        keys.append(item.strip().lower())
    return tuple(keys)
