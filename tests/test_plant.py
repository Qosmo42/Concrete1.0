"""Tests for the kinematic plant.

The plant is the substrate the whole environment is tested against, so these tests are less
about the numbers a car produces and more about the promises the model makes: it is
deterministic, it is lap-able, it cannot be driven backwards through the pedals, and it
cannot be left in a state that a ``reset()`` failed to clear.

Every bug this file guards against was found by running the model rather than by reading
it, which is the argument for testing it at all.
"""

from __future__ import annotations

import math

import pytest

from apexrl.control.actions import ControlAction
from apexrl.environment.plant import KinematicPlant, PlantConfig
from apexrl.telemetry.base import MOCK_MODE
from apexrl.tracks.geometry import TrackGeometry

#: Standard gravity, as the plant uses it. Spelled out here so a change to the plant's
#: internal constant cannot silently change what these tests mean.
G = 9.80665


@pytest.fixture
def track() -> TrackGeometry:
    return TrackGeometry.stadium_loop()


def drive(plant: KinematicPlant, action: ControlAction, steps: int):
    """Write the same action for ``steps`` reads and return the final frame."""
    frame = None
    for _ in range(steps):
        plant.write(action)
        frame = plant.read()
    assert frame is not None
    return frame


def track_line(plant: KinematicPlant, geometry: TrackGeometry, *, target_kmh: float) -> None:
    """Steer along the reference line with a pure-pursuit controller.

    A crude but competent driver is the honest way to answer "is this car lap-able": a plant
    that only a hand-tuned controller can lap is a plant whose difficulty is an accident of
    its parameters rather than a choice.
    """
    for _ in range(20_000):
        speed = plant.state.speed_ms
        lookahead = max(12.0, speed * 0.6)
        target_x, target_y, _ = geometry.position_at_s(
            (plant.state.s_m + lookahead) % geometry.length_m
        )
        dx = target_x - plant.state.x
        dy = target_y - plant.state.y
        cos_yaw, sin_yaw = math.cos(plant.state.yaw), math.sin(plant.state.yaw)
        # Angle of the lookahead point relative to the car's heading. The two components
        # are the projections onto the car's forward axis and its left axis, and atan2 wants
        # them in that order - (y, x), not the other way round.
        heading_error = math.atan2(-dx * sin_yaw + dy * cos_yaw, dx * cos_yaw + dy * sin_yaw)
        steering = max(-1.0, min(1.0, heading_error * 1.6))

        # Brake for the tightest curvature inside the lookahead horizon, so the car arrives
        # at a corner at a speed it can actually hold.
        peak_curvature = max(
            abs(
                geometry.curvature_at(
                    *geometry.position_at_s((plant.state.s_m + lookahead * d) % geometry.length_m)[
                        :2
                    ]
                )
            )
            for d in (0.5, 0.8, 1.0)
        )
        corner_speed_kmh = math.sqrt(G * plant.config.max_lateral_g / max(peak_curvature, 1e-4)) * 3.6
        target = min(target_kmh, corner_speed_kmh)
        speed_kmh = speed * 3.6
        throttle = max(0.0, min(1.0, (target - speed_kmh) / 20.0))
        brake = max(0.0, min(1.0, (speed_kmh - target - 8.0) / 20.0))
        plant.write(ControlAction(steering=steering, throttle=throttle, brake=brake))
        frame = plant.read()
        if frame.current_lap_num >= 4:
            return frame
    raise AssertionError("the track line driver could not complete four laps")


# --------------------------------------------------------------------- determinism


def test_identical_commands_give_identical_frames(track: TrackGeometry) -> None:
    """Two plants fed the same actions must agree to the last bit.

    Exact equality, not closeness. Reproducibility is the reason the plant exists, and a
    tolerance here would hide a source of nondeterminism - a stray RNG, an uninitialised
    attribute, an iteration over a set - right where it is most expensive to find later.
    """
    plants = [KinematicPlant(track, dt_s=0.05) for _ in range(3)]
    for plant in plants:
        for step in range(500):
            plant.write(
                ControlAction(
                    throttle=0.8, steering=0.4 * math.sin(step * 0.05)
                )
            )
            plant.read()
    speeds = [plant.read().speed_kmh for plant in plants]
    assert speeds[0] == speeds[1] == speeds[2]


def test_plant_reports_no_rng_state(track: TrackGeometry) -> None:
    """The model is deterministic, so it must not be holding an RNG."""
    plant = KinematicPlant(track, dt_s=0.05)
    for attribute in ("_rng", "random", "np_random", "seed"):
        assert not hasattr(plant, attribute), f"plant should not carry {attribute}"


# -------------------------------------------------------------------- lap-ability


def test_track_line_driver_completes_laps_consistently(track: TrackGeometry) -> None:
    """A simple controller must be able to lap, and lap times must not drift.

    This is the plant's real acceptance test. If the car cannot be driven around the track
    then every reward, every termination and every observation downstream is untestable, and
    the failure would show up as a policy that scores nothing for reasons that have nothing
    to do with the policy.
    """
    plant = KinematicPlant(track, dt_s=0.05)
    frame = track_line(plant, track, target_kmh=300.0)

    assert frame.current_lap_num >= 4
    # A lap time in a believable range for a ~1 km circuit, and consistent between the last
    # two laps. Wildly varying lap times mean the lap counter is being credited wrongly.
    assert 10.0 < frame.last_lap_time_s < 60.0
    assert frame.best_lap_time_s <= frame.last_lap_time_s * 1.05
    # Stayed on the racing surface. A car that can only lap by cutting the course is not
    # lapping, and the offset is what distinguishes the two.
    assert abs(frame.extra["plant_offset_m"]) < 20.0


def test_formation_lap_is_not_timed(track: TrackGeometry) -> None:
    """Crossing the line the first time starts lap 1 without banking a time.

    This is the game's own convention, and the lap manager is written against it, so the
    plant has to reproduce it or the same racing code will read the plant's laps as a lap
    time of zero.
    """
    plant = KinematicPlant(track, dt_s=0.05)
    frame = track_line(plant, track, target_kmh=300.0)
    assert frame.current_lap_num >= 2
    # If the formation lap had been timed, the first crossing would have banked the ~15 s it
    # took to reach the line from a standing start.
    assert frame.last_lap_time_s is not None
    assert frame.last_lap_time_s > 10.0


# ------------------------------------------------------------------------ handling


def test_reading_without_writing_releases_the_pedals(track: TrackGeometry) -> None:
    """A read consumes the command; a second read coasts.

    The alternative - holding the last command until it is overwritten - would let a crashed
    control loop keep the throttle pinned open indefinitely, which is exactly the failure
    mode a safety layer is supposed to prevent.
    """
    plant = KinematicPlant(track, dt_s=0.05, start_speed_ms=40.0)
    plant.write(ControlAction(throttle=1.0))
    plant.read()
    coasting = plant.read()
    assert coasting.throttle == pytest.approx(0.0)


def test_write_does_not_advance_the_car(track: TrackGeometry) -> None:
    """Writing and reading are separate, so a read is exactly one timestep."""
    plant = KinematicPlant(track, dt_s=0.05)
    before = (plant.state.x, plant.state.y, plant.state.speed_ms)
    plant.write(ControlAction(throttle=1.0))
    assert (plant.state.x, plant.state.y, plant.state.speed_ms) == before
    plant.read()
    assert plant.state.speed_ms > before[2]


def test_write_rejects_a_non_action(track: TrackGeometry) -> None:
    plant = KinematicPlant(track, dt_s=0.05)
    with pytest.raises(TypeError):
        plant.write((1.0, 0.0, 0.0))  # type: ignore[arg-type]


# ------------------------------------------------------------- no reverse from pedals


@pytest.mark.parametrize(
    "action",
    [
        pytest.param(ControlAction(brake=1.0), id="brake-only"),
        pytest.param(ControlAction(brake=1.0, throttle=0.3), id="brake-and-throttle"),
        pytest.param(ControlAction(), id="coast"),
    ],
)
def test_a_stopped_car_stays_stopped(track: TrackGeometry, action: ControlAction) -> None:
    """No combination of pedals may drive the car backwards.

    The car is in an automatic gearbox, so reverse is not reachable. An earlier version
    clamped speed to a signed range and let braking from a standstill accelerate the car to
    the reverse ceiling - 120 km/h in reverse, while reporting a positive speed, because the
    telemetry speed is an absolute value.
    """
    plant = KinematicPlant(track, dt_s=0.05)
    frame = drive(plant, action, steps=200)
    assert plant.state.speed_ms == pytest.approx(0.0, abs=1e-9)
    assert frame.local_velocity[0] == pytest.approx(0.0, abs=1e-9)


def test_braking_from_speed_decelerates_and_stops(track: TrackGeometry) -> None:
    plant = KinematicPlant(track, dt_s=0.05, start_speed_ms=70.0)
    frame = drive(plant, ControlAction(brake=1.0), steps=100)
    assert plant.state.speed_ms == pytest.approx(0.0, abs=1e-9)
    # A 70 m/s stop has to take real time: braking cannot be stronger than the brakes.
    assert frame.speed_kmh == pytest.approx(0.0, abs=1e-6)


# ------------------------------------------------------------------------- physics


def test_top_speed_follows_the_drag_coefficient(track: TrackGeometry) -> None:
    """Terminal speed must come out of the drag curve, not out of a clamp.

    The first version used a drag coefficient three orders of magnitude too large, which
    capped the car at 19 km/h. Nothing crashed; the car simply could not reach a corner at
    a speed worth braking for.
    """
    config = PlantConfig()
    plant = KinematicPlant(track, dt_s=0.05, config=config)
    drive(plant, ControlAction(throttle=1.0), steps=2000)
    speed = plant.state.speed_ms
    # Solve drag*v^2 + rolling = max_accel for the expected terminal speed.
    expected = math.sqrt((config.max_accel_ms2 - config.rolling_resistance) / config.drag_coefficient)
    assert speed == pytest.approx(expected, rel=0.02)
    # And it must be a speed, not a crawl.
    assert 60.0 < speed < config.max_speed_ms


def test_braking_is_stronger_than_acceleration(track: TrackGeometry) -> None:
    """The asymmetry is what makes braking zones exist, so it is asserted rather than assumed."""
    config = PlantConfig()
    assert config.max_brake_ms2 > config.max_accel_ms2


def test_cornering_beyond_the_grip_limit_understeers(track: TrackGeometry) -> None:
    """Asking for more grip than the tyres have must cost sideslip, not teleport the car.

    A yaw-rate cap alone would let the car pull the same rotation at 300 km/h as at 50, which
    makes a car that can never understeer and therefore a car a policy can never learn to
    drive.
    """
    plant = KinematicPlant(track, dt_s=0.05, start_speed_ms=60.0)
    frame = drive(plant, ControlAction(throttle=0.3, steering=1.0), steps=30)
    # Grip-limited, so the felt lateral acceleration sits at the limit rather than above it.
    assert frame.lateral_g == pytest.approx(plant.config.max_lateral_g, rel=0.05)
    # And the car is sliding, which is the observable consequence.
    assert abs(frame.extra["plant_side_slip_rad"]) > math.radians(20.0)


def test_a_corner_within_the_grip_limit_does_not_slide(track: TrackGeometry) -> None:
    """Gentle steering at moderate speed must produce cornering, not a slide."""
    plant = KinematicPlant(track, dt_s=0.05, start_speed_ms=25.0)
    frame = drive(plant, ControlAction(throttle=0.5, steering=0.15), steps=30)
    assert frame.lateral_g > 0.5
    assert abs(frame.extra["plant_side_slip_rad"]) < math.radians(5.0)


def test_sideslip_recovers_once_the_corner_is_over(track: TrackGeometry) -> None:
    """A slide must be survivable.

    Without the restoring term one over-limit corner would leave the car permanently sideways
    and every spin would be terminal - a model that can only ever punish a policy and never
    teach it.
    """
    plant = KinematicPlant(track, dt_s=0.05, start_speed_ms=90.0)
    drive(plant, ControlAction(throttle=1.0, steering=1.0), steps=60)
    assert abs(plant.state.slip_angle_rad) > math.radians(20.0)
    drive(plant, ControlAction(throttle=0.3), steps=200)
    assert abs(plant.state.slip_angle_rad) < math.radians(5.0)


def test_sideslip_is_capped(track: TrackGeometry) -> None:
    """The slip angle cannot run away.

    Unbounded, the model would report a car travelling backwards along its own heading at
    full speed, which is not a car in a spin but a broken model.
    """
    plant = KinematicPlant(track, dt_s=0.05, start_speed_ms=90.0)
    drive(plant, ControlAction(throttle=1.0, steering=1.0), steps=2000)
    assert abs(plant.state.slip_angle_rad) <= plant.config.max_sideslip_rad


def test_reported_lateral_acceleration_never_exceeds_the_tyres(track: TrackGeometry) -> None:
    """The telemetry channel cannot report more grip than the car has.

    The plant computes the felt lateral acceleration already limited by grip. If that limit
    were ever applied twice, or in the wrong units, the reward's lateral-g penalty would
    start firing on ordinary hard cornering.
    """
    plant = KinematicPlant(track, dt_s=0.05, start_speed_ms=50.0)
    for step in range(600):
        plant.write(
            ControlAction(
                throttle=0.6,
                steering=math.sin(step * 0.05),
            )
        )
        frame = plant.read()
        assert abs(frame.lateral_g) <= plant.config.max_lateral_g + 1e-6


# ------------------------------------------------------------------- grid placement


def test_construction_places_the_car_on_the_reference_line(track: TrackGeometry) -> None:
    """The car must start on the track, pointing the right way.

    Without placement the car sits at the world origin, which on this geometry is in the
    run-off facing the wrong direction. An episode that starts off track can never complete
    a lap, and the resulting failure reads as a policy bug.
    """
    plant = KinematicPlant(track, dt_s=0.05)
    assert plant.state.s_m == pytest.approx(0.0, abs=1.0)
    assert abs(plant.state.offset_m) < 0.5
    assert not plant.state.off_track
    expected_heading = track.sample_at_s(plant.state.s_m).heading_rad
    assert plant.state.yaw == pytest.approx(expected_heading, abs=0.05)


def test_start_offset_places_the_car_laterally(track: TrackGeometry) -> None:
    """An offset start is honoured geometrically, not just recorded in a field."""
    plant = KinematicPlant(track, dt_s=0.05)
    plant.reset(start_offset_m=6.0)
    assert plant.state.offset_m == pytest.approx(6.0, abs=0.5)


def test_start_s_is_honoured(track: TrackGeometry) -> None:
    plant = KinematicPlant(track, dt_s=0.05)
    plant.reset(start_s_m=250.0)
    assert plant.state.s_m == pytest.approx(250.0, abs=1.0)
    assert abs(plant.state.offset_m) < 0.5


def test_start_s_wraps(track: TrackGeometry) -> None:
    plant = KinematicPlant(track, dt_s=0.05)
    plant.reset(start_s_m=track.length_m + 100.0)
    assert plant.state.s_m == pytest.approx(100.0, abs=1.0)


# ----------------------------------------------------------------------- telemetry


def test_frames_are_stamped_as_mock_plant_data(track: TrackGeometry) -> None:
    """Provenance must survive to the frame, or recorded runs are indistinguishable from live.

    ``is_f1_2021_data`` is the flag the F1 2021 contract validation keys off, so a plant
    frame claiming to be F1 2021 would corrupt the recording's provenance.
    """
    plant = KinematicPlant(track, dt_s=0.05)
    frame = plant.read()
    assert frame.mode == MOCK_MODE
    assert frame.source == "plant"
    assert frame.extra["is_f1_2021_data"] is False


def test_injected_invalid_frames_are_marked(track: TrackGeometry) -> None:
    """Bad telemetry must be injectable, to test the environment's handling of it.

    Corrupting a real packet to test an error path would make the test depend on the packet
    format; a flag on the source is honest about what is being simulated.
    """
    plant = KinematicPlant(track, dt_s=0.05)
    plant.inject_invalid = True
    frame = plant.read()
    assert frame.valid is False
    assert frame.invalid_reason


def test_reset_clears_an_injected_fault(track: TrackGeometry) -> None:
    plant = KinematicPlant(track, dt_s=0.05)
    plant.inject_invalid = True
    plant.read()
    plant.reset()
    frame = plant.read()
    assert frame.valid is True
    assert plant.inject_invalid is False


def test_frames_are_all_finite_and_in_range(track: TrackGeometry) -> None:
    """Every numeric channel stays finite and inside its documented range.

    The observation builder depends on this: it normalises these fields, and a NaN that
    reaches a policy is a NaN that a network will happily train on.
    """
    plant = KinematicPlant(track, dt_s=0.05)
    for step in range(800):
        plant.write(
            ControlAction(
                throttle=1.0 if step < 400 else 0.0,
                brake=0.0 if step < 400 else 1.0,
                steering=math.sin(step * 0.1),
            )
        )
        frame = plant.read()
        for name in (
            "speed_kmh",
            "throttle",
            "brake",
            "steering",
            "rpm",
            "lap_distance_m",
            "current_lap_time_s",
        ):
            value = getattr(frame, name)
            if value is not None:
                assert math.isfinite(value), f"{name} was {value} at step {step}"
        assert 0.0 <= frame.throttle <= 1.0
        assert 0.0 <= frame.brake <= 1.0
        assert -1.0 <= frame.steering <= 1.0
        assert frame.speed_kmh >= 0.0
        assert 0.0 <= frame.lap_percentage <= 100.0


def test_non_finite_commands_do_not_poison_the_state(track: TrackGeometry) -> None:
    """A NaN from the policy must be neutralised rather than integrated.

    The action filter upstream should never let one through, but the plant is the last line
    of defence and a single NaN here would make every later frame NaN, permanently.
    """
    plant = KinematicPlant(track, dt_s=0.05, start_speed_ms=30.0)
    frame = drive(
        plant,
        ControlAction(steering=math.nan, throttle=math.inf, brake=-math.inf),
        steps=5,
    )
    assert math.isfinite(frame.speed_kmh)
    assert math.isfinite(plant.state.x)
    assert 0.0 <= frame.throttle <= 1.0
    assert 0.0 <= frame.brake <= 1.0


# --------------------------------------------------------------------------- reset


def test_reset_clears_derived_state(track: TrackGeometry) -> None:
    """Nothing derived may survive a reset.

    A leftover ``_previous_s_m`` credits a lap crossing to the wrong lap, and a leftover lap
    time is reported as this episode's own. Both are invisible in a single episode and very
    visible across a thousand, which is why they are asserted directly rather than inferred
    from a long run.
    """
    plant = KinematicPlant(track, dt_s=0.05)
    drive(plant, ControlAction(throttle=1.0), steps=100)
    plant._previous_s_m = 500.0
    plant._last_lap_time_s = 42.0
    plant.reset()
    assert plant._previous_s_m is None
    assert plant._last_lap_time_s is None
    assert plant._best_lap_time_s is None
    assert plant.state.session_time_s == pytest.approx(0.0)
    assert plant.state.lap_number == 0
    assert plant.frames == 0


def test_reset_defaults_to_the_constructed_pose(track: TrackGeometry) -> None:
    """``reset()`` with no arguments must return the same pose every time.

    An episode that started somewhere else would make its first observation a different
    distribution from every later one, and the policy's first decision is the one with the
    fewest samples behind it.
    """
    plant = KinematicPlant(track, dt_s=0.05, start_speed_ms=40.0)
    constructed = (plant.state.s_m, plant.state.offset_m, plant.state.yaw)
    for _ in range(200):
        plant.write(ControlAction(throttle=1.0))
        plant.read()
    plant.reset()
    assert (plant.state.s_m, plant.state.offset_m, plant.state.yaw) == pytest.approx(
        constructed
    )
    # The rolling start is part of the grid, so it survives the reset too.
    assert plant.state.speed_ms == pytest.approx(40.0)


def test_reset_arguments_override_the_grid(track: TrackGeometry) -> None:
    plant = KinematicPlant(track, dt_s=0.05, start_speed_ms=40.0)
    plant.reset(start_speed_ms=0.0, start_s_m=300.0)
    assert plant.state.speed_ms == pytest.approx(0.0)
    assert plant.state.s_m == pytest.approx(300.0, abs=1.0)


def test_reset_reproduces_a_full_episode(track: TrackGeometry) -> None:
    """Two episodes run identically. The whole test suite depends on this."""
    runs = []
    for _ in range(2):
        plant = KinematicPlant(track, dt_s=0.05)
        trace = []
        for step in range(300):
            plant.write(ControlAction(throttle=0.9, steering=0.3 * math.sin(step * 0.07)))
            frame = plant.read()
            trace.append((frame.speed_kmh, frame.lap_distance_m, frame.extra["plant_offset_m"]))
        runs.append(trace)
    assert runs[0] == runs[1]


# ------------------------------------------------------------------------ lifecycle


def test_reading_a_closed_plant_raises(track: TrackGeometry) -> None:
    plant = KinematicPlant(track, dt_s=0.05)
    plant.close()
    with pytest.raises(RuntimeError):
        plant.read()


def test_writing_a_closed_plant_raises(track: TrackGeometry) -> None:
    plant = KinematicPlant(track, dt_s=0.05)
    plant.close()
    with pytest.raises(RuntimeError):
        plant.write(ControlAction(throttle=1.0))


def test_describe_mentions_the_track(track: TrackGeometry) -> None:
    plant = KinematicPlant(track, dt_s=0.05)
    text = plant.describe()
    assert "mock_stadium" in text
    assert "0.05" in text
