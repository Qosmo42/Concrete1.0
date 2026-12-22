"""Tests for per-track definition loading and the production curvature provider.

These two modules are the seam between a recorded reference line and everything that
consumes it, so the tests concentrate on the failures that would be silent: a geometry
file belonging to a different circuit, a corrupt file, a car far off the line, and a
provider that must never raise into the telemetry path.

The expected curvatures are measured from the analytic stadium rather than restated from
the code: a 100 m radius arc gives exactly ``-0.01 1/m`` recovered to five decimal
places, and the straights give exactly ``0``.
"""

from __future__ import annotations

import math

import pytest

from apexrl.telemetry.base import TelemetryFrame
from apexrl.tracks import (
    DEFAULT_MAX_DISTANCE_M,
    CurvatureProvider,
    GeometryError,
    TrackDefinitionError,
    TrackGeometry,
    list_tracks,
    load_track_definition,
    load_track_geometry,
    make_curvature_provider,
    resolve_track_name,
    save_track_definition,
)
from apexrl.tracks.loader import TRACK_DEFINITION_VERSION, definitions_dir

#: Curvature of the default stadium's 100 m radius arcs, and the straights' value.
ARC_CURVATURE = -0.01
#: How closely a recovered curvature must match the analytic value. Measured recovery is
#: exact to five decimals; this leaves room for the interpolation without letting a
#: provider that returned a constant, or the sign, pass.
CURVATURE_TOLERANCE = 1e-3

#: Arc lengths used below. The default stadium is two 200 m straights joined by two
#: 157 m arcs: the bottom straight occupies s = 0..200, the first arc s = 200..357, the
#: top straight s = 357..557 and the second arc s = 557..714 (total 1028 m).
STRAIGHT_S = 100.0
ARC_S = 300.0


@pytest.fixture
def stadium() -> TrackGeometry:
    """An analytically known circuit: 200 m straights, 100 m radius end arcs."""
    return TrackGeometry.stadium_loop(game_track_length_m=1000.0, game_track_id=7)


@pytest.fixture
def tight_arc() -> TrackGeometry:
    """A circuit with a short, sharp arc, for testing lookahead sampling.

    A 25 m radius gives 157 m arcs and a curvature of ``-0.04``, tight enough to be worth
    looking ahead for and short enough that a coarse sampling step can step over it.
    """
    return TrackGeometry.stadium_loop(radius_m=25.0, straight_m=200.0)


@pytest.fixture
def tracks_dir(tmp_path):
    """An empty per-track definitions directory."""
    root = tmp_path / "tracks"
    root.mkdir()
    return root


def _recut(source: TrackGeometry, name: str, **kwargs) -> TrackGeometry:
    """Copy a circuit under a new name, for listing and re-recording tests."""
    return TrackGeometry.from_points(
        source.points, name=name, smooth_positions=1, smooth_line=1, **kwargs
    )


class _BrokenGeometry:
    """A geometry object that fails on every query, as a corrupt index would."""

    name = "broken"

    def project(self, *_args):
        raise RuntimeError("reference line index is corrupt")

    def sample_at_s(self, *_args):
        raise RuntimeError("reference line index is corrupt")

    def max_curvature(self, *_args, **_kwargs):
        raise RuntimeError("reference line index is corrupt")

    def describe(self):
        return "broken geometry"


# --------------------------------------------------------------------- discovery


def test_an_empty_directory_lists_no_circuits(tracks_dir):
    assert list_tracks(tracks_dir) == []


def test_a_missing_directory_lists_no_circuits_instead_of_raising(tmp_path):
    assert list_tracks(tmp_path / "never_created") == []


def test_recorded_circuits_are_listed_in_a_stable_order(stadium, tracks_dir):
    for name in ("monza", "albert_park", "imola"):
        save_track_definition(_recut(stadium, name), tracks_dir)
    assert list_tracks(tracks_dir) == ["albert_park", "imola", "monza"]


def test_a_geometry_json_alone_does_not_look_like_a_recorded_circuit(stadium, tracks_dir):
    # The YAML is what makes a circuit selectable. A stray JSON must not appear in the
    # list, or a half-finished recording would be offered as a usable circuit.
    save_track_definition(stadium, tracks_dir)
    (tracks_dir / "mock_stadium.yaml").unlink()
    assert list_tracks(tracks_dir) == []
    with pytest.raises(TrackDefinitionError, match="No track definition"):
        load_track_geometry("mock_stadium", tracks_dir)


def test_the_default_definitions_directory_lives_under_the_project_config():
    # A circuits directory outside config/ would not be found by a fresh clone.
    resolved = definitions_dir()
    assert resolved.name == "tracks"
    assert resolved.parent.name == "config"


def test_an_explicit_directory_overrides_the_default(tmp_path):
    assert definitions_dir(tmp_path) == tmp_path


# ---------------------------------------------------------------------- saving


def test_saving_writes_both_files_and_returns_a_loadable_definition(stadium, tracks_dir):
    definition = save_track_definition(stadium, tracks_dir, description="reference lap")

    assert (tracks_dir / "mock_stadium.yaml").is_file()
    assert (tracks_dir / "mock_stadium.json").is_file()
    assert definition.game_track_id == 7
    assert definition.description == "reference lap"

    reloaded = load_track_definition("mock_stadium", tracks_dir)
    assert reloaded.game_track_id == 7
    assert reloaded.game_track_length_m == 1000.0
    assert reloaded.spacing_m == stadium.spacing_m
    assert reloaded.geometry_path == tracks_dir / "mock_stadium.json"


def test_a_saved_circuit_round_trips_through_the_geometry_loader(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)

    geometry = load_track_geometry("mock_stadium", tracks_dir)

    assert geometry.num_samples == stadium.num_samples
    assert geometry.length_m == pytest.approx(stadium.length_m, rel=1e-9)
    assert geometry.game_track_id == 7
    assert geometry.game_track_length_m == 1000.0
    for original, restored in zip(stadium.points, geometry.points):
        for before, after in zip(original, restored):
            assert after == pytest.approx(before, abs=1e-9)


def test_the_generated_yaml_keeps_both_the_line_length_and_the_games(stadium, tracks_dir):
    import yaml

    save_track_definition(stadium, tracks_dir)
    text = (tracks_dir / "mock_stadium.yaml").read_text(encoding="utf-8")
    payload = yaml.safe_load(text)

    assert payload["format_version"] == TRACK_DEFINITION_VERSION
    assert payload["geometry_file"] == "mock_stadium.json"
    # The driven line is 1028 m against a 1000 m centre line. Both are recorded so a
    # reader can tell a normal difference from a broken recording.
    assert payload["reference_line_length_m"] == pytest.approx(stadium.length_m, rel=1e-3)
    assert payload["game_track_length_m"] == 1000.0
    assert "CENTRE line" in text
    assert "do not edit them by hand" in text


def test_re_recording_keeps_the_previous_geometry_as_a_recovery_copy(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    first = load_track_geometry("mock_stadium", tracks_dir)

    save_track_definition(_recut(first, "mock_stadium"), tracks_dir)

    backup = tracks_dir / "mock_stadium.prev.json"
    assert backup.is_file()
    assert TrackGeometry.load(backup).num_samples == first.num_samples
    assert load_track_geometry("mock_stadium", tracks_dir).num_samples == first.num_samples


def test_re_recording_that_actually_changes_the_line_is_visible(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    first = load_track_geometry("mock_stadium", tracks_dir)

    # spacing_m, not a subset of the points: from_points resamples to the requested
    # spacing, so halving the input points alone would come back at the same 1 m spacing
    # and the re-recording would look identical.
    save_track_definition(
        TrackGeometry.from_points(
            first.points[::2],
            name="mock_stadium",
            spacing_m=2.0,
            smooth_positions=1,
            smooth_line=1,
        ),
        tracks_dir,
    )

    assert load_track_geometry("mock_stadium", tracks_dir).num_samples * 2 == first.num_samples


def test_saving_creates_the_directory_when_it_does_not_exist(stadium, tmp_path):
    root = tmp_path / "not_yet"
    save_track_definition(stadium, root)
    assert list_tracks(root) == ["mock_stadium"]


@pytest.mark.parametrize("bad", ["../escape", "a/b", "C:evil", "UPPER", "-leading", "x" * 80])
def test_a_circuit_name_that_could_escape_the_directory_is_refused(stadium, tracks_dir, bad):
    with pytest.raises(TrackDefinitionError, match="Invalid circuit name"):
        save_track_definition(_recut(stadium, bad), tracks_dir)


# --------------------------------------------------------------------- loading


def test_a_missing_definition_says_how_to_fix_it(tracks_dir):
    with pytest.raises(TrackDefinitionError, match="drive one clean lap"):
        load_track_definition("imola", tracks_dir)


def test_a_missing_definition_for_one_of_several_lists_the_others(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    with pytest.raises(TrackDefinitionError, match="Known circuits: mock_stadium"):
        load_track_definition("imola", tracks_dir)


def test_a_missing_geometry_file_says_to_re_record(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    (tracks_dir / "mock_stadium.json").unlink()
    with pytest.raises(TrackDefinitionError, match="re-record the reference lap"):
        load_track_geometry("mock_stadium", tracks_dir)


def test_a_geometry_from_the_wrong_circuit_is_refused(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    path = tracks_dir / "mock_stadium.yaml"
    path.write_text(
        path.read_text(encoding="utf-8").replace("game_track_id: 7", "game_track_id: 6"),
        encoding="utf-8",
    )
    # A file named for one circuit that was recorded on another would silently produce
    # curvature and progress figures that are wrong for the circuit actually being driven.
    with pytest.raises(TrackDefinitionError, match="do not match"):
        load_track_geometry("mock_stadium", tracks_dir)


def test_geometry_with_no_recorded_id_loads_without_comparison(stadium, tracks_dir):
    save_track_definition(_recut(stadium, "mock_stadium"), tracks_dir)
    path = tracks_dir / "mock_stadium.yaml"
    kept = [
        line
        for line in path.read_text(encoding="utf-8").splitlines()
        if not line.startswith("game_track_id:")
    ]
    path.write_text("\n".join(kept) + "\n", encoding="utf-8")

    assert load_track_geometry("mock_stadium", tracks_dir).name == "mock_stadium"


def test_corrupt_geometry_is_reported_as_such(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    (tracks_dir / "mock_stadium.json").write_text("{not json", encoding="utf-8")
    # The raw JSON error must not escape: a caller loading a configured path needs to report
    # a broken circuit, not a JSON traceback.
    with pytest.raises(TrackDefinitionError, match="unusable"):
        load_track_geometry("mock_stadium", tracks_dir)
    with pytest.raises(GeometryError, match="not valid JSON"):
        TrackGeometry.load(tracks_dir / "mock_stadium.json")


def test_geometry_that_is_a_json_list_instead_of_an_object_is_refused(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    (tracks_dir / "mock_stadium.json").write_text("[1, 2, 3]", encoding="utf-8")
    with pytest.raises(TrackDefinitionError, match="unusable"):
        load_track_geometry("mock_stadium", tracks_dir)


def test_geometry_that_is_truncated_json_is_refused(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    (tracks_dir / "mock_stadium.json").write_text('{"name": "mock_stadium", "points": [',
                                                  encoding="utf-8")
    with pytest.raises(TrackDefinitionError, match="unusable"):
        load_track_geometry("mock_stadium", tracks_dir)


@pytest.mark.parametrize(
    "body, message",
    [
        ("", "is empty"),
        ("- a\n- b\n", "must be a mapping"),
        ("name: x\ngame_track_id: abc\n", "must be an integer"),
        ("name: x\ngame_track_length_m: -5\n", "must be positive"),
        ("name: x\ngame_track_length_m: long\n", "must be a number"),
        ("name: x\nspacing_m: 0\n", "must be positive"),
        ("name: x\ngeometry_file: ../escape.json\n", "bare filename"),
        ("format_version: notanumber\nname: x\n", "must be an integer"),
        ("format_version: 99\nname: x\n", "format_version 99"),
        ("name: y\n", "filename and the name must agree"),
        ("name: x\n  bad indent: [\n", "Malformed YAML"),
    ],
)
def test_malformed_definitions_are_rejected_with_a_useful_message(tracks_dir, body, message):
    (tracks_dir / "x.yaml").write_text(body, encoding="utf-8")
    with pytest.raises(TrackDefinitionError, match=message):
        load_track_definition("x", tracks_dir)


def test_a_definition_whose_name_could_escape_the_directory_is_refused(tracks_dir):
    (tracks_dir / "..yaml").write_text("name: '..'\n", encoding="utf-8")
    with pytest.raises(TrackDefinitionError, match="Invalid circuit name"):
        load_track_definition("..", tracks_dir)


def test_a_long_but_legal_name_is_accepted(stadium, tracks_dir):
    name = "x" * 64
    save_track_definition(_recut(stadium, name), tracks_dir)
    assert list_tracks(tracks_dir) == [name]


# ---------------------------------------------------------------- name resolution


def test_an_explicit_request_wins_over_the_configured_default(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    assert resolve_track_name("mock_stadium", _config("imola"), tracks_dir) == "mock_stadium"


def test_the_configured_default_is_used_when_nothing_is_requested(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    assert resolve_track_name(None, _config("mock_stadium"), tracks_dir) == "mock_stadium"


def test_a_lone_circuit_is_used_when_nothing_is_requested_or_configured(stadium, tracks_dir):
    save_track_definition(stadium, tracks_dir)
    assert resolve_track_name(None, None, tracks_dir) == "mock_stadium"


def test_several_circuits_with_no_configured_default_is_ambiguous(stadium, tracks_dir):
    for name in ("monza", "imola"):
        save_track_definition(_recut(stadium, name), tracks_dir)
    with pytest.raises(TrackDefinitionError, match="track.default is unset"):
        resolve_track_name(None, None, tracks_dir)


def test_nothing_to_resolve_is_an_error_rather_than_a_guess(tracks_dir):
    with pytest.raises(TrackDefinitionError, match="no circuits have been recorded"):
        resolve_track_name(None, None, tracks_dir)


def test_an_unusable_configured_name_is_refused(tracks_dir):
    with pytest.raises(TrackDefinitionError, match="Invalid circuit name"):
        resolve_track_name(None, _config("../escape"), tracks_dir)


def _config(default):
    """Minimal stand-in for the config object, honouring one dotted key."""

    class _Config:
        def get_path(self, dotted, fallback=None):
            return default if dotted == "track.default" else fallback

    return _Config()


# --------------------------------------------------------------------- provider


def test_the_provider_answers_with_the_reference_line_curvature(stadium):
    provider = CurvatureProvider(stadium)
    point = stadium.position_at_s(ARC_S)

    value = provider(*point)

    assert value == pytest.approx(ARC_CURVATURE, abs=CURVATURE_TOLERANCE)
    assert provider.stats() == {"on_line": 1, "off_line": 0, "failures": 0}


def test_the_provider_reports_a_straight_on_a_straight(stadium):
    provider = CurvatureProvider(stadium)
    point = stadium.position_at_s(STRAIGHT_S)
    assert provider(*point) == pytest.approx(0.0, abs=1e-6)


def test_the_provider_keeps_the_direction_of_the_line(stadium):
    provider = CurvatureProvider(stadium)
    values = {
        round(provider.curvature_at_s(s), 6)
        for s in (STRAIGHT_S, 100.0, 300.0, 400.0, 500.0)
    }
    # Both a straight and a right-hand arc, of opposite sign. A provider that ignored the
    # line's direction, or its magnitude, would collapse this to a single value.
    assert 0.0 in values
    assert any(v < -0.009 for v in values)
    assert len(values) >= 2


@pytest.mark.parametrize("far", [(1000.0, 1000.0, 0.0), (-1000.0, 0.0, 0.0), (0.0, 400.0, 0.0)])
def test_a_car_far_off_the_line_gets_nothing(stadium, far):
    # The curvature of the nearest line point says nothing about a car in the gravel or the
    # pit lane, so reporting it would let a reward term act on a fiction.
    provider = CurvatureProvider(stadium, max_distance_m=5.0)
    assert provider(*far) is None
    assert provider.stats() == {"on_line": 0, "off_line": 1, "failures": 0}


def test_a_car_inside_the_distance_still_gets_a_curvature(stadium):
    provider = CurvatureProvider(stadium, max_distance_m=5.0)
    x, y, z = stadium.position_at_s(STRAIGHT_S)
    assert provider(x, y + 3.0, z) == pytest.approx(0.0, abs=1e-6)
    assert provider(x, y + 40.0, z) is None
    assert provider.stats() == {"on_line": 1, "off_line": 1, "failures": 0}


def test_clamping_reports_a_straight_instead_of_nothing(stadium):
    provider = CurvatureProvider(stadium, max_distance_m=5.0, clamp_to_max_distance=True)
    x, y, z = stadium.position_at_s(STRAIGHT_S)
    assert provider(x, y + 40.0, z) == 0.0
    assert provider.stats()["off_line"] == 1


def test_the_default_distance_is_wider_than_the_track(stadium):
    # F1 2021 track limits are roughly 12-15 m wide, so the boundary must sit in the gravel
    # rather than on the white line.
    assert DEFAULT_MAX_DISTANCE_M >= 15.0
    assert CurvatureProvider(stadium).max_distance_m == DEFAULT_MAX_DISTANCE_M


@pytest.mark.parametrize("bad", [0.0, -1.0])
def test_a_non_positive_maximum_distance_is_refused(stadium, bad):
    with pytest.raises(ValueError, match="max_distance_m must be positive"):
        CurvatureProvider(stadium, max_distance_m=bad)


@pytest.mark.parametrize(
    "position",
    [
        (float("nan"), 0.0, 0.0),
        (0.0, float("nan"), 0.0),
        (0.0, 0.0, float("inf")),
        (float("inf"), float("-inf"), 0.0),
    ],
)
def test_a_non_finite_position_is_counted_as_a_failure_not_a_reading(stadium, position):
    # Every comparison against NaN is false, so without an explicit guard the spatial index
    # would return no candidates and the cause would be misreported as a missing line.
    provider = CurvatureProvider(stadium)
    assert provider(*position) is None
    assert provider.stats() == {"on_line": 0, "off_line": 0, "failures": 1}


def test_a_broken_geometry_degrades_to_nothing_instead_of_raising(stadium):
    # The provider sits on the telemetry hot path. A provider that raised would take down
    # frame fusion for the whole session.
    provider = CurvatureProvider(stadium)
    provider.geometry = _BrokenGeometry()

    assert provider(0.0, 0.0, 0.0) is None
    assert provider.projection_for(_frame((0.0, 0.0, 0.0))) is None
    assert provider.stats()["failures"] == 2


def test_a_projection_is_available_for_a_valid_frame(stadium):
    provider = CurvatureProvider(stadium)
    projection = provider.projection_for(_frame(stadium.position_at_s(ARC_S)))

    assert projection is not None
    assert projection.curvature == pytest.approx(ARC_CURVATURE, abs=CURVATURE_TOLERANCE)
    assert projection.distance_to_line_m < 1e-6
    assert projection.s_m == pytest.approx(ARC_S, abs=1.0)


def test_a_projection_carries_the_offset_and_heading_a_policy_needs(stadium):
    provider = CurvatureProvider(stadium)
    x, y, z = stadium.position_at_s(STRAIGHT_S)
    # The bottom straight runs towards -X, so its left is -Y: an offset of +4 in Y is 4 m
    # to the right, and the sign must follow the line's direction of travel, not the axes.
    right = provider.projection_for(_frame((x, y + 4.0, z), car_yaw=math.pi / 2))
    left = provider.projection_for(_frame((x, y - 4.0, z), car_yaw=math.pi / 2))

    assert right is not None and left is not None
    assert right.lateral_offset_m == pytest.approx(-4.0, abs=0.05)
    assert left.lateral_offset_m == pytest.approx(4.0, abs=0.05)
    assert right.heading_error_rad is not None and left.heading_error_rad is not None
    assert abs(right.heading_error_rad) == pytest.approx(math.pi / 2, abs=0.05)


def test_no_projection_for_an_invalid_frame(stadium):
    provider = CurvatureProvider(stadium)
    assert provider.projection_for(_frame((0.0, 0.0, 0.0), valid=False)) is None
    assert provider.projection_for(_frame((0.0, 0.0))) is None
    assert provider.projection_for(_frame((float("nan"), 0.0, 0.0))) is None
    assert provider.stats()["failures"] == 1


def test_a_lookahead_over_a_straight_reports_a_straight(stadium):
    provider = CurvatureProvider(stadium)
    # 90 m from mid-straight stays on the straight; the arc begins at 200 m.
    assert provider.max_curvature_within(STRAIGHT_S, 90.0, step_m=2.0) == pytest.approx(
        0.0, abs=1e-6
    )


def test_a_lookahead_that_reaches_the_corner_reports_it_with_its_sign(stadium):
    provider = CurvatureProvider(stadium)
    ahead = provider.max_curvature_within(STRAIGHT_S, 300.0, step_m=2.0)
    assert ahead == pytest.approx(ARC_CURVATURE, abs=1e-3)
    assert ahead < 0.0


def test_a_zero_lookahead_reports_the_curvature_here(stadium):
    provider = CurvatureProvider(stadium)
    assert provider.max_curvature_within(ARC_S, 0.0, step_m=2.0) == pytest.approx(
        ARC_CURVATURE, abs=1e-3
    )


def test_the_lookahead_is_sampled_on_the_documented_grid(stadium):
    provider = CurvatureProvider(stadium)
    s0, lookahead, step = 100.0, 300.0, 2.0
    steps = max(1, int(math.ceil(lookahead / step)))
    manual = max(
        (stadium.sample_at_s(s0 + lookahead * i / steps).curvature for i in range(steps + 1)),
        key=abs,
    )
    assert provider.max_curvature_within(s0, lookahead, step) == manual


def test_a_coarse_step_can_step_over_a_short_corner(tight_arc):
    # A 157 m arc inside a 250 m window: sampling only the two ends lands on the straights
    # either side and reports a straight, which is exactly the failure a policy relying on
    # this feature would meet. Measured, not assumed.
    provider = CurvatureProvider(tight_arc)
    assert provider.max_curvature_within(140.0, 250.0, step_m=250.0) == pytest.approx(0.0)
    assert provider.max_curvature_within(140.0, 250.0, step_m=2.0) == pytest.approx(
        -0.04, abs=1e-3
    )


def test_a_non_positive_step_uses_the_geometry_search(tight_arc):
    provider = CurvatureProvider(tight_arc)
    assert provider.max_curvature_within(140.0, 250.0, step_m=0.0) == pytest.approx(
        -0.04, abs=1e-3
    )


def test_the_plain_callable_form_behaves_the_same(stadium):
    provider = make_curvature_provider(stadium)
    assert provider(*stadium.position_at_s(ARC_S)) == pytest.approx(
        ARC_CURVATURE, abs=CURVATURE_TOLERANCE
    )


def test_the_provider_reports_the_circuit_it_is_measuring(stadium):
    assert "mock_stadium" in repr(CurvatureProvider(stadium))
    assert "mock_stadium" in CurvatureProvider(stadium).geometry.describe()


def test_a_position_on_the_line_is_available_by_arc_length(stadium):
    for s_m, expected in ((STRAIGHT_S, 0.0), (ARC_S, ARC_CURVATURE)):
        x, y, z = stadium.position_at_s(s_m)
        assert stadium.project(x, y, z).s_m == pytest.approx(s_m, abs=1.0)
        assert CurvatureProvider(stadium)(x, y, z) == pytest.approx(
            expected, abs=CURVATURE_TOLERANCE
        )


def test_a_position_is_measured_the_same_at_every_lap_distance(stadium):
    # Arc length wraps, so the same corner must give the same curvature whether the lap is
    # measured from the start or from halfway round.
    provider = CurvatureProvider(stadium)
    s0 = stadium.position_at_s(ARC_S)
    s1 = stadium.position_at_s(ARC_S + stadium.length_m)
    assert s1 == pytest.approx(s0)
    assert provider(*s1) == provider(*s0)


def test_the_seam_reports_a_blend_where_the_line_really_changes_direction(stadium):
    # The start/finish line sits on a straight but the loop closes onto an arc, so the 15
    # sample fit window straddles a genuine discontinuity and reports a blend over the first
    # few metres. This is the correct answer for a centred window, not a defect, and it is
    # pinned here so a future change does not "fix" it by shortening the window.
    assert stadium.sample_at_s(0.0).curvature == pytest.approx(-0.0057, abs=5e-4)
    assert stadium.sample_at_s(10.0).curvature == pytest.approx(0.0, abs=1e-6)
    assert stadium.sample_at_s(50.0).curvature == pytest.approx(0.0, abs=1e-6)


def test_a_provider_drives_a_real_adapter_end_to_end(stadium):
    from apexrl.telemetry.f1_2021 import synthetic as S
    from apexrl.telemetry.f1_2021.adapter import F1_2021Adapter

    provider = CurvatureProvider(stadium, max_distance_m=5.0)
    adapter = F1_2021Adapter(control_scale="percent")
    adapter.curvature_provider = provider
    for builder in (
        S.build_session_packet,
        S.build_participants_packet,
        S.build_lap_data_packet,
        S.build_car_telemetry_packet,
        S.build_car_status_packet,
    ):
        adapter.process_datagram(builder())

    on_corner = adapter.process_datagram(
        S.build_motion_packet(position=stadium.position_at_s(ARC_S))
    )
    assert on_corner is not None and on_corner.valid, on_corner.invalid_reason
    assert on_corner.curvature == pytest.approx(ARC_CURVATURE, abs=CURVATURE_TOLERANCE)

    # The same adapter with the car in the gravel must not report the line's curvature.
    x, y, z = stadium.position_at_s(STRAIGHT_S)
    off_track = adapter.process_datagram(S.build_motion_packet(position=(x, y + 60.0, z)))
    assert off_track is not None and off_track.valid
    assert off_track.curvature is None
    assert provider.stats()["off_line"] == 1


def _frame(position, *, valid: bool = True, car_yaw: float | None = None) -> TelemetryFrame:
    return TelemetryFrame(
        valid=valid,
        world_position=tuple(position),
        yaw_rad=0.0 if car_yaw is None else car_yaw,
    )
