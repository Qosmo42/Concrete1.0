"""Reading environment settings out of the configuration.

Two groups live here. The observation normalisation constants come from
``config/observation.yaml`` and are read by :func:`load_observation_config`; the runtime
settings that govern :class:`~apexrl.environment.f1_env.F1Env` - step size, episode length,
action repeat - come from the ``training`` section and are read by
:func:`load_environment_config`.

Both are loaded strictly for the same reason, and the training settings make the case
more sharply than the observation ones: ``training.live.action_repeat`` and
``training.mock.fixed_timestep_s`` decide how far the car moves between two decisions. A
misspelled key there does not degrade the run, it *silently changes the control problem* -
an action repeat of 1 read as 4 trains a policy whose actions have a four-step delay, and
nothing in the logs mentions it, because the logs are reporting the value from the file.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Protocol

from apexrl.environment.observation import ObservationConfig, ObservationError
from apexrl.utils.config import Config, ConfigError, load_config

__all__ = [
    "EnvironmentConfig",
    "EnvironmentConfigError",
    "load_environment_config",
    "load_observation_config",
]


class _ConfigLike(Protocol):
    def get_path(self, dotted: str, default: Any = None) -> Any: ...


def load_observation_config(config: _ConfigLike | None = None) -> ObservationConfig:
    """Build an :class:`ObservationConfig` from the configuration.

    Args:
        config: Configuration to read from. Defaults to the ``default`` bundle, which
            already contains the ``observation`` section.

    Returns:
        A validated :class:`ObservationConfig`.

    Raises:
        ConfigError: If a key is missing or of the wrong type.
        ObservationError: If the values are present but self-inconsistent.
    """
    if config is None:
        config = load_config("default")

    data: dict[str, Any] = {}
    for key, caster in (
        ("speed_max_kmh", _float),
        ("yaw_rate_ref", _float),
        ("steering_angle_ref_rad", _float),
        ("lateral_accel_ref", _float),
        ("rpm_ref", _float),
        ("gear_max", _int),
        ("track_half_width_m", _float),
        ("off_track_ref_m", _float),
        ("max_curvature", _float),
    ):
        data[key] = caster(config, f"observation.{key}")

    data["lookahead_m"] = _floats(config, "observation.lookahead_m")

    try:
        return ObservationConfig.from_mapping(data)
    except ObservationError as exc:
        raise ObservationError(f"invalid observation configuration: {exc}") from exc


def _require(config: _ConfigLike, key: str) -> Any:
    value = config.get_path(key)
    if value is None:
        raise ConfigError(f"{key} is missing from the observation configuration")
    return value


def _float(config: _ConfigLike, key: str) -> float:
    value = _require(config, key)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ConfigError(f"{key} must be a number, got {value!r}")
    return float(value)


def _int(config: _ConfigLike, key: str) -> int:
    value = _require(config, key)
    if isinstance(value, bool) or not isinstance(value, int):
        raise ConfigError(f"{key} must be a whole number, got {value!r}")
    return value


def _floats(config: _ConfigLike, key: str) -> tuple[float, ...]:
    value = _require(config, key)
    if not isinstance(value, (list, tuple)) or not value:
        raise ConfigError(f"{key} must be a non-empty list of distances, got {value!r}")
    out = []
    for item in value:
        if isinstance(item, bool) or not isinstance(item, (int, float)):
            raise ConfigError(f"{key} contains a non-numeric distance: {item!r}")
        out.append(float(item))
    return tuple(out)


# --------------------------------------------------------------------- runtime


class EnvironmentConfigError(ValueError):
    """Raised when the environment's runtime settings are unusable."""


@dataclass(frozen=True)
class EnvironmentConfig:
    """How the environment steps in time, sourced from the ``training`` section.

    Attributes:
        mode: ``"mock"`` or ``"live"``. Chooses which nested settings apply, and is
            recorded on every episode so a log line cannot be ambiguous about whether it
            came from the simulator or from the game.
        dt_s: How much simulated time one step covers. For ``mock`` this is the fixed
            timestep; for ``live`` it is derived from the configured control rate.
        max_episode_steps: Hard cap, so an episode ends even if nothing else would. This is
            what makes an episode's length bounded and therefore comparable between runs.
        action_repeat: How many telemetry frames one action is held for. 1 is no repeat.
            Greater than 1 makes the control problem partially observable and cheaper, at
            the cost of an action delay - a real trade, which is why it is configured rather
            than assumed.
        max_episode_seconds: Wall-clock cap for a live episode, 0 to disable.
        telemetry_stale_abort_s: Abort the episode if no frame arrives for this long.
        seed: Default seed, so a run is reproducible when the caller does not pass one.
        random_action_noise: Magnitude of noise added to a random-policy baseline action.
    """

    mode: str = "mock"
    dt_s: float = 0.05
    max_episode_steps: int = 6000
    action_repeat: int = 1
    max_episode_seconds: float = 0.0
    telemetry_stale_abort_s: float = 2.0
    seed: int = 12345
    random_action_noise: float = 0.0

    def validated(self) -> "EnvironmentConfig":
        """Return a usable copy, refusing settings that would make an episode unbounded."""
        if self.mode not in ("mock", "live"):
            raise EnvironmentConfigError(
                f"training.mode must be 'mock' or 'live', got {self.mode!r}"
            )
        if not math.isfinite(self.dt_s) or self.dt_s <= 0.0:
            raise EnvironmentConfigError(f"dt_s must be finite and > 0, got {self.dt_s!r}")
        if not isinstance(self.max_episode_steps, int) or isinstance(self.max_episode_steps, bool):
            raise EnvironmentConfigError(
                f"max_episode_steps must be a whole number, got {self.max_episode_steps!r}"
            )
        if self.max_episode_steps < 1:
            raise EnvironmentConfigError(
                f"max_episode_steps must be >= 1, got {self.max_episode_steps}"
            )
        if not isinstance(self.action_repeat, int) or isinstance(self.action_repeat, bool):
            raise EnvironmentConfigError(
                f"action_repeat must be a whole number, got {self.action_repeat!r}"
            )
        if self.action_repeat < 1:
            # 0 would mean the action is never applied and the environment advances without
            # the policy ever influencing the car, which is a policy that cannot be trained.
            raise EnvironmentConfigError(f"action_repeat must be >= 1, got {self.action_repeat}")
        if not math.isfinite(self.max_episode_seconds) or self.max_episode_seconds < 0.0:
            raise EnvironmentConfigError(
                f"max_episode_seconds must be finite and >= 0, got {self.max_episode_seconds!r}"
            )
        if not math.isfinite(self.telemetry_stale_abort_s) or self.telemetry_stale_abort_s <= 0.0:
            raise EnvironmentConfigError(
                f"telemetry_stale_abort_s must be finite and > 0, got {self.telemetry_stale_abort_s!r}"
            )
        if not math.isfinite(self.random_action_noise) or self.random_action_noise < 0.0:
            raise EnvironmentConfigError(
                f"random_action_noise must be finite and >= 0, got {self.random_action_noise!r}"
            )
        return self

    @property
    def is_live(self) -> bool:
        return self.mode == "live"


def load_environment_config(config: _ConfigLike | None = None) -> EnvironmentConfig:
    """Read the ``training`` section into an :class:`EnvironmentConfig`.

    Args:
        config: An already-loaded configuration. Defaults to the ``default`` bundle.

    Returns:
        A validated :class:`EnvironmentConfig`.

    Raises:
        ConfigError: If a key is missing or of the wrong type.
        EnvironmentConfigError: If the values are present but unusable.
    """
    if config is None:
        config = load_config("default")
    mode = str(config.get_path("training.mode", "mock"))
    live = mode == "live"

    if live:
        # A live loop must never outrun the telemetry link, so the period is the send rate
        # unless the file overrides it. 0 in the file means "derive", not "as fast as
        # possible" - running the policy faster than the game reports is the one way to
        # make a live run produce a policy that behaves nothing like its training.
        control_period = float(config.get_path("training.live.control_period_s", 0.0) or 0.0)
        max_rate_hz = float(config.get_path("training.live.max_control_rate_hz", 60.0) or 60.0)
        if control_period <= 0.0:
            if max_rate_hz <= 0.0:
                raise EnvironmentConfigError(
                    "training.live needs a positive control_period_s or max_control_rate_hz"
                )
            control_period = 1.0 / max_rate_hz
        dt_s = control_period
    else:
        dt_s = float(config.get_path("training.mock.fixed_timestep_s", 0.05))

    settings = EnvironmentConfig(
        mode=mode,
        dt_s=dt_s,
        max_episode_steps=int(config.get_path("training.max_episode_steps", 6000)),
        action_repeat=int(config.get_path("training.live.action_repeat", 1)),
        max_episode_seconds=float(config.get_path("training.live.max_episode_seconds", 0.0) or 0.0),
        telemetry_stale_abort_s=float(
            config.get_path("training.live.telemetry_stale_abort_s", 2.0)
        ),
        seed=int(config.get_path("training.seed", 12345)),
        random_action_noise=float(
            config.get_path("training.mock.random_action_noise", 0.0) or 0.0
        ),
    )
    return settings.validated()
