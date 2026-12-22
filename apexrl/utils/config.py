"""YAML configuration loading with dotted access, merging and validation.

Configuration is deliberately data-only: the YAML files under ``config/`` are the
single source of truth for ports, weights, observation membership, curriculum
gates and reward shaping. Nothing in the code base hard-codes a UDP port or a
reward weight.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Mapping

import yaml

from apexrl.utils.paths import get_paths


class ConfigError(ValueError):
    """Raised when a configuration file is missing, malformed or fails validation."""


def _wrap(value: Any) -> Any:
    """Wrap nested mappings in :class:`Config` so attribute access works recursively."""
    if isinstance(value, Mapping):
        return Config({k: _wrap(v) for k, v in value.items()})
    if isinstance(value, list):
        return [_wrap(v) for v in value]
    return value


@dataclass
class Config:
    """Immutable-by-convention nested configuration mapping."""

    data: dict[str, Any]

    # ------------------------------------------------------------------ access
    def __getitem__(self, key: str) -> Any:
        return self.data[key]

    def __contains__(self, key: object) -> bool:
        return key in self.data

    def __iter__(self) -> Iterable[str]:
        return iter(self.data)

    def __len__(self) -> int:
        return len(self.data)

    def get(self, key: str, default: Any = None) -> Any:
        """Fetch a key, returning ``default`` when absent."""
        return self.data.get(key, default)

    def get_path(self, dotted: str, default: Any = None) -> Any:
        """Fetch a nested value by dotted path, e.g. ``"reward.weights.progress"``."""
        node: Any = self.data
        for part in dotted.split("."):
            if isinstance(node, Mapping) and part in node:
                node = node[part]
            else:
                return default
        return _wrap(node) if isinstance(node, (Mapping, list)) else node

    def require(self, dotted: str) -> Any:
        """Fetch a nested value or raise :class:`ConfigError` if it is missing."""
        sentinel = object()
        value = self.get_path(dotted, sentinel)
        if value is sentinel:
            raise ConfigError(f"Missing required configuration key: {dotted!r}")
        return value

    def section(self, name: str) -> "Config":
        """Return a nested mapping as a :class:`Config` (empty if absent)."""
        value = self.data.get(name)
        if value is None:
            return Config({})
        if not isinstance(value, Mapping):
            raise ConfigError(f"Configuration section {name!r} is not a mapping")
        return Config(dict(value))

    def keys(self) -> Iterable[str]:
        return self.data.keys()

    def items(self) -> Iterable[tuple[str, Any]]:
        return self.data.items()

    def values(self) -> Iterable[Any]:
        return self.data.values()

    def as_dict(self) -> dict[str, Any]:
        """Return a deep copy of the underlying plain-Python structure."""
        return copy.deepcopy(self.data)

    # ----------------------------------------------------------------- helpers
    def float_at(self, dotted: str, default: float | None = None) -> float:
        """Read a float at a dotted path, raising a clear error on bad values."""
        value = self.get_path(dotted, default)
        if value is None:
            raise ConfigError(f"Missing numeric configuration key: {dotted!r}")
        try:
            return float(value)
        except (TypeError, ValueError) as exc:
            raise ConfigError(f"Configuration key {dotted!r} is not numeric: {value!r}") from exc

    def int_at(self, dotted: str, default: int | None = None) -> int:
        """Read an int at a dotted path, raising a clear error on bad values."""
        value = self.get_path(dotted, default)
        if value is None:
            raise ConfigError(f"Missing integer configuration key: {dotted!r}")
        try:
            return int(value)
        except (TypeError, ValueError) as exc:
            raise ConfigError(f"Configuration key {dotted!r} is not an integer: {value!r}") from exc

    def bool_at(self, dotted: str, default: bool | None = None) -> bool:
        """Read a bool at a dotted path, raising a clear error on bad values."""
        value = self.get_path(dotted, default)
        if value is None:
            raise ConfigError(f"Missing boolean configuration key: {dotted!r}")
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            lowered = value.strip().lower()
            if lowered in {"true", "yes", "on", "1"}:
                return True
            if lowered in {"false", "no", "off", "0"}:
                return False
        raise ConfigError(f"Configuration key {dotted!r} is not a boolean: {value!r}")

    def str_at(self, dotted: str, default: str | None = None) -> str:
        """Read a string at a dotted path, raising a clear error on bad values."""
        value = self.get_path(dotted, default)
        if value is None:
            raise ConfigError(f"Missing string configuration key: {dotted!r}")
        return str(value)

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return f"Config({sorted(self.data)})"


def deep_merge(base: Mapping[str, Any], override: Mapping[str, Any]) -> dict[str, Any]:
    """Recursively merge ``override`` into ``base`` without mutating either.

    Mappings are merged key-by-key; every other type (including lists) is
    replaced wholesale, which keeps list-valued settings such as observation
    member order unambiguous.
    """
    merged: dict[str, Any] = dict(copy.deepcopy(dict(base)))
    for key, value in override.items():
        existing = merged.get(key)
        if isinstance(existing, Mapping) and isinstance(value, Mapping):
            merged[key] = deep_merge(existing, value)
        else:
            merged[key] = copy.deepcopy(value)
    return merged


def load_yaml(path: Path | str) -> dict[str, Any]:
    """Load a single YAML file into a plain dictionary."""
    p = Path(path)
    if not p.is_file():
        raise ConfigError(f"Configuration file not found: {p}")
    try:
        with p.open("r", encoding="utf-8") as handle:
            loaded = yaml.safe_load(handle)
    except yaml.YAMLError as exc:
        raise ConfigError(f"Malformed YAML in {p}: {exc}") from exc
    if loaded is None:
        return {}
    if not isinstance(loaded, Mapping):
        raise ConfigError(f"Top level of {p} must be a mapping, got {type(loaded).__name__}")
    return dict(loaded)


def load_config(
    name: str | None = None,
    overrides: Mapping[str, Any] | None = None,
    use_defaults: bool = True,
) -> Config:
    """Load one of the project's named configuration bundles.

    The bundle is assembled from the individual files in ``config/``:

    ====================  ==========================================
    ``f1_2021``           UDP endpoint, player index, timeouts
    ``training``          PPO hyper-parameters and curriculum gates
    ``reward``            dense reward weights
    ``controller``        output device and the safety override
    ``observation``       observation scaling and look-ahead distances
    ``racing``            lap, sector, checkpoint and off-track rules
    ``dashboard``         read-only display, plus the telemetry it reads
    ====================  ==========================================

    Args:
        name: Bundle name (with or without the ``.yaml`` suffix).
        overrides: Optional mapping deep-merged over the loaded bundle.
        use_defaults: When ``True`` a missing file falls back to built-in
            defaults so the project still imports and runs unconfigured.

    Returns:
        A :class:`Config` wrapping the merged mapping.

    Raises:
        ConfigError: If a required file is missing and ``use_defaults`` is ``False``.
    """
    paths = get_paths()
    stem = (name or "default").removesuffix(".yaml").removesuffix(".yml")
    bundle = BUNDLE_FILES.get(stem, [f"{stem}.yaml"])

    merged: dict[str, Any] = {}
    for filename in bundle:
        candidate = paths.config / filename
        if candidate.is_file():
            merged = deep_merge(merged, load_yaml(candidate))
        elif not use_defaults:
            raise ConfigError(f"Required configuration file missing: {candidate}")
        else:
            fallback = BUNDLE_DEFAULTS.get(Path(filename).stem)
            if fallback:
                merged = deep_merge(merged, fallback)

    if overrides:
        merged = deep_merge(merged, overrides)

    config = Config(merged)
    validate_config(config)
    return config


#: Which files make up each named bundle.
BUNDLE_FILES: dict[str, list[str]] = {
    "default": [
        "f1_2021.yaml",
        "training.yaml",
        "reward.yaml",
        "observation.yaml",
        "controller.yaml",
        "racing.yaml",
        "dashboard.yaml",
    ],
    "f1_2021": ["f1_2021.yaml"],
    "training": ["training.yaml"],
    "reward": ["reward.yaml"],
    "observation": ["observation.yaml"],
    "controller": ["controller.yaml"],
    "racing": ["racing.yaml"],
    # Pulls in the telemetry endpoint too, because a dashboard with no stream to read is
    # not a dashboard. This is also the only way the bundle validates on its own.
    "dashboard": ["f1_2021.yaml", "dashboard.yaml"],
}

#: Minimal built-in fallbacks so the library is importable with no config files.
BUNDLE_DEFAULTS: dict[str, dict[str, Any]] = {
    "f1_2021": {
        "telemetry": {
            "ip": "127.0.0.1",
            "port": 20777,
            "send_rate_hz": 20,
            "player_car_index": "auto",
            "connection_timeout_s": 5.0,
            "stale_timeout_s": 1.0,
        }
    },
    "training": {"training": {"total_timesteps": 10_000, "mode": "mock"}},
    "reward": {"reward": {"weights": {}}},
    "observation": {
        "observation": {
            "speed_max_kmh": 372.0,
            "yaw_rate_ref": 3.0,
            "steering_angle_ref_rad": 0.5,
            "lateral_accel_ref": 50.0,
            "rpm_ref": 15000.0,
            "gear_max": 8,
            "track_half_width_m": 8.0,
            "off_track_ref_m": 20.0,
            "max_curvature": 0.05,
            "lookahead_m": [5.0, 10.0, 20.0, 30.0, 50.0, 80.0, 120.0, 180.0],
        }
    },
    # Mirrors config/racing.yaml, so lap/sector bookkeeping has the same rules whether or
    # not the file is present. A missing file must not silently change which laps count.
    "racing": {
        "racing": {
            "version": 1,
            "lap": {
                "ignore_formation_lap": True,
                "min_completeness": 0.90,
                "min_lap_time_s": 10.0,
                "max_lap_time_s": 1800.0,
                "line_tolerance_m": 5.0,
                "arming_fraction": 0.05,
                "crash_deceleration_kph_per_s": 180.0,
            },
            "sector": {
                "boundaries": [0.3333333, 0.6666667],
                "track_game_sector": True,
            },
            "checkpoint": {
                "fractions": [round(0.05 * i, 4) for i in range(1, 20)],
                "tolerance_m": 25.0,
                "require_sequential": True,
            },
            "offtrack": {
                "enter_distance_m": 8.0,
                "exit_distance_m": 6.0,
                "bad_surface_counts": True,
                "unknown_is_offtrack": False,
            },
            "reference": {"reference_lap_time_s": 105.0},
        }
    },
    # Mirrors the shipped layout, so an unconfigured project still reads a coherent
    # (and AI-off) controller section rather than a flat, wrong-shaped one.
    "controller": {
        "controller": {
            "device": "vgamepad",
            "safety": {
                "ai_enabled": False,
                "emergency_key": "f8",
                "emergency_key_secondary": "escape",
                "stop_on_stale_telemetry_s": 1.0,
                "stop_on_invalid_telemetry": True,
                "stop_on_device_error": True,
                "stop_on_offtrack_m": 60.0,
                "disengage_ramp_s": 0.15,
            },
            "action_filter": {
                "enabled": True,
                "smoothing_tau_s": 0.08,
                "steering_deadzone": 0.02,
                "max_steer_rate_per_s": 6.0,
                "max_throttle_rate_per_s": 8.0,
                "max_brake_rate_per_s": 12.0,
                "steering_limit": 1.0,
                "throttle_limit": 1.0,
                "brake_limit": 1.0,
                "reject_non_finite": True,
                "reset_on_engage": True,
            },
            "keyboard": {"toggle_ai_key": "f9"},
        }
    },
    # Mirrors config/dashboard.yaml. A display is a reader, so `readonly` stays True in the
    # fallback for the same reason `ai_enabled` stays False above: the safe posture is the
    # one you get when no file was found, not a permissive one.
    "dashboard": {
        "dashboard": {
            "readonly": True,
            "server": {
                "host": "127.0.0.1",
                "port": 8765,
                "open_browser": False,
            },
            "telemetry": {
                "ip": "127.0.0.1",
                "port": 20777,
                "refresh_hz": 10,
                "stale_after_s": 1.0,
            },
            "panels": [
                "speed_kmh",
                "rpm",
                "gear",
                "throttle",
                "brake",
                "steering",
                "lap_time_s",
                "sector_index",
                "last_sector_s",
                "best_lap_s",
                "delta_to_best_s",
                "off_track",
            ],
            "lap_history": {"max_rows": 50, "highlight_best": True},
        }
    },
}

_REQUIRED_KEYS = (
    "telemetry.ip",
    "telemetry.port",
)


def validate_config(config: Config) -> None:
    """Check structural invariants that the rest of the code assumes.

    Raises:
        ConfigError: If a required key is missing or out of range.
    """
    for key in _REQUIRED_KEYS:
        config.require(key)

    port = config.int_at("telemetry.port")
    if not 1 <= port <= 65535:
        raise ConfigError(f"telemetry.port must be within 1..65535, got {port}")

    rate = config.int_at("telemetry.send_rate_hz", 20)
    if not 1 <= rate <= 150:
        raise ConfigError(f"telemetry.send_rate_hz must be within 1..150, got {rate}")

    speed_max = config.get_path("observation.speed_max_kmh", 372.0)
    try:
        if float(speed_max) <= 0:
            raise ConfigError("observation.speed_max_kmh must be positive")
    except (TypeError, ValueError) as exc:
        raise ConfigError("observation.speed_max_kmh must be numeric") from exc
