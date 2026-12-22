"""Tests for the shared configuration and logging utilities.

Both are small and both are depended on by everything, so the failures they cause are
disproportionate: a config loader that silently defaults is how a safety switch gets
inverted, and a logger that mangles a name is how a log record ends up attributed to a
module that never ran.
"""

from __future__ import annotations

import pytest

from apexrl.utils.config import (
    BUNDLE_DEFAULTS,
    Config,
    ConfigError,
    deep_merge,
    load_config,
    validate_config,
)
from apexrl.utils.logging_utils import get_logger


# ------------------------------------------------------------------- logging


@pytest.mark.parametrize(
    "name, expected",
    [
        ("apexrl.control.safety", "apexrl.control.safety"),
        ("apexrl.tracks.loader", "apexrl.tracks.loader"),
        ("apexrl.telemetry.f1_2021.parser", "apexrl.telemetry.f1_2021.parser"),
        ("apexrl.control", "apexrl.control"),
        # The bare package must not become "apexrl.apexrl".
        ("apexrl", "apexrl"),
        # A name that merely starts with the same letters is left intact.
        ("apexrlfoo.bar", "apexrl.apexrlfoo.bar"),
        ("other.module", "apexrl.other.module"),
    ],
)
def test_a_logger_name_is_never_mangled(name, expected):
    # This used to drop the first character of every module, so track code logged itself
    # as "racks.loader" and control code as "ontrol.safety".
    assert get_logger(name).name == expected


def test_loggers_are_cached_so_repeated_calls_agree():
    assert get_logger("apexrl.control.safety") is get_logger("apexrl.control.safety")


# --------------------------------------------------------------------- config


def test_the_default_bundle_loads_and_validates():
    config = load_config("default")
    assert config.get_path("telemetry.ip")
    assert config.int_at("telemetry.port") > 0


def test_a_dotted_path_reads_through():
    config = Config({"a": {"b": {"c": 7}}})
    assert config.get_path("a.b.c") == 7
    assert config.get_path("a.b.missing", "fallback") == "fallback"
    assert config.get_path("nothing") is None


def test_a_path_through_a_non_mapping_does_not_raise():
    # A typo like "telemetry.ip.host" should report a miss, not blow up.
    assert Config({"a": 1}).get_path("a.b.c") is None


def test_a_missing_required_key_is_an_error():
    with pytest.raises(ConfigError, match="Missing required"):
        Config({}).require("controller.device")


def test_deep_merge_keeps_both_sides():
    merged = deep_merge({"a": {"x": 1, "y": 2}}, {"a": {"y": 3, "z": 4}, "b": 5})
    assert merged == {"a": {"x": 1, "y": 3, "z": 4}, "b": 5}


def test_deep_merge_does_not_mutate_its_inputs():
    left = {"a": {"x": 1}}
    right = {"a": {"y": 2}}
    deep_merge(left, right)
    assert left == {"a": {"x": 1}}
    assert right == {"a": {"y": 2}}


def test_deep_merge_replaces_lists_rather_than_concatenating():
    # Concatenating a default key list with a configured one would silently double every
    # key binding, so a configured list is taken as a whole.
    merged = deep_merge({"k": ["a", "b"]}, {"k": ["c"]})
    assert merged == {"k": ["c"]}


def test_a_non_mapping_child_is_replaced_rather_than_merged():
    merged = deep_merge({"a": {"x": 1}}, {"a": "scalar"})
    assert merged == {"a": "scalar"}


@pytest.mark.parametrize("port", [0, 65536, -1])
def test_an_impossible_port_is_refused(port):
    with pytest.raises(ConfigError, match="telemetry.port"):
        validate({"telemetry": {"ip": "127.0.0.1", "port": port}})


@pytest.mark.parametrize("rate", [0, 151, -5])
def test_an_impossible_send_rate_is_refused(rate):
    with pytest.raises(ConfigError, match="send_rate_hz"):
        validate({"telemetry": {"ip": "127.0.0.1", "port": 20777, "send_rate_hz": rate}})


def test_the_controller_fallback_matches_the_shipped_layout():
    # The built-in fallback used to put emergency_key directly under "controller" while
    # the file nests it under "controller.safety", so an unconfigured project produced a
    # shape the loader could not read.
    fallback = BUNDLE_DEFAULTS["controller"]
    assert fallback["controller"]["safety"]["emergency_key"] == "f8"
    assert fallback["controller"]["safety"]["ai_enabled"] is False
    assert fallback["controller"]["action_filter"]["smoothing_tau_s"] > 0.0


def test_the_whole_default_bundle_needs_no_files(tmp_path, monkeypatch):
    # With every config file missing, the built-in fallbacks must still be coherent enough
    # to load and validate, or the project cannot be imported or run unconfigured.
    import apexrl.utils.config as config_module

    monkeypatch.setattr(config_module, "get_paths", lambda: _EmptyPaths(tmp_path))
    config = load_config("default", use_defaults=True)
    assert config.get_path("telemetry.port") == 20777
    assert config.get_path("controller.safety.ai_enabled") is False
    assert config.get_path("controller.safety.emergency_key") == "f8"


class _EmptyPaths:
    """Path bundle pointing at an empty directory, so no config file is found."""

    def __init__(self, root) -> None:
        self.config = root / "config"


def validate(values: dict) -> None:
    validate_config(Config(values))
