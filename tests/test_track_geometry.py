"""Tests for the track reference-line geometry.

The stadium loop has analytically known geometry, so these tests assert real
tolerances against real numbers rather than comparing the implementation against
itself. If curvature recovery, arc-length parametrisation or the spatial index breaks,
these fail.
"""

from __future__ import annotations

import json
import math

import pytest

from apexrl.telemetry.base import TelemetryFrame
from apexrl.tracks import (
    MAX_PLAUSIBLE_CURVATURE,
    GeometryError,
    LapRecorder,
    TrackGeometry,
    wrap_angle,
)

# A stadium with a 100 m radius: curvature is 0.01 1/m on both arcs, 0 on the straights.
RADIUS = 100.0
STRAIGHT = 200.0
ANALYTIC_LENGTH = 2 * STRAIGHT + 2 * math.pi * RADIUS


@pytest.fixture(scope="module")
def stadium() -> TrackGeometry:
    return TrackGeometry.stadium_loop(radius_m=RADIUS, straight_m=STRAIGHT, spacing_m=1.0)


# --------------------------------------------------------------------------- #
# Recovered geometry versus the analytic circuit
# --------------------------------------------------------------------------- #


def test_lap_length_matches_the_analytic_circuit(stadium):
    assert stadium.length_m == pytest.approx(ANALYTIC_LENGTH, abs=1.0)


def test_curvature_on_the_arcs_matches_one_over_radius(stadium):
    """The whole point of the module: curvature recovered from positions is correct.

    Away from the two straight-to-corner junctions the fit must reproduce ``1/R`` to a
    few parts in a thousand. At a junction the curvature genuinely ramps between 0 and
    ``1/R``, so those samples are checked separately rather than being excused.
    """
    arcs = [k for k in stadium.curvatures if abs(k) > 0.002]
    assert arcs, "expected the stadium to contain curved sections"
    # This lap is driven clockwise, so both arcs are right-hand turns: negative.
    assert all(k < 0 for k in arcs)
    interior = [k for k in arcs if k < -0.0095]
    assert len(interior) > 600
    for k in interior:
        assert k == pytest.approx(-1.0 / RADIUS, abs=0.0005)


def test_curvature_never_invents_a_corner_tighter_than_the_true_one(stadium):
    """No sample may report a corner sharper than the real 100 m radius.

    This is the anti-regression check for the estimator: a three-point difference
    formula spikes at every curvature discontinuity, and a wider window has to remove
    those spikes rather than merely move them.
    """
    assert min(stadium.curvatures) >= -1.0 / RADIUS - 0.0006
    assert max(stadium.curvatures) <= 0.0


def test_curvature_ramps_smoothly_through_the_straight_to_corner_junction(stadium):
    """The transition is a short monotone ramp, not a step or a spike."""
    ramp = [k for k in stadium.curvatures if -0.0095 <= k < -0.0005]
    assert 8 <= len(ramp) <= 60
    # Every ramp value stays between a straight and the true corner: no overshoot.
    assert all(-1.0 / RADIUS - 0.0006 <= k < 0.0 for k in ramp)


def test_curvature_on_the_straights_is_essentially_zero(stadium):
    straights = [abs(k) for k in stadium.curvatures if k >= -0.0005]
    assert len(straights) > 300
    assert max(straights) < 0.001


def test_analytic_curvature_never_hits_the_safety_clamp(stadium):
    """A clamp hit would mean the generator or the smoothing is broken, not the data."""
    assert max(abs(k) for k in stadium.curvatures) < MAX_PLAUSIBLE_CURVATURE - 1e-9


def test_both_arcs_are_present_and_cover_the_expected_fraction(stadium):
    """Each semicircle is pi*R long, so together they are half the lap."""
    curved_m = sum(1 for k in stadium.curvatures if abs(k) > 0.002) * stadium.spacing_m
    assert curved_m == pytest.approx(2 * math.pi * RADIUS, rel=0.05)


def test_heading_points_along_the_line_of_travel(stadium):
    """Heading must agree with the direction the samples actually run."""
    for i in (0, 50, 300, 600, 900):
        heading = stadium.sample_at_s(i * stadium.spacing_m).heading_rad
        point = stadium.points[i]
        nxt = stadium.points[(i + 1) % stadium.num_samples]
        expected = math.atan2(nxt[1] - point[1], nxt[0] - point[0])
        assert wrap_angle(heading - expected) == pytest.approx(0.0, abs=0.05)


# --------------------------------------------------------------------------- #
# Projection
# --------------------------------------------------------------------------- #


def test_projecting_a_point_on_the_line_reports_zero_offset(stadium):
    for index in (0, 137, 512, 900):
        point = stadium.points[index]
        projection = stadium.project(*point)
        assert projection.lateral_offset_m == pytest.approx(0.0, abs=0.05)
        assert projection.distance_to_line_m == pytest.approx(0.0, abs=0.05)
        assert projection.index == pytest.approx(index, abs=2)


def test_lateral_offset_is_positive_to_the_left(stadium):
    """A point offset along the left normal must report a positive offset."""
    point = stadium.points[200]
    projection = stadium.project(*point)
    left_normal = (-math.sin(projection.heading_rad), math.cos(projection.heading_rad))
    shifted = (point[0] + left_normal[0] * 5.0, point[1] + left_normal[1] * 5.0, 0.0)
    assert stadium.project(*shifted).lateral_offset_m == pytest.approx(5.0, abs=0.1)
    right = (point[0] - left_normal[0] * 5.0, point[1] - left_normal[1] * 5.0, 0.0)
    assert stadium.project(*right).lateral_offset_m == pytest.approx(-5.0, abs=0.1)


def test_projection_reports_distance_for_a_point_far_off_track(stadium):
    """A point well outside the circuit must report a large, honest distance.

    Offset by 250 m diagonally it can land nearer a *different* part of the circuit, so
    this uses a point far outside the bounding box where the answer is unambiguous.
    """
    projection = stadium.project(5000.0, 5000.0)
    assert projection.distance_to_line_m > 4000.0
    assert abs(projection.lateral_offset_m) > 4000.0
    # And a small offset must not be inflated by the spatial index.
    point = stadium.points[300]
    near = stadium.project(point[0], point[1])
    assert near.distance_to_line_m < stadium.spacing_m


def test_arc_length_advances_monotonically_around_the_loop(stadium):
    previous = stadium.project(*stadium.points[0]).s_m
    for index in range(1, 200):
        current = stadium.project(*stadium.points[index]).s_m
        assert current > previous
        previous = current


def test_projection_wraps_across_the_start_finish_line(stadium):
    """The seam is not a special case: s must wrap rather than jump or clamp."""
    just_before = stadium.project(*stadium.points[-3]).s_m
    just_after = stadium.project(*stadium.points[3]).s_m
    assert just_before > stadium.length_m * 0.99
    assert just_after < 10.0


def test_heading_error_wraps_into_plus_minus_pi(stadium):
    """A car pointing the opposite way must read as a half-turn, not as zero or 2 pi."""
    point = stadium.points[400]
    heading = stadium.project(*point).heading_rad
    opposite = stadium.project(*point, car_yaw=heading + math.pi)
    # Wrapping maps +pi onto -pi; both describe the same 180 degree disagreement.
    assert abs(opposite.heading_error_rad) == pytest.approx(math.pi, abs=0.05)
    assert stadium.project(*point, car_yaw=heading).heading_error_rad == pytest.approx(
        0.0, abs=0.05
    )
    # And a small error keeps its sign, which is what a steering correction needs.
    left = stadium.project(*point, car_yaw=heading + 0.2)
    assert left.heading_error_rad == pytest.approx(0.2, abs=0.05)


def projection_yaw(point, geometry: TrackGeometry) -> float:
    """Heading of the reference line at the sample nearest ``point``."""
    return geometry.project(*point).heading_rad


def test_curvature_at_matches_the_adapter_provider_signature(stadium):
    """``curvature_at(x, y, z)`` is what F1_2021Adapter expects as a provider."""
    for index in (100, 480, 700):
        point = stadium.points[index]
        assert stadium.curvature_at(*point) == pytest.approx(
            stadium.project(*point).curvature
        )
    on_arc = [i for i, k in enumerate(stadium.curvatures) if k < -0.0095]
    assert stadium.curvature_at(*stadium.points[on_arc[0]]) < 0


def test_curvature_profile_reports_lookahead_in_order(stadium):
    """A policy needs the corner it is about to reach, not the one it is in.

    Each entry is the curvature a given distance further along the lap, so the values
    must be ordered by lookahead. On the 181 m top straight, a 100 m lookahead only sees
    a corner once the car is within 100 m of its end, and never before.
    """
    first_straight, last_straight = 524, 704
    assert all(stadium.curvatures[i] == 0.0 for i in (first_straight, last_straight))
    s_start = stadium.project(*stadium.points[first_straight]).s_m

    # At the start of the straight a 100 m lookahead must not see a corner yet.
    early = stadium.curvature_profile(s_start, [0.0, 10.0, 50.0, 100.0])
    assert early == [0.0, 0.0, 0.0, 0.0]

    # Near the end of the straight it must, and the nearer samples must see it first.
    s_late = stadium.project(*stadium.points[last_straight - 20]).s_m
    late = stadium.curvature_profile(s_late, [0.0, 10.0, 50.0, 100.0])
    assert len(late) == 4
    assert late[0] == 0.0
    assert late[-1] < -0.005
    # Ordered by lookahead, allowing for float noise: 50 m and 100 m ahead are both deep
    # in the corner and agree to eight decimal places, not exactly.
    for nearer, further in zip(late, late[1:]):
        assert abs(further) >= abs(nearer) - 1e-6


def test_max_curvature_reports_magnitude_with_the_right_sign(stadium):
    """The worst curvature within the lookahead, not the current one."""
    straight_index = next(
        i for i in range(400, 700) if stadium.curvatures[i] == 0.0
    )
    s_straight = stadium.project(*stadium.points[straight_index]).s_m
    on_arc_index = next(i for i, k in enumerate(stadium.curvatures) if k < -0.0095)
    s_arc = stadium.project(*stadium.points[on_arc_index]).s_m

    # Standing on the arc, the worst curvature ahead is this corner.
    assert stadium.max_curvature(s_arc, lookahead_m=50.0) < 0
    assert abs(stadium.max_curvature(s_arc, lookahead_m=50.0)) == pytest.approx(
        1.0 / RADIUS, rel=0.05
    )
    # Standing on the straight with the corner in range, the corner is what matters.
    assert abs(stadium.max_curvature(s_straight, lookahead_m=400.0)) == pytest.approx(
        1.0 / RADIUS, rel=0.05
    )
    # And with a lookahead too short to reach a corner, nothing is invented.
    assert stadium.max_curvature(s_straight, lookahead_m=1.0) == pytest.approx(0.0, abs=1e-6)


def test_spatial_index_agrees_with_brute_force_on_random_queries(stadium):
    """The grid is only a filter, so its answers must equal an exhaustive search."""
    points = stadium.points
    for i in range(400):
        angle = i * 0.37
        radius = 40.0 + (i % 11) * 30.0
        x = 120.0 * math.cos(angle) - 100.0 + radius * math.cos(angle * 1.7)
        y = radius * math.sin(angle * 1.7)
        fast = stadium.project(x, y)
        best_index, best_d2 = -1, math.inf
        for index, point in enumerate(points):
            d2 = (x - point[0]) ** 2 + (y - point[1]) ** 2
            if d2 < best_d2:
                best_d2, best_index = d2, index
        brute = stadium.project(*points[best_index])
        assert abs(fast.s_m - brute.s_m) < 2 * stadium.spacing_m or (
            abs(fast.s_m - brute.s_m) > stadium.length_m - 2 * stadium.spacing_m
        )
        assert fast.distance_to_line_m == pytest.approx(math.sqrt(best_d2), abs=1.0)


def test_tight_corners_are_not_flattened_by_the_fit_window():
    """A wide fit window must not round off a genuine hairpin.

    The window is set wide to reject the wander of a real driven line, which is only safe
    because a symmetric window centred inside an arc still fits that arc exactly. This
    pins that down at the tight end, where it would be easiest to lose.
    """
    for radius in (20.0, 30.0, 50.0):
        geometry = TrackGeometry.stadium_loop(
            radius_m=radius, straight_m=4.0 * radius, spacing_m=1.0
        )
        peak = min(geometry.curvatures)
        assert peak == pytest.approx(-1.0 / radius, rel=0.02), radius
    # Below the clamp radius the value is capped, and capping is the documented behaviour
    # rather than a silent overshoot.
    hairpin = TrackGeometry.stadium_loop(radius_m=15.0, straight_m=60.0, spacing_m=1.0)
    assert min(hairpin.curvatures) == pytest.approx(-MAX_PLAUSIBLE_CURVATURE)


def test_curvature_survives_the_wander_of_a_driven_line(stadium):
    """Regression guard: wander must not turn into curvature spikes.

    A driven line does not sit on the ideal path, it wanders within its corridor. Fitting
    curvature to a wandering line without smoothing the *resampled* line produced hundreds
    of samples beyond 0.03 1/m on this clean circuit - far past the true 0.01 and into the
    range that a reward term or a controller would read as a wall. 0.3 m of wander is
    roughly what a car does between the kerb and the apex.
    """
    import random

    base = list(stadium.points)
    rng = random.Random(20240607)
    wandered = [
        (x + rng.gauss(0.0, 0.3), y + rng.gauss(0.0, 0.3), z) for x, y, z in base
    ]
    geometry = TrackGeometry.from_points(
        wandered, spacing_m=1.0, name="wandered", source="recorded lap 7"
    )
    spikes = [k for k in geometry.curvatures if k < -0.03]
    assert len(spikes) < 25, f"{len(spikes)} curvature spikes from 0.3 m of wander"
    # Nothing may run away into the clamp, which a controller would read as a wall.
    assert max(abs(k) for k in geometry.curvatures) < MAX_PLAUSIBLE_CURVATURE

    # The corners must still be measured correctly. The *median* is asserted rather than
    # the minimum: over a thousand samples the worst is an extreme-value statistic and
    # wanders with the noise seed, whereas the median is what every observation actually
    # reads off the line.
    arc = sorted(k for k in geometry.curvatures if k < -0.005)
    assert len(arc) > 500
    median = arc[len(arc) // 2]
    assert median == pytest.approx(-1.0 / RADIUS, rel=0.25)


def _adapter_frame(geometry: TrackGeometry, world_position):
    """Drive the real adapter with real synthetic packets, position given."""
    from apexrl.telemetry.f1_2021 import synthetic as S
    from apexrl.telemetry.f1_2021.adapter import F1_2021Adapter

    adapter = F1_2021Adapter(control_scale="percent")
    adapter.curvature_provider = geometry.curvature_at
    for builder in (
        S.build_session_packet,
        S.build_participants_packet,
        S.build_lap_data_packet,
        S.build_car_telemetry_packet,
        S.build_car_status_packet,
        S.build_car_damage_packet,
    ):
        adapter.process_datagram(builder())
    return adapter.process_datagram(S.build_motion_packet(position=world_position))


def test_geometry_feeds_the_adapter_curvature_provider_end_to_end(stadium):
    """The real production wiring: geometry into the adapter, no mocks.

    ``curvature_provider`` is the seam that lets the adapter put track curvature on a
    frame, so this exercises the exact call the live system will make, and checks the
    frame carries the curvature of the circuit at the car's actual position.
    """
    arc_point = stadium.points[
        next(i for i, k in enumerate(stadium.curvatures) if k < -0.0095)
    ]
    straight_point = stadium.points[524]

    on_corner = _adapter_frame(stadium, arc_point)
    assert on_corner is not None and on_corner.valid, on_corner.invalid_reason
    assert on_corner.curvature == pytest.approx(-1.0 / RADIUS, rel=0.05)

    on_straight = _adapter_frame(stadium, straight_point)
    assert on_straight is not None and on_straight.valid
    assert on_straight.curvature == pytest.approx(0.0, abs=1e-6)

    # A position nowhere near the circuit must not crash the provider path.
    off_track = _adapter_frame(stadium, (5000.0, 5000.0, 0.0))
    assert off_track is not None
    assert off_track.curvature is None or math.isfinite(off_track.curvature)


# --------------------------------------------------------------------------- #
# Construction edge cases
# --------------------------------------------------------------------------- #


def test_coincident_samples_do_not_produce_infinite_curvature():
    """A stationary car must not create zero-length segments and NaN curvature."""
    points = []
    for i in range(400):
        points.append((float(i) * 2.0, 0.0, 0.0))
        points.append((float(i) * 2.0, 0.0, 0.0))  # duplicate at the same spot
    points.append((0.0, 0.0, 0.0))  # and a lap that closes on itself
    geometry = TrackGeometry.from_points(points, spacing_m=1.0, smooth_positions=1)
    assert all(math.isfinite(k) for k in geometry.curvatures)
    assert max(abs(k) for k in geometry.curvatures) <= MAX_PLAUSIBLE_CURVATURE


def test_too_few_distinct_points_is_an_explicit_error():
    with pytest.raises(GeometryError, match="distinct positions"):
        TrackGeometry.from_points([(0.0, 0.0, 0.0)] * 50)


def test_a_car_that_never_moved_cannot_produce_geometry():
    with pytest.raises(GeometryError):
        TrackGeometry.from_points([(12.0, 34.0, 0.0)] * 200)


def test_spacing_finer_than_the_path_is_rejected_clearly():
    """Asking for 5 m samples from a 2 m path cannot produce a usable line."""
    with pytest.raises(GeometryError, match="coarser spacing"):
        TrackGeometry.from_points(
            [(float(i) * 0.2, 0.0, 0.0) for i in range(11)], spacing_m=5.0
        )


def test_open_path_is_supported_for_straight_line_segments():
    """An open path must keep its true length.

    Smoothing an open path with clamped edges replicated the endpoints and dragged them
    inward, quietly shortening a 495 m straight to 491.7 m. Every length derived from
    the line, and therefore every lap-time and progress feature, would have been wrong.
    """
    geometry = TrackGeometry.from_points(
        [(float(i) * 5.0, 0.0, 0.0) for i in range(100)], spacing_m=1.0, closed=False
    )
    assert geometry.length_m == pytest.approx(495.0, abs=0.5)
    assert geometry.points[0][0] == pytest.approx(0.0, abs=0.5)
    assert max(abs(k) for k in geometry.curvatures) < 0.01


# --------------------------------------------------------------------------- #
# Persistence
# --------------------------------------------------------------------------- #


def test_save_and_load_round_trip_is_exact(stadium, tmp_path):
    path = stadium.save(tmp_path / "stadium.json")
    loaded = TrackGeometry.load(path)
    assert loaded.name == stadium.name
    assert loaded.num_samples == stadium.num_samples
    assert loaded.length_m == pytest.approx(stadium.length_m)
    assert loaded.points == stadium.points
    assert loaded.curvatures == pytest.approx(stadium.curvatures, abs=1e-9)
    # And it still answers queries identically.
    point = stadium.points[321]
    assert loaded.project(*point).s_m == pytest.approx(stadium.project(*point).s_m)


def test_saved_file_is_plain_json_with_provenance(stadium, tmp_path):
    path = stadium.save(tmp_path / "stadium.json")
    payload = json.loads(path.read_text(encoding="utf-8"))
    assert payload["format_version"] == 1
    assert payload["source"] == "analytic"
    assert payload["name"] == "mock_stadium"
    assert len(payload["points"]) == stadium.num_samples
    assert "created_unix" in payload


def test_loading_an_unknown_version_fails_loudly(tmp_path):
    path = tmp_path / "future.json"
    path.write_text(json.dumps({"format_version": 99, "points": [], "curvatures": []}))
    with pytest.raises(GeometryError, match="Unsupported geometry format version"):
        TrackGeometry.load(path)


def test_loading_a_missing_file_fails_loudly(tmp_path):
    with pytest.raises(GeometryError, match="No saved geometry"):
        TrackGeometry.load(tmp_path / "nope.json")


def test_length_discrepancy_against_the_games_track_length():
    """A driven line is longer than the centre line; a short one is a broken lap."""
    geometry = TrackGeometry.from_points(
        TrackGeometry.stadium_loop(radius_m=RADIUS, straight_m=STRAIGHT).points,
        spacing_m=1.0,
        game_track_length_m=ANALYTIC_LENGTH - 400.0,
        name="truncated",
    )
    assert geometry.length_discrepancy_m() > 0
    short = TrackGeometry.from_points(
        TrackGeometry.stadium_loop(radius_m=RADIUS, straight_m=STRAIGHT).points,
        spacing_m=1.0,
        game_track_length_m=10_000.0,
        name="too_short",
    )
    assert short.length_discrepancy_m() < 0
    assert TrackGeometry.stadium_loop().length_discrepancy_m() is None


# --------------------------------------------------------------------------- #
# Lap recorder
# --------------------------------------------------------------------------- #


def _frame(x: float, y: float, **kwargs) -> TelemetryFrame:
    """A valid, on-track frame at a world position."""
    defaults = dict(
        mode="LIVE",
        source="test",
        valid=True,
        speed_kmh=200.0,
        throttle=0.5,
        brake=0.0,
        steering=0.0,
        gear=5,
        rpm=9000.0,
        world_position=(x, y, 0.0),
        track_length_m=1.0,
    )
    defaults.update(kwargs)
    return TelemetryFrame(**defaults)


def _drive_lap(recorder: LapRecorder, geometry: TrackGeometry, step: int = 1) -> object:
    """Offer every sample of ``geometry`` to ``recorder``, then close the lap.

    Offering the samples and stopping one interval short of the start is the realistic
    case: the game has not yet reported the next lap, so the caller closes it.
    """
    for index in range(0, geometry.num_samples, step):
        point = geometry.points[index]
        recorder.offer(_frame(point[0], point[1]))
    return recorder.finish()


def test_recorder_builds_geometry_from_a_complete_lap(stadium):
    recorder = LapRecorder(
        track_length_m=stadium.length_m, name="stadium", spacing_m=1.0
    )
    result = _drive_lap(recorder, stadium)
    assert result is not None
    assert result.ok
    assert result.geometry is not None
    assert result.geometry.num_samples == pytest.approx(stadium.num_samples, rel=0.05)
    # The rebuilt line must reproduce the driven path, not merely be a plausible length.
    probe = stadium.points[400]
    assert result.geometry.project(*probe).s_m == pytest.approx(400.0, abs=2.0)
    assert result.geometry.project(*probe).distance_to_line_m < 1.0


def test_recorder_does_not_finish_a_lap_that_has_not_closed(stadium):
    """Distance alone must not complete a lap.

    ``m_trackLength`` is the centre-line length, while a driven line is normally one to
    three per cent longer. Finishing on distance alone therefore stopped a couple of
    per cent short of the line, leaving a permanent gap at the seam.
    """
    recorder = LapRecorder(track_length_m=stadium.length_m, name="stadium")
    reached = None
    for index in range(stadium.num_samples):
        point = stadium.points[index]
        result = recorder.offer(_frame(point[0], point[1]))
        if result is not None:
            reached = index
            break
    assert reached is None, "the recorder finished a lap that had not closed"
    # It is still recording, and closing the loop now completes it.
    final = recorder.finish()
    assert final.ok
    assert final.distance_m == pytest.approx(stadium.length_m, rel=0.02)


def test_recorder_rejects_a_lap_that_stops_short(stadium):
    recorder = LapRecorder(
        track_length_m=stadium.length_m, name="stadium", spacing_m=1.0
    )
    for index in range(0, int(stadium.num_samples * 0.5)):
        point = stadium.points[index]
        recorder.offer(_frame(point[0], point[1]))
    result = recorder.finish()
    assert not result.ok
    assert result.geometry is None
    assert "covered only" in result.reason


def test_recorder_rejects_a_long_lap_that_never_closes(stadium):
    """Enough distance to satisfy the length check, but the loop never shut.

    Driving a lap 95% of the way round and stopping satisfies ``m_trackLength`` but
    leaves a 50 m gap. The seam check has to catch it.
    """
    recorder = LapRecorder(track_length_m=stadium.length_m, name="stadium")
    for index in range(0, int(stadium.num_samples * 0.95)):
        point = stadium.points[index]
        recorder.offer(_frame(point[0], point[1]))
    result = recorder.finish()
    assert not result.ok
    assert "does not close" in result.reason


def test_recorder_rejects_a_lap_with_a_teleport(stadium):
    recorder = LapRecorder(track_length_m=stadium.length_m, name="stadium", spacing_m=1.0)
    result = None
    for index in range(0, stadium.num_samples - 1):
        point = stadium.points[index]
        result = recorder.offer(_frame(point[0], point[1]))
        if index == 100:
            # A 5 km jump: a respawn or a session change, not a driven line.
            recorder.offer(_frame(point[0] + 5000.0, point[1] + 5000.0))
    final = recorder.finish()
    assert not final.ok
    assert "continuous" in final.reason or "covered only" in final.reason
    del result


def test_recorder_ignores_invalid_and_pit_frames(stadium):
    recorder = LapRecorder(track_length_m=stadium.length_m, name="stadium")
    assert recorder.offer(_frame(0.0, 0.0, valid=False, invalid_reason="stale")) is None
    assert recorder.offer(_frame(0.0, 0.0, pit_status=2)) is None
    assert recorder.samples_seen == 2
    assert recorder.laps_completed == 0


def test_recorder_reports_progress_and_finishes_a_lap(stadium):
    seen: list[float] = []
    recorder = LapRecorder(
        track_length_m=stadium.length_m,
        name="stadium",
        on_progress=seen.append,
    )
    result = _drive_lap(recorder, stadium)
    assert result is not None and result.ok
    assert seen, "expected progress callbacks"
    assert max(seen) > 99.0


def test_recorder_survives_a_broken_progress_callback(stadium):
    def broken(percentage: float) -> None:
        raise RuntimeError("display is closed")

    recorder = LapRecorder(
        track_length_m=stadium.length_m, name="stadium", on_progress=broken
    )
    result = _drive_lap(recorder, stadium)
    assert result is not None and result.ok


def test_recorder_finish_with_no_lap_in_progress_is_explicit():
    result = LapRecorder(track_length_m=1000.0, name="empty").finish()
    assert not result.ok
    assert result.reason == "no lap in progress"


def test_recorder_can_be_abandoned(stadium):
    recorder = LapRecorder(track_length_m=stadium.length_m, name="stadium")
    for index in range(50):
        point = stadium.points[index]
        recorder.offer(_frame(point[0], point[1]))
    result = recorder.abandon("driver exited")
    assert not result.ok
    assert result.reason == "driver exited"
    assert result.distance_m > 0.0
