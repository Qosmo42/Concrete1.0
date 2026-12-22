"""Tests for turning configuration into a wired-up circuit.

This module is the only place the numbers in ``config/f1_2021.yaml`` become behaviour, so
these tests check that a value edited in the file actually reaches the objects, and that
an unusable value is refused at startup rather than at the moment a car is halfway through
a corner.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from apexrl.telemetry.f1_2021.adapter import F1_2021Adapter
from apexrl.tracks import (
    CurvatureProvider,
    TrackDefinitionError,
    TrackGeometry,
    attach_to_adapter,
    load_track_context,
    make_recorder,
    save_recording,
    track_settings,
)
from apexrl.utils.config import ConfigError
from apexrl.utils.paths import get_paths


class _Config:
    """Config stand-in: a flat mapping of dotted key to value."""

    def __init__(self, **values):
        self._values = values

    def get_path(self, dotted, default=None):
        return self._values.get(dotted, default)


@pytest.fixture
def stadium() -> TrackGeometry:
    return TrackGeometry.stadium_loop(game_track_length_m=1000.0, game_track_id=7)


@pytest.fixture
def recorded(stadium, tracks_dir):
    """A circuit saved into a definitions directory, plus that directory."""
    from apexrl.tracks import save_track_definition

    save_track_definition(stadium, tracks_dir)
    return tracks_dir


@pytest.fixture
def tracks_dir(tmp_path):
    root = tmp_path / "tracks"
    root.mkdir()
    return root


# ------------------------------------------------------------------- resolution


def test_the_configured_definitions_directory_is_honoured(recorded):
    settings = track_settings(
        config=_Config(**{"track.default": "mock_stadium", "track.definitions_dir": recorded})
    )
    assert settings.directory == recorded
    assert settings.name == "mock_stadium"


def test_a_relative_definitions_directory_resolves_against_the_project_not_the_cwd(tracks_dir):
    # A relative path in config means "in this repository", not "wherever the script was
    # launched from", so a run from another directory finds the same circuits.
    settings = track_settings(
        config=_Config(**{"track.default": "imola", "track.definitions_dir": "config/tracks"})
    )
    assert settings.directory == get_paths().root / "config" / "tracks"
    assert settings.directory.is_absolute()


def test_an_explicit_directory_beats_the_configured_one(recorded, tmp_path):
    settings = track_settings(
        config=_Config(**{"track.default": "mock_stadium", "track.definitions_dir": tmp_path}),
        directory=recorded,
    )
    assert settings.directory == recorded


def test_the_shipped_config_points_at_the_project_tracks_directory():
    # Guards the two files against drifting apart.
    settings = track_settings(config=_Config(**{"track.default": "imola"}))
    assert settings.directory == get_paths().config / "tracks"


# ------------------------------------------------------------------- tunables


def test_every_tunable_comes_from_config(recorded):
    settings = track_settings(
        config=_Config(
            **{
                "track.default": "mock_stadium",
                "track.definitions_dir": recorded,
                "track.reference_spacing_m": 0.5,
                "track.curvature_max_distance_m": 12.0,
                "track.min_lap_completeness": 0.75,
                "track.lap_closure_tolerance_m": 5.0,
            }
        )
    )
    assert settings.spacing_m == 0.5
    assert settings.curvature_max_distance_m == 12.0
    assert settings.min_lap_completeness == 0.75
    assert settings.lap_closure_tolerance_m == 5.0


def test_the_defaults_match_the_shipped_yaml(tracks_dir):
    # Duplicated numbers are how a retune gets applied to half the system; this pins them.
    from apexrl.tracks import DEFAULT_MAX_DISTANCE_M, LAP_CLOSURE_TOLERANCE_M, MIN_LAP_COMPLETENESS

    settings = track_settings(config=_Config(**{"track.default": "imola"}), directory=tracks_dir)
    assert settings.spacing_m == 1.0
    assert settings.curvature_max_distance_m == DEFAULT_MAX_DISTANCE_M
    assert settings.min_lap_completeness == MIN_LAP_COMPLETENESS
    assert settings.lap_closure_tolerance_m == LAP_CLOSURE_TOLERANCE_M


@pytest.mark.parametrize("bad", [0, -1, "wide", None])
def test_an_unusable_distance_is_refused_at_startup(recorded, bad):
    config = _Config(
        **{"track.default": "mock_stadium", "track.curvature_max_distance_m": bad}
    )
    with pytest.raises(ConfigError, match="curvature_max_distance_m"):
        track_settings(config=config, directory=recorded)


def test_a_completeness_above_one_is_refused(recorded):
    config = _Config(**{"track.default": "mock_stadium", "track.min_lap_completeness": 1.5})
    with pytest.raises(ConfigError, match="must be within 0..1"):
        track_settings(config=config, directory=recorded)


def test_an_unusable_spacing_is_refused(recorded):
    config = _Config(**{"track.default": "mock_stadium", "track.reference_spacing_m": 0})
    with pytest.raises(ConfigError, match="reference_spacing_m"):
        track_settings(config=config, directory=recorded)


# ------------------------------------------------------------------- assembly


def test_a_context_arrives_ready_to_answer_questions(recorded):
    context = load_track_context(
        config=_Config(**{"track.default": "mock_stadium", "track.definitions_dir": recorded})
    )

    assert context.geometry.num_samples == 1028
    assert context.definition is not None
    assert context.definition.game_track_id == 7
    assert isinstance(context.provider, CurvatureProvider)
    # The provider is bound to this geometry and this circuit's configured reach.
    assert context.provider.geometry is context.geometry
    point = context.geometry.position_at_s(300.0)
    assert context.provider(*point) == pytest.approx(-0.01, abs=1e-3)
    assert "mock_stadium" in context.describe()


def test_a_configured_reach_reaches_the_provider(recorded):
    context = load_track_context(
        config=_Config(
            **{
                "track.default": "mock_stadium",
                "track.definitions_dir": recorded,
                "track.curvature_max_distance_m": 2.0,
            }
        )
    )
    x, y, z = context.geometry.position_at_s(100.0)
    assert context.provider(x, y + 1.0, z) is not None
    assert context.provider(x, y + 3.0, z) is None


def test_loading_a_circuit_that_was_never_recorded_fails_with_advice(tmp_path):
    config = _Config(
        **{"track.default": "imola", "track.definitions_dir": tmp_path / "empty"}
    )
    with pytest.raises(TrackDefinitionError, match="drive one clean lap"):
        load_track_context(config=config)


# -------------------------------------------------------------------- recorder


def test_the_recorder_inherits_the_circuits_settings(recorded):
    settings = track_settings(
        config=_Config(
            **{
                "track.default": "mock_stadium",
                "track.definitions_dir": recorded,
                "track.reference_spacing_m": 0.5,
                "track.min_lap_completeness": 0.8,
                "track.lap_closure_tolerance_m": 3.0,
            }
        )
    )

    recorder = make_recorder(settings, track_length_m=1000.0, game_track_id=7)

    assert recorder.name == "mock_stadium"
    assert recorder.spacing_m == 0.5
    assert recorder.min_completeness == 0.8
    assert recorder.closure_tolerance_m == 3.0


def test_a_recording_is_saved_back_where_the_circuit_was_read_from(recorded):
    context = load_track_context(
        config=_Config(**{"track.default": "mock_stadium", "track.definitions_dir": recorded})
    )
    recut = TrackGeometry.from_points(
        context.geometry.points,
        name="mock_stadium",
        spacing_m=2.0,
        smooth_positions=1,
        smooth_line=1,
    )

    definition = save_recording(context, recut, description="tighter line")

    assert definition.directory == recorded
    assert (recorded / "mock_stadium.yaml").is_file()
    assert definition.description == "tighter line"
    assert load_track_context(
        config=_Config(**{"track.default": "mock_stadium", "track.definitions_dir": recorded})
    ).geometry.num_samples == 514


# --------------------------------------------------------------------- wiring


def test_attaching_a_context_gives_frames_the_circuits_curvature(recorded):
    context = load_track_context(
        config=_Config(**{"track.default": "mock_stadium", "track.definitions_dir": recorded})
    )
    adapter = attach_to_adapter(F1_2021Adapter(control_scale="percent"), context.provider)

    from apexrl.telemetry.f1_2021 import synthetic as S

    for builder in (
        S.build_session_packet,
        S.build_participants_packet,
        S.build_lap_data_packet,
        S.build_car_telemetry_packet,
        S.build_car_status_packet,
    ):
        adapter.process_datagram(builder())

    point = context.geometry.position_at_s(300.0)
    frame = adapter.process_datagram(S.build_motion_packet(position=point))

    assert frame is not None and frame.valid
    assert frame.curvature == pytest.approx(-0.01, abs=1e-3)


def test_attaching_returns_the_same_adapter_so_calls_can_be_chained():
    adapter = F1_2021Adapter(control_scale="percent")
    provider = CurvatureProvider(TrackGeometry.stadium_loop())
    assert attach_to_adapter(adapter, provider) is adapter
    assert adapter.curvature_provider is provider


def test_attaching_accepts_a_bare_geometry_too():
    # The adapter only needs a callable, and TrackGeometry.curvature_at already matches the
    # signature, so a caller that does not need the off-line guard can pass one directly.
    adapter = F1_2021Adapter(control_scale="percent")
    geometry = TrackGeometry.stadium_loop()
    attach_to_adapter(adapter, geometry.curvature_at)
    # Bound methods are rebuilt per access, so compare by value rather than identity.
    assert adapter.curvature_provider == geometry.curvature_at
