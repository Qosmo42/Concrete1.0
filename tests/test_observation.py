"""Tests for the observation vector.

The properties checked here are the ones a policy silently depends on: fixed length,
finite values, values inside the declared Box, and a layout that cannot drift out of
sync with the configuration. A regression in any of them would not crash a training
run -- it would just make it learn nonsense, which is far harder to notice.
"""

from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
import pytest
from gymnasium import spaces

from apexrl.control.actions import ControlAction
from apexrl.environment.observation import (
    DEFAULT_LOOKAHEAD_M,
    ObservationBuilder,
    ObservationConfig,
    ObservationError,
    ObservationSpec,
)
from apexrl.telemetry.base import TelemetryFrame
from apexrl.tracks.geometry import TrackGeometry, TrackProjection
from apexrl.tracks.provider import CurvatureProvider

#: Fixed-width named field, so a silent layout change fails loudly.
SENTINEL = TelemetryFrame(
    speed_kmh=200.0,
    throttle=0.7,
    brake=0.1,
    steering=0.3,
    gear=5,
    rpm=9000.0,
    drs=1,
    clutch=0,
    lap_distance_m=100.0,
    lap_percentage=40.0,
    current_lap_num=2,
    sector=1,
    current_lap_time_s=30.0,
    last_lap_time_s=88.0,
    best_lap_time_s=87.0,
    sector_times_s=(28.0, 30.0, 30.0),
    total_distance_m=1200.0,
    session_time_s=300.0,
    session_type=10,
    track_id=7,
    track_length_m=5000.0,
    weather=0,
    total_laps=5,
    pit_status=0,
    driver_status=0,
    lap_valid=True,
    world_position=(0.0, 0.0, 3.0),
    local_velocity=(80.0, 4.0, 0.0),
    world_velocity=(80.0, 4.0, 0.0),
    yaw_rad=0.0,
    pitch_rad=0.0,
    roll_rad=0.0,
    angular_velocity=(0.0, 0.0, 0.5),
    acceleration=(0.0, 12.0, -9.8),
    front_wheels_angle_rad=0.2,
    wheel_speed_kph=(200.0, 200.0, 198.0, 198.0),
    wheel_slip=(0.1, 0.1, 0.2, 0.2),
    surface_types=(0, 0, 0, 0),
    tyre_compound="medium",
    fuel_in_tank_kg=80.0,
    fuel_remaining_laps=3.0,
    ers_store_energy=3.0,
    damage={},
    curvature=None,
    valid=True,
    invalid_reason=None,
    mode="driving",
    source="unit-test",
    extra={},
)


def frame_at(x: float, y: float, yaw: float = 0.0, **overrides) -> TelemetryFrame:
    """A sentinel frame repositioned on the track plane."""
    return replace(SENTINEL, world_position=(x, y, 3.0), yaw_rad=yaw, **overrides)


def stadium(radius_m: float = 200.0, straight_m: float = 400.0) -> TrackGeometry:
    return TrackGeometry.stadium_loop(
        radius_m=radius_m, straight_m=straight_m, spacing_m=1.0
    )


def provider_for(geometry: TrackGeometry, max_distance_m: float = 25.0) -> CurvatureProvider:
    return CurvatureProvider(geometry, max_distance_m=max_distance_m)


def on_line(geometry: TrackGeometry, s_m: float) -> TelemetryFrame:
    x, y, _ = geometry.position_at_s(s_m)
    return frame_at(x, y)


def off_line(geometry: TrackGeometry, s_m: float, offset_m: float) -> TelemetryFrame:
    """A frame displaced ``offset_m`` left of the line, perpendicular to it.

    Nudging along the line's own normal matters: a world-axis offset would move the car
    sideways and forwards at once, so the signed lateral offset and the unsigned
    distance to the line would no longer be comparable.
    """
    x, y, _ = geometry.position_at_s(s_m)
    heading = geometry.sample_at_s(s_m).heading_rad
    normal_x, normal_y = -math.sin(heading), math.cos(heading)
    return frame_at(x + normal_x * offset_m, y + normal_y * offset_m, yaw=heading)


class TestObservationConfig:
    def test_defaults_are_physically_sane(self):
        config = ObservationConfig()
        assert config.speed_max_kmh == 372.0
        assert config.max_curvature == 0.05
        assert config.gear_max == 8
        assert config.lookahead_m == DEFAULT_LOOKAHEAD_M

    def test_speed_reference_is_kmh_converted_to_mps(self):
        assert ObservationConfig(speed_max_kmh=360.0).speed_ref_mps == pytest.approx(100.0)

    @pytest.mark.parametrize(
        "field",
        [
            "speed_max_kmh",
            "yaw_rate_ref",
            "steering_angle_ref_rad",
            "lateral_accel_ref",
            "rpm_ref",
            "track_half_width_m",
            "off_track_ref_m",
            "max_curvature",
        ],
    )
    @pytest.mark.parametrize("bad", [0.0, -1.0, math.inf, math.nan])
    def test_non_positive_scales_are_rejected(self, field, bad):
        with pytest.raises(ObservationError, match=field):
            ObservationConfig(**{field: bad})

    @pytest.mark.parametrize("bad", [0, -1, True, 2.5])
    def test_gear_max_must_be_a_positive_int(self, bad):
        with pytest.raises(ObservationError, match="gear_max"):
            ObservationConfig(gear_max=bad)

    def test_empty_lookahead_is_rejected(self):
        with pytest.raises(ObservationError, match="must not be empty"):
            ObservationConfig(lookahead_m=())

    def test_unsorted_lookahead_is_rejected(self):
        with pytest.raises(ObservationError, match="ascending"):
            ObservationConfig(lookahead_m=(20.0, 5.0))

    def test_duplicate_lookahead_is_rejected(self):
        with pytest.raises(ObservationError, match="repeat"):
            ObservationConfig(lookahead_m=(5.0, 5.0))

    def test_non_positive_lookahead_is_rejected(self):
        with pytest.raises(ObservationError, match="positive"):
            ObservationConfig(lookahead_m=(5.0, 0.0))

    def test_unknown_key_in_mapping_is_rejected(self):
        with pytest.raises(ObservationError, match="unknown observation config key"):
            ObservationConfig.from_mapping({"speed_max_kmh": 300.0, "spped_max_kmh": 300.0})

    def test_mapping_accepts_a_list_of_lookahead(self):
        assert ObservationConfig.from_mapping({"lookahead_m": [5.0, 10.0]}).lookahead_m == (5.0, 10.0)

    def test_mapping_rejects_a_scalar_lookahead(self):
        with pytest.raises(ObservationError, match="list"):
            ObservationConfig.from_mapping({"lookahead_m": 5.0})

    def test_config_is_immutable(self):
        config = ObservationConfig()
        with pytest.raises(Exception):
            config.speed_max_kmh = 1.0  # type: ignore[misc]


class TestObservationSpec:
    def test_size_is_fixed_for_the_default_config(self):
        spec = ObservationSpec.for_config(ObservationConfig())
        assert len(spec) == 21 + len(DEFAULT_LOOKAHEAD_M) == 29

    def test_names_are_unique(self):
        spec = ObservationSpec.for_config(ObservationConfig())
        assert len(set(spec.names)) == len(spec)

    def test_index_finds_named_features(self):
        spec = ObservationSpec.for_config(ObservationConfig())
        for name in spec.names:
            assert spec.names[spec.index(name)] == name

    def test_unknown_feature_name_is_rejected(self):
        with pytest.raises(ObservationError, match="unknown observation feature"):
            ObservationSpec.for_config(ObservationConfig()).index("not_a_feature")

    def test_lookahead_block_follows_the_configured_distances(self):
        spec = ObservationSpec.for_config(ObservationConfig(lookahead_m=(5.0, 10.0, 20.0)))
        labels = [n for n in spec.names if n.startswith("curvature_lookahead")]
        assert labels == [
            "curvature_lookahead_5m",
            "curvature_lookahead_10m",
            "curvature_lookahead_20m",
        ]
        assert len(spec) == 24

    def test_lookahead_block_length_tracks_the_config(self):
        builder = ObservationBuilder(ObservationConfig(lookahead_m=(7.0, 14.0)))
        assert builder.size == 23
        assert builder.build(SENTINEL).shape == (23,)

    def test_space_bounds_match_the_declared_layout(self):
        spec = ObservationSpec.for_config(ObservationConfig())
        space = spec.space()
        assert isinstance(space, spaces.Box)
        assert space.shape == (len(spec),)
        assert space.low[spec.index("speed")] == 0.0
        assert space.high[spec.index("speed")] == 1.0
        assert space.low[spec.index("prev_steering")] == -1.0
        assert space.low[spec.index("lateral_offset")] == -1.0

    def test_decimal_lookahead_labels_avoid_dots(self):
        spec = ObservationSpec.for_config(ObservationConfig(lookahead_m=(2.5,)))
        assert "curvature_lookahead_2p5m" in spec.names


class TestObservationBuilderShape:
    def test_returns_float32_of_declared_size(self):
        builder = ObservationBuilder()
        vector = builder.build(SENTINEL)
        assert vector.dtype == np.float32
        assert vector.shape == (builder.size,)

    def test_every_value_is_finite(self):
        assert np.all(np.isfinite(ObservationBuilder().build(SENTINEL)))

    def test_every_value_is_inside_the_declared_space(self):
        builder = ObservationBuilder(provider=provider_for(stadium()))
        space = builder.space()
        vector = builder.build(on_line(stadium(), 100.0))
        assert np.all(vector >= space.low)
        assert np.all(vector <= space.high)

    def test_absurd_telemetry_still_lands_inside_the_space(self):
        geometry = stadium()
        builder = ObservationBuilder(provider=provider_for(geometry))
        x, y, _ = geometry.position_at_s(50.0)
        crazy = frame_at(
            x,
            y,
            speed_kmh=1e9,
            local_velocity=(1e9, -1e9, 0.0),
            angular_velocity=(0.0, 0.0, 1e9),
            acceleration=(0.0, 1e9, 0.0),
            front_wheels_angle_rad=1e6,
            rpm=1e9,
            gear=99,
            lap_percentage=1e6,
        )
        space = builder.space()
        vector = builder.build(crazy)
        assert np.all(np.isfinite(vector))
        assert np.all(vector >= space.low)
        assert np.all(vector <= space.high)

    def test_non_finite_telemetry_does_not_poison_the_vector(self):
        builder = ObservationBuilder()
        broken = frame_at(0.0, 0.0, speed_kmh=math.nan, local_velocity=(math.inf, math.nan, 0.0))
        assert np.all(np.isfinite(builder.build(broken)))

    def test_an_invalid_frame_still_yields_a_valid_vector(self):
        builder = ObservationBuilder()
        vector = builder.build(frame_at(0.0, 0.0, valid=False, invalid_reason="stale"))
        assert np.all(np.isfinite(vector))
        assert vector.shape == (builder.size,)


class TestEgoFeatures:
    def test_kinematics_are_normalised_by_the_configured_scales(self):
        config = ObservationConfig()
        builder = ObservationBuilder(config)
        spec = builder.spec
        vector = builder.build(SENTINEL)
        assert vector[spec.index("velocity_forward")] == pytest.approx(
            80.0 / config.speed_ref_mps, abs=1e-5
        )
        assert vector[spec.index("velocity_lateral")] == pytest.approx(
            4.0 / config.speed_ref_mps, abs=1e-5
        )
        assert vector[spec.index("yaw_rate")] == pytest.approx(0.5 / 3.0, abs=1e-5)
        assert vector[spec.index("lateral_accel")] == pytest.approx(12.0 / 50.0, abs=1e-5)
        assert vector[spec.index("steering_angle")] == pytest.approx(0.2 / 0.5, abs=1e-5)
        assert vector[spec.index("gear")] == pytest.approx(5 / 8, abs=1e-5)
        assert vector[spec.index("speed")] == pytest.approx(200.0 / 372.0, abs=1e-5)
        assert vector[spec.index("rpm")] == pytest.approx(9000.0 / 15000.0, abs=1e-5)

    def test_sideslip_uses_the_car_frame_not_the_world_frame(self):
        builder = ObservationBuilder()
        spec = builder.spec
        forward = builder.build(frame_at(0.0, 0.0, local_velocity=(80.0, 0.0, 0.0)))
        sideways = builder.build(frame_at(0.0, 0.0, local_velocity=(80.0, 20.0, 0.0)))
        assert forward[spec.index("sideslip")] == pytest.approx(0.0, abs=1e-6)
        assert 0.1 < float(sideways[spec.index("sideslip")]) <= 1.0

    def test_sideslip_stays_finite_at_standstill(self):
        builder = ObservationBuilder()
        vector = builder.build(frame_at(0.0, 0.0, local_velocity=(0.0, 0.0, 0.0)))
        assert math.isfinite(float(vector[builder.spec.index("sideslip")]))

    def test_sideslip_is_opposite_for_equal_right_and_left_slip(self):
        builder = ObservationBuilder()
        spec = builder.spec
        left = builder.build(frame_at(0.0, 0.0, local_velocity=(60.0, 12.0, 0.0)))
        right = builder.build(frame_at(0.0, 0.0, local_velocity=(60.0, -12.0, 0.0)))
        assert left[spec.index("sideslip")] == pytest.approx(
            -float(right[spec.index("sideslip")]), abs=1e-6
        )

    def test_drs_and_lap_flags(self):
        builder = ObservationBuilder()
        spec = builder.spec
        vector = builder.build(SENTINEL)
        assert vector[spec.index("drs")] == 1.0
        assert vector[spec.index("lap_valid")] == 1.0
        assert vector[spec.index("lap_progress")] == pytest.approx(0.4, abs=1e-5)

    def test_invalid_lap_reads_as_zero(self):
        builder = ObservationBuilder()
        spec = builder.spec
        assert builder.build(frame_at(0.0, 0.0, lap_valid=False))[spec.index("lap_valid")] == 0.0


class TestPreviousActionFeatures:
    def test_default_previous_action_is_neutral(self):
        builder = ObservationBuilder()
        spec = builder.spec
        vector = builder.build(SENTINEL)
        assert vector[spec.index("prev_steering")] == 0.0
        assert vector[spec.index("prev_throttle")] == 0.0
        assert vector[spec.index("prev_brake")] == 0.0

    def test_previous_action_is_exposed(self):
        builder = ObservationBuilder()
        spec = builder.spec
        action = ControlAction(steering=-0.5, throttle=0.8, brake=0.2)
        vector = builder.build(SENTINEL, previous_action=action)
        assert vector[spec.index("prev_steering")] == pytest.approx(-0.5, abs=1e-6)
        assert vector[spec.index("prev_throttle")] == pytest.approx(0.8, abs=1e-6)
        assert vector[spec.index("prev_brake")] == pytest.approx(0.2, abs=1e-6)

    def test_builder_is_stateless_across_calls(self):
        builder = ObservationBuilder()
        first = builder.build(SENTINEL, previous_action=ControlAction(steering=0.9, throttle=1.0))
        second = builder.build(SENTINEL)
        assert not np.allclose(first, second)
        assert second[builder.spec.index("prev_steering")] == 0.0


class TestTrackFeatures:
    def test_no_provider_leaves_track_features_zero(self):
        builder = ObservationBuilder()
        spec = builder.spec
        vector = builder.build(SENTINEL)
        for name in (
            "has_track",
            "lateral_offset",
            "heading_error",
            "curvature",
            "distance_to_line",
            "off_track",
        ):
            assert vector[spec.index(name)] == 0.0, name

    def test_provider_populates_track_features(self):
        geometry = stadium()
        builder = ObservationBuilder(provider=provider_for(geometry))
        spec = builder.spec
        vector = builder.build(on_line(geometry, 100.0))
        assert vector[spec.index("has_track")] == 1.0
        assert vector[spec.index("lateral_offset")] == pytest.approx(0.0, abs=1e-3)
        assert vector[spec.index("distance_to_line")] == pytest.approx(0.0, abs=1e-3)

    def test_lateral_offset_and_distance_to_line_agree_on_a_straight(self):
        geometry = stadium()
        config = ObservationConfig(track_half_width_m=8.0, off_track_ref_m=20.0)
        builder = ObservationBuilder(config, provider_for(geometry))
        spec = builder.spec
        for offset in (2.0, 4.0, 8.0):
            vector = builder.build(off_line(geometry, 50.0, offset))
            assert float(vector[spec.index("lateral_offset")]) == pytest.approx(
                float(vector[spec.index("distance_to_line")]) * (20.0 / 8.0), abs=0.05
            ), f"offset {offset}"

    def test_both_offset_features_are_zero_exactly_on_the_line(self):
        geometry = stadium()
        builder = ObservationBuilder(provider=provider_for(geometry))
        spec = builder.spec
        vector = builder.build(on_line(geometry, 50.0))
        assert float(vector[spec.index("lateral_offset")]) == pytest.approx(0.0, abs=1e-3)
        assert float(vector[spec.index("distance_to_line")]) == pytest.approx(0.0, abs=1e-3)

    def test_lateral_offset_sign_is_consistent_with_the_geometry_convention(self):
        geometry = stadium()
        builder = ObservationBuilder(provider=provider_for(geometry))
        spec = builder.spec
        x, y, _ = geometry.position_at_s(100.0)
        left = builder.build(frame_at(x, y + 3.0))[spec.index("lateral_offset")]
        right = builder.build(frame_at(x, y - 3.0))[spec.index("lateral_offset")]
        assert float(left) == pytest.approx(-float(right), abs=0.05)
        assert abs(float(left)) > 0.1

    def test_heading_error_is_zero_when_the_car_points_along_the_line(self):
        geometry = stadium()
        builder = ObservationBuilder(provider=provider_for(geometry))
        x, y, _ = geometry.position_at_s(100.0)
        heading = geometry.sample_at_s(100.0).heading_rad
        vector = builder.build(frame_at(x, y, yaw=heading))
        assert float(vector[builder.spec.index("heading_error")]) == pytest.approx(0.0, abs=1e-3)

    def test_curvature_is_zero_on_a_straight(self):
        geometry = stadium(radius_m=200.0, straight_m=400.0)
        builder = ObservationBuilder(provider=provider_for(geometry))
        spec = builder.spec
        vector = builder.build(on_line(geometry, 20.0))
        assert float(vector[spec.index("curvature")]) == pytest.approx(0.0, abs=1e-3)
        for name in [n for n in builder.names if n.startswith("curvature_lookahead")]:
            assert float(vector[spec.index(name)]) == pytest.approx(0.0, abs=1e-3), name

    def test_lookahead_sees_a_corner_the_current_sample_does_not(self):
        geometry = stadium(radius_m=200.0, straight_m=400.0)
        config = ObservationConfig(lookahead_m=(5.0, 40.0, 180.0))
        builder = ObservationBuilder(config, provider_for(geometry))
        spec = builder.spec
        # s=300 is on the 400 m straight and the first corner only starts near s=406, so
        # the car is on a straight while the far look-ahead has already reached the corner.
        vector = builder.build(on_line(geometry, 300.0))
        assert float(vector[spec.index("curvature")]) == pytest.approx(0.0, abs=1e-4)
        assert float(vector[spec.index("curvature_lookahead_40m")]) == pytest.approx(0.0, abs=1e-4)
        assert abs(float(vector[spec.index("curvature_lookahead_180m")])) > 0.05

    def test_lookahead_matches_the_provider_exactly(self):
        geometry = stadium()
        config = ObservationConfig(lookahead_m=(5.0, 10.0, 20.0))
        provider = provider_for(geometry)
        builder = ObservationBuilder(config, provider)
        spec = builder.spec
        x, y, _ = geometry.position_at_s(60.0)
        vector = builder.build(frame_at(x, y))
        for distance in config.lookahead_m:
            expected = provider.curvature_at_s(60.0 + distance) / config.max_curvature
            label = f"curvature_lookahead_{distance:g}m"
            assert float(vector[spec.index(label)]) == pytest.approx(expected, abs=1e-3)

    def test_off_track_engages_beyond_the_reference_distance(self):
        geometry = stadium()
        builder = ObservationBuilder(
            ObservationConfig(off_track_ref_m=5.0), provider_for(geometry, max_distance_m=25.0)
        )
        spec = builder.spec
        x, y, _ = geometry.position_at_s(100.0)
        near = builder.build(frame_at(x, y + 2.0))
        far = builder.build(frame_at(x, y + 10.0))
        assert near[spec.index("off_track")] == 0.0
        assert far[spec.index("off_track")] == 1.0
        assert far[spec.index("has_track")] == 1.0

    def test_projection_is_always_available_so_a_lost_car_saturates_rather_than_vanishes(self):
        geometry = stadium()
        builder = ObservationBuilder(provider=provider_for(geometry, max_distance_m=5.0))
        spec = builder.spec
        near = builder.build(off_line(geometry, 100.0, 2.0))
        far = builder.build(off_line(geometry, 100.0, 60.0))
        assert near[spec.index("has_track")] == 1.0
        assert far[spec.index("has_track")] == 1.0
        assert abs(float(far[spec.index("lateral_offset")])) == 1.0
        assert float(far[spec.index("distance_to_line")]) == 1.0
        assert far[spec.index("off_track")] == 1.0

    def test_lateral_offset_grows_with_distance_from_the_line(self):
        geometry = stadium()
        builder = ObservationBuilder(provider=provider_for(geometry))
        spec = builder.spec
        offsets = [
            float(builder.build(off_line(geometry, 100.0, d))[spec.index("lateral_offset")])
            for d in (1.0, 3.0, 6.0, 9.0)
        ]
        assert offsets == sorted(offsets)
        assert offsets[0] < offsets[-1]

    def test_inside_geometry_range_still_reports_off_track(self):
        geometry = stadium()
        config = ObservationConfig(off_track_ref_m=5.0)
        builder = ObservationBuilder(config, provider_for(geometry, max_distance_m=25.0))
        spec = builder.spec
        vector = builder.build(off_line(geometry, 100.0, 10.0))
        assert vector[spec.index("has_track")] == 1.0
        assert vector[spec.index("off_track")] == 1.0

    def test_lookahead_provider_errors_become_straight(self):
        class PartiallyBroken:
            def projection_for(self, frame):
                return TrackProjection(
                    s_m=10.0,
                    lateral_offset_m=0.0,
                    heading_rad=0.0,
                    heading_error_rad=0.0,
                    curvature=0.0,
                    distance_to_line_m=0.0,
                    index=0,
                )

            def curvature_at_s(self, s_m):
                raise RuntimeError("geometry backend died")

        builder = ObservationBuilder(provider=PartiallyBroken())
        vector = builder.build(SENTINEL)
        assert np.all(np.isfinite(vector))
        for name in [n for n in builder.names if n.startswith("curvature_lookahead")]:
            assert vector[builder.spec.index(name)] == 0.0


class TestRepeatability:
    def test_the_same_input_always_produces_the_same_vector(self):
        geometry = stadium()
        builder = ObservationBuilder(provider=provider_for(geometry))
        frame = on_line(geometry, 42.0)
        first = builder.build(frame)
        for _ in range(3):
            assert np.array_equal(first, builder.build(frame))

    def test_no_dependence_on_the_frame_yaw_when_provider_is_absent(self):
        builder = ObservationBuilder()
        assert np.array_equal(
            builder.build(frame_at(0.0, 0.0, yaw=0.0)),
            builder.build(frame_at(0.0, 0.0, yaw=2.5)),
        )
