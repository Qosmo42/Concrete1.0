"""Tests for loading ``config/observation.yaml``.

The loader is strict for the same reason the control loader is: a silently ignored key
would produce a policy trained on one observation and fed another, and the only symptom
would be a quietly bad lap.
"""

from __future__ import annotations

import pytest

from apexrl.environment.config import load_observation_config
from apexrl.environment.observation import DEFAULT_LOOKAHEAD_M, ObservationConfig, ObservationError
from apexrl.utils.config import Config, ConfigError, load_config


def test_loads_the_shipped_configuration():
    config = load_observation_config()
    assert isinstance(config, ObservationConfig)
    assert config.speed_max_kmh == 372.0
    assert config.max_curvature == 0.05
    assert config.lookahead_m == DEFAULT_LOOKAHEAD_M


def test_reads_from_an_explicit_config_object():
    # The standalone "observation" bundle cannot be loaded on its own: the global
    # validator also requires telemetry keys, so only a full bundle resolves. This is
    # the same wart the control config works around by reading "default".
    config = load_observation_config(load_config("default"))
    assert config.gear_max == 8
    assert config.track_half_width_m == 8.0


def test_shipped_config_matches_the_dataclass_defaults():
    from_config = load_observation_config()
    assert from_config == ObservationConfig()


def test_falls_back_to_builtins_with_no_config_files(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "apexrl.utils.config.get_paths", lambda: type("P", (), {"config": tmp_path})()
    )
    config = load_observation_config()
    assert config == ObservationConfig()


@pytest.mark.parametrize("key", sorted(ObservationConfig().to_mapping().keys()))
def test_every_shipped_key_is_required(key):
    data = ObservationConfig().to_mapping()
    del data[key]
    with pytest.raises(ConfigError, match=key):
        load_observation_config(Config({"observation": data}))


def test_lookahead_must_be_a_list():
    with pytest.raises(ConfigError, match="non-empty list"):
        load_observation_config(_config_with({"lookahead_m": 5.0}))


def test_empty_lookahead_list_is_rejected():
    with pytest.raises(ConfigError, match="non-empty list"):
        load_observation_config(_config_with({"lookahead_m": []}))


def test_non_numeric_lookahead_is_rejected():
    with pytest.raises(ConfigError, match="non-numeric"):
        load_observation_config(_config_with({"lookahead_m": [5.0, "far"]}))


def test_unsorted_lookahead_is_rejected():
    with pytest.raises(ObservationError, match="ascending"):
        load_observation_config(_config_with({"lookahead_m": [20.0, 5.0]}))


@pytest.mark.parametrize("key", ["speed_max_kmh", "yaw_rate_ref", "rpm_ref", "max_curvature"])
def test_non_positive_scales_are_rejected(key):
    with pytest.raises(ObservationError, match=key):
        load_observation_config(_config_with({key: 0.0}))


def test_string_where_a_number_is_required_is_rejected():
    with pytest.raises(ConfigError, match="must be a number"):
        load_observation_config(_config_with({"speed_max_kmh": "fast"}))


def test_bool_where_a_number_is_required_is_rejected():
    with pytest.raises(ConfigError, match="must be a number"):
        load_observation_config(_config_with({"speed_max_kmh": True}))


def test_fractional_gear_max_is_rejected():
    with pytest.raises(ConfigError, match="whole number"):
        load_observation_config(_config_with({"gear_max": 8.5}))


def test_observation_is_part_of_the_default_bundle():
    assert load_config("default").get_path("observation.speed_max_kmh") == 372.0
    assert load_config("default").get_path("observation.lookahead_m") == list(
        DEFAULT_LOOKAHEAD_M
    )


def test_loads_with_every_other_config_file_absent(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "apexrl.utils.config.get_paths", lambda: type("P", (), {"config": tmp_path})()
    )
    assert load_observation_config() == ObservationConfig()


def _config_with(overrides: dict) -> Config:
    data = {
        "speed_max_kmh": 372.0,
        "yaw_rate_ref": 3.0,
        "steering_angle_ref_rad": 0.5,
        "lateral_accel_ref": 50.0,
        "rpm_ref": 15000.0,
        "gear_max": 8,
        "track_half_width_m": 8.0,
        "off_track_ref_m": 20.0,
        "max_curvature": 0.05,
        "lookahead_m": [5.0, 10.0, 20.0],
    }
    data.update(overrides)
    return Config({"observation": data})
