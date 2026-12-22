"""Tests for the mock layer: the driver, the sources, and their guarantees.

The properties tested here are the ones the rest of the codebase is allowed to rely on: a
mock frame is unmistakably a mock frame, the same arguments give the same session, and the
car obeys the limits it claims to obey. If any of those stop holding, every other test that
uses mock telemetry is measuring something other than what it thinks.
"""

from __future__ import annotations

import dataclasses

import pytest

from apexrl.mock import MockDriver, MockSimulatorSource, MockTelemetrySource
from apexrl.mock.simulator import BRAKE_REACTION_S, MAX_LATERAL_MS2
from apexrl.telemetry.base import LIVE_MODE, MOCK_MODE, TelemetryFrame
from apexrl.tracks.geometry import TrackGeometry


@pytest.fixture(scope="module")
def geometry() -> TrackGeometry:
    """A stadium loop small enough to lap quickly and analytically checkable."""
    return TrackGeometry.stadium_loop(radius_m=100.0, straight_m=200.0, spacing_m=2.0)


@pytest.fixture
def driver(geometry: TrackGeometry) -> MockDriver:
    return MockDriver(geometry, dt_s=0.05)


def _make_frame(**overrides: object) -> TelemetryFrame:
    """A minimal valid frame, overridable field by field."""
    base: dict[str, object] = {
        "speed_kmh": 100.0,
        "lap_distance_m": 0.0,
        "current_lap_num": 1,
        "session_time_s": 0.0,
        "mode": MOCK_MODE,
        "source": "mock",
    }
    base.update(overrides)
    return TelemetryFrame(**base)  # type: ignore[arg-type]


# --------------------------------------------------------------------- the driver


def test_driver_produces_valid_mock_frames(driver: MockDriver) -> None:
    for _ in range(50):
        frame = driver.step()
        assert frame.valid
        assert frame.mode == MOCK_MODE
        assert frame.source == "mock"
        assert frame.extra["is_f1_2021_data"] is False


def test_driver_advances_along_the_reference_line(driver: MockDriver) -> None:
    """`lap_distance_m` must move forward and stay inside the lap, or no manager can
    place the car and every lap would look like a teleport."""
    geometry_length = driver.geometry.length_m
    previous = driver.step().lap_distance_m
    for _ in range(500):
        current = driver.step().lap_distance_m
        assert 0.0 <= current < geometry_length
        # Wrapping the lap is the only backwards move permitted, so compare within the lap.
        if current < previous:
            assert previous > geometry_length * 0.5, f"backwards from {previous} to {current}"
        previous = current


def test_driver_is_deterministic(geometry: TrackGeometry) -> None:
    """Two drivers given the same arguments must produce identical sessions.

    This is the property every other mock test leans on, so it is asserted directly rather
    than inferred from a passing test that might be passing for the wrong reason.
    """
    first = MockDriver(geometry, dt_s=0.05).run(2000)
    second = MockDriver(geometry, dt_s=0.05).run(2000)
    for a, b in zip(first, second, strict=True):
        assert a.session_time_s == b.session_time_s
        assert a.lap_distance_m == b.lap_distance_m
        assert a.speed_kmh == b.speed_kmh
        assert a.sector_times_s == b.sector_times_s


def test_driver_respects_its_lateral_limit(driver: MockDriver) -> None:
    """A mock that reports 6 g while claiming a 2.5 g limit teaches a policy to expect a
    clipped observation, because the observation's reference is 50 m/s^2."""
    frames = driver.run(3000)
    peak = max(abs(f.acceleration[1]) * 9.80665 for f in frames)
    # A relative tolerance, because the driver targets the limit at a sampled curvature and
    # reports one at a slightly different sample, so it can land a fraction of a part per
    # million past the cap. That is discretisation, not a controller overshooting: the real
    # overshoot this test exists to catch was over 1%, and 1e-4 is two orders below it while
    # still being orders above the residual. A flat absolute epsilon would pass at one limit
    # and fail at another for no reason a reader could see.
    assert peak <= MAX_LATERAL_MS2 * (1.0 + 1e-4)
    # And it should actually use the grip available, or the limit is untested.
    assert peak > 0.8 * MAX_LATERAL_MS2


def test_driver_reacts_to_corner_curvature(driver: MockDriver) -> None:
    """Speed must be lower in the arcs than on the straights."""
    frames = driver.run(3000)
    in_arc = [f for f in frames if abs(f.extra["mock_curvature"]) > 0.005]
    on_straight = [f for f in frames if abs(f.extra["mock_curvature"]) < 1e-4]
    assert in_arc and on_straight, "stadium loop should have both"
    assert max(f.speed_kmh for f in in_arc) < max(f.speed_kmh for f in on_straight)


def test_driver_speed_stays_non_negative_and_finite(driver: MockDriver) -> None:
    for frame in driver.run(2000):
        assert frame.speed_kmh >= 0.0
        assert 0.0 <= frame.throttle <= 1.0
        assert 0.0 <= frame.brake <= 1.0
        assert -1.0 <= frame.steering <= 1.0


def test_driver_brake_lookahead_scales_with_speed(geometry: TrackGeometry) -> None:
    """The look-ahead must grow with speed, or the car only brakes late at high speed."""
    driver = MockDriver(geometry, dt_s=0.05)
    driver._speed_ms = 20.0
    slow = driver._braking_distance_m()
    driver._speed_ms = 80.0
    fast = driver._braking_distance_m()
    assert slow > 0.0
    assert fast > slow
    assert BRAKE_REACTION_S > 0.0


def test_driver_reports_session_lap_count(driver: MockDriver) -> None:
    """The lap counter must follow the game's own convention: 0 on the formation lap, then
    1 on the first crossing. A driver that started at 1 would make every manager treat the
    out-lap as a timed lap."""
    numbers = [f.current_lap_num for f in driver.run(3000)]
    assert numbers[0] == 0
    assert max(numbers) >= 2
    assert numbers == sorted(numbers), "lap number must never go backwards"
    # One increment per lap crossed, never a jump of more than one.
    steps = {b - a for a, b in zip(numbers, numbers[1:], strict=False)}
    assert steps <= {0, 1}


def test_driver_run_matches_repeated_step(geometry: TrackGeometry) -> None:
    """`run` is a convenience over `step` and must not change the session."""
    one_at_a_time = MockDriver(geometry, dt_s=0.05)
    stepped = [one_at_a_time.step() for _ in range(300)]
    batched = MockDriver(geometry, dt_s=0.05).run(300)
    assert [f.lap_distance_m for f in batched] == [f.lap_distance_m for f in stepped]
    assert [f.speed_kmh for f in batched] == [f.speed_kmh for f in stepped]


# ------------------------------------------------------------------ the sources


def test_simulator_source_yields_until_exhausted(driver: MockDriver) -> None:
    # A simulator source with no cap is infinite by design, so iteration always needs a
    # bound. That is a sharp edge of the API, not something a test should paper over.
    source = MockSimulatorSource(driver, max_frames=300)
    frames = list(source)
    assert len(frames) == 300
    assert all(f.mode == MOCK_MODE and f.source == "mock" for f in frames)
    assert source.connected is False
    assert source.frames_read == 300


def test_simulator_source_is_unbounded_without_a_cap(driver: MockDriver) -> None:
    """Documented behaviour: no cap means it never stops, so `connected` stays true."""
    source = MockSimulatorSource(driver)
    for _ in range(50):
        assert source.read() is not None
    assert source.connected is True
    assert source.exhausted is False
    source.close()


def test_simulator_source_respects_max_frames(driver: MockDriver) -> None:
    source = MockSimulatorSource(driver, max_frames=10)
    frames = list(source)
    assert len(frames) == 10
    assert source.exhausted
    assert source.connected is False


def test_simulator_source_closes(driver: MockDriver) -> None:
    source = MockSimulatorSource(driver)
    source.read()
    source.close()
    assert source.connected is False
    assert source.read() is None


def test_simulator_source_rejects_looping(driver: MockDriver) -> None:
    """A car cannot be un-driven, so a loop request must fail at construction rather than
    quietly handing back a source that returns None forever."""
    with pytest.raises(ValueError, match="cannot loop"):
        MockSimulatorSource(driver, loop=True)


def test_replay_source_drains_then_stops() -> None:
    frames = [_make_frame(lap_distance_m=float(i)) for i in range(5)]
    source = MockTelemetrySource(frames)
    assert source.remaining == 5
    drained = []
    while source.connected:
        frame = source.read()
        assert frame is not None
        drained.append(frame.lap_distance_m)
    assert drained == [0.0, 1.0, 2.0, 3.0, 4.0]
    assert source.connected is False
    assert source.read() is None


def test_replay_source_loops() -> None:
    frames = [_make_frame(lap_distance_m=float(i)) for i in range(3)]
    source = MockTelemetrySource(frames, loop=True)
    read = [source.read().lap_distance_m for _ in range(7)]
    assert read == [0.0, 1.0, 2.0, 0.0, 1.0, 2.0, 0.0]
    assert source.loops_completed == 2


def test_replay_source_rewind() -> None:
    frames = [_make_frame(lap_distance_m=float(i)) for i in range(3)]
    source = MockTelemetrySource(frames)
    [source.read() for _ in range(3)]
    assert source.connected is False
    source.rewind()
    assert source.connected is True
    assert source.read().lap_distance_m == 0.0


def test_replay_source_stamps_provenance() -> None:
    """A hand-built frame with no source must still be reported as a mock frame."""
    source = MockTelemetrySource([_make_frame()])
    frame = source.read()
    assert frame.mode == MOCK_MODE
    assert frame.source == "mock"
    assert frame.extra["is_f1_2021_data"] is False


def test_replay_source_never_relabels_live_data() -> None:
    """The one thing this layer must never do is make real telemetry look mock.

    A run over recorded live frames that reported itself as mock-validated would be a false
    claim, and a false claim is far worse than an inconvenient label.
    """
    live = _make_frame(mode=LIVE_MODE, source="f1udp")
    source = MockTelemetrySource([live])
    frame = source.read()
    assert frame.mode == LIVE_MODE
    assert frame.source == "f1udp"
    assert frame.extra.get("is_f1_2021_data") is None
    assert frame.extra["replayed_via_mock_source"] is True


def test_replay_source_accepts_a_generator() -> None:
    source = MockTelemetrySource(_make_frame(lap_distance_m=float(i)) for i in range(2))
    assert source.remaining == 2
    assert [source.read().lap_distance_m for _ in range(2)] == [0.0, 1.0]


def test_source_context_manager_closes() -> None:
    driver = MockDriver(TrackGeometry.stadium_loop())
    with MockSimulatorSource(driver) as source:
        assert source.read() is not None
    assert source.connected is False
    assert source.read() is None


def test_source_rejects_non_positive_rate() -> None:
    with pytest.raises(ValueError, match="rate_hz"):
        MockTelemetrySource([], rate_hz=0.0)


def test_source_describe_mentions_mode() -> None:
    source = MockSimulatorSource(MockDriver(TrackGeometry.stadium_loop()))
    assert MOCK_MODE in source.describe()
    source.close()


def test_simulator_source_warns_on_rate_mismatch(caplog: pytest.LogCaptureFixture) -> None:
    import logging

    with caplog.at_level(logging.WARNING):
        MockSimulatorSource(MockDriver(TrackGeometry.stadium_loop(), dt_s=0.05), rate_hz=60.0)
    assert any("different rate" in r.message for r in caplog.records)


def test_replay_source_does_not_mutate_the_input() -> None:
    """Stamping must copy, not edit the caller's frame.

    `TelemetryFrame` is a mutable dataclass shared across the whole codebase, so stamping in
    place would silently rewrite a frame that a recorder was still holding on to.
    """
    original = _make_frame(lap_distance_m=12.0)
    source = MockTelemetrySource([original])
    out = source.read()
    assert out is not original
    assert original.source == "mock"
    assert "replayed_via_mock_source" not in original.extra
    assert out.lap_distance_m == original.lap_distance_m
