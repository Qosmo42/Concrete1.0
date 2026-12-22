"""Tests for the racing bookkeeping: laps, sectors, checkpoints, off-track, records.

These are the rules a reward function and a progress display will be built on, so the tests
are less about "does the code run" and more about "does it refuse to lie". The cases that
matter most are the ones where the right answer is *unknown* or *not counted* rather than a
plausible-looking number, because a wrong sector time is more dangerous than a missing one:
it feeds the theoretical lap, which feeds the target time.

Frames are placed by hand rather than driven, so each test states exactly the situation it
is about. The end-to-end path through a real driver is covered separately at the bottom.
"""

from __future__ import annotations

import dataclasses

import pytest

from apexrl.racing import RacingState
from apexrl.racing.checkpoints import CheckpointManager
from apexrl.racing.config import (
    CheckpointSettings,
    LapSettings,
    OffTrackSettings,
    RacingConfig,
    RacingConfigError,
    SectorSettings,
    load_racing_config,
)
from apexrl.racing.laps import LapCompletion, LapManager
from apexrl.racing.offtrack import OffTrackManager
from apexrl.racing.progress import (
    PROGRESS_SOURCE_GEOMETRY,
    PROGRESS_SOURCE_TELEMETRY,
    read_progress,
)
from apexrl.racing.records import BestRecords
from apexrl.racing.sectors import SectorManager
from apexrl.telemetry.base import MOCK_MODE, TelemetryFrame
from apexrl.tracks.geometry import TrackGeometry
from apexrl.tracks.provider import make_curvature_provider

#: F1 2021 surface codes. 0 is tarmac; 7 is grass.
TARMAC = (0, 0, 0, 0)
GRASS = (7, 7, 7, 7)

LENGTH_M = 1028.0


@pytest.fixture(scope="module")
def geometry() -> TrackGeometry:
    return TrackGeometry.stadium_loop(radius_m=100.0, straight_m=200.0, spacing_m=2.0)


@pytest.fixture(scope="module")
def provider(geometry: TrackGeometry):
    return make_curvature_provider(geometry)


def frame(
    s_m: float,
    t_s: float,
    *,
    lap: int = 1,
    sector: int = 0,
    speed_kmh: float = 200.0,
    valid: bool = True,
    surface: tuple[int, int, int, int] = TARMAC,
    world_position: tuple[float, float, float] | None = None,
    length_m: float = LENGTH_M,
    **overrides: object,
) -> TelemetryFrame:
    """A frame placed ``s_m`` metres along a lap at ``t_s`` seconds.

    Defaults to tarmac and a valid frame, so a test that does not care about surface or
    validity does not trip the off-track or validity rules by accident.
    """
    base: dict[str, object] = {
        "speed_kmh": speed_kmh,
        "lap_distance_m": s_m,
        "current_lap_num": lap,
        "sector": sector,
        "session_time_s": t_s,
        "track_length_m": length_m,
        "surface_types": surface,
        "mode": MOCK_MODE,
        "source": "mock",
        "valid": valid,
    }
    if world_position is not None:
        base["world_position"] = world_position
    base.update(overrides)
    return TelemetryFrame(**base)  # type: ignore[arg-type]


def run(mgr, frames: list[TelemetryFrame], provider=None) -> list:
    """Feed frames to a manager, collecting every event it reported.

    The three managers disagree on what a frame yields - a list for sectors and checkpoints,
    a state object for off-track, a single optional completion for laps - so this normalises
    to a flat list of events.
    """
    out: list = []
    for f in frames:
        result = mgr.update(f, read_progress(f, provider))
        if result is None:
            continue
        if isinstance(result, list):
            out.extend(result)
        else:
            out.append(result)
    return out


def on_line(geometry: TrackGeometry, s_m: float, offset_m: float, t_s: float) -> TelemetryFrame:
    """A frame ``offset_m`` sideways from the reference line at ``s_m``."""
    x, y, z = geometry.position_at_s(s_m)
    return frame(s_m, t_s, world_position=(x, y + offset_m, z))


def one_lap(
    start_lap: int = 1, dt_s: float = 4.0, t0: float = 0.0
) -> list[TelemetryFrame]:
    """A lap that starts at the line, runs to the far side, and wraps.

    Enough sample points to arm the line detector and to clear the completeness threshold.
    """
    path = [0.0, 120.0, 400.0, 700.0, 900.0, 1027.0, 1.0]
    return [
        frame(s, t0 + i * dt_s, lap=start_lap if i < len(path) - 1 else start_lap + 1,
              sector=min(2, int(s / LENGTH_M * 3)))
        for i, s in enumerate(path)
    ]


def completion(**overrides: object) -> LapCompletion:
    """A valid completed lap, overridable field by field."""
    base: dict[str, object] = {
        "lap_number": 1,
        "lap_time_s": 30.0,
        "measured_lap_time_s": 30.0,
        "game_lap_time_s": None,
        "delta_s": None,
        "completeness": 1.0,
        "distance_m": LENGTH_M,
        "sector_count": 3,
        "sector_times_s": (10.0, 10.0, 10.0),
        "valid": True,
        "invalid_reason": None,
        "off_track_time_s": 0.0,
        "off_track_events": 0,
        "crashes": 0,
        "progress_source": "progress+game",
        "session_time_s": 30.0,
    }
    base.update(overrides)
    return LapCompletion(**base)  # type: ignore[arg-type]


# ------------------------------------------------------------------ config


def test_racing_config_loads_from_project() -> None:
    """The shipped config must load, and hold the numbers the tuning assumed."""
    config = load_racing_config(None)
    assert config.lap.ignore_formation_lap is True
    assert config.sector.boundaries == pytest.approx((1 / 3, 2 / 3))
    assert len(config.checkpoint.fractions) == 19
    assert config.offtrack.enter_distance_m > config.offtrack.exit_distance_m
    assert config.reference_lap_time_s > 0.0


def test_racing_config_rejects_a_misspelt_key() -> None:
    """A typo in a tuning value must stop the run rather than keep the default.

    This is why the loader is strict: a misspelt `min_lap_time_s` otherwise leaves the
    default in place, and the run looks healthy while validating nothing.
    """
    with pytest.raises(RacingConfigError, match="unknown"):
        RacingConfig.from_mapping(
            {"lap": {"min_lap_time": 30.0}, "reference": {"reference_lap_time_s": 100.0}}
        )


def test_racing_config_rejects_an_unknown_section() -> None:
    with pytest.raises(RacingConfigError, match="unknown"):
        RacingConfig.from_mapping(
            {"lap": {}, "reference": {"reference_lap_time_s": 100.0}, "typo": {}}
        )


def test_racing_config_round_trips() -> None:
    """`to_mapping` must reproduce the config, or a saved override cannot be reloaded."""
    original = load_racing_config(None)
    assert RacingConfig.from_mapping(original.to_mapping()) == original


def test_lap_settings_validate_ranges() -> None:
    LapSettings().validated()
    with pytest.raises(RacingConfigError):
        LapSettings(min_completeness=1.5).validated()
    with pytest.raises(RacingConfigError):
        LapSettings(min_lap_time_s=-1.0).validated()
    with pytest.raises(RacingConfigError):
        LapSettings(max_lap_time_s=5.0).validated()


def test_checkpoint_settings_require_strictly_increasing_fractions() -> None:
    """Equal or descending fractions would let the sweep credit the same point twice."""
    CheckpointSettings(fractions=(0.5,)).validated()
    with pytest.raises(RacingConfigError):
        CheckpointSettings(fractions=()).validated()
    with pytest.raises(RacingConfigError):
        CheckpointSettings(fractions=(0.5, 0.5)).validated()
    with pytest.raises(RacingConfigError):
        CheckpointSettings(fractions=(0.5, 1.5)).validated()
    with pytest.raises(RacingConfigError):
        CheckpointSettings(fractions=(0.0,)).validated()


def test_offtrack_settings_require_a_hysteresis_gap() -> None:
    """Exit below enter is the entire point; equal values make the state chatter."""
    with pytest.raises(RacingConfigError):
        OffTrackSettings(enter_distance_m=5.0, exit_distance_m=5.0).validated()
    with pytest.raises(RacingConfigError):
        OffTrackSettings(enter_distance_m=5.0, exit_distance_m=6.0).validated()
    OffTrackSettings(enter_distance_m=8.0, exit_distance_m=6.0).validated()


def test_sector_settings_validate_boundaries() -> None:
    SectorSettings(boundaries=(1 / 3, 2 / 3)).validated()
    with pytest.raises(RacingConfigError):
        SectorSettings(boundaries=(2 / 3, 1 / 3)).validated()
    with pytest.raises(RacingConfigError):
        SectorSettings(boundaries=(0.5,)).validated()


def test_racing_config_rejects_a_bad_reference_time() -> None:
    with pytest.raises(RacingConfigError):
        RacingConfig(reference_lap_time_s=0.0).validated()


# ----------------------------------------------------------------- progress


def test_progress_prefers_geometry(geometry, provider) -> None:
    """With a provider the geometry is authoritative: it is ours, and it is accurate."""
    x, y, z = geometry.position_at_s(LENGTH_M * 0.25)
    progress = read_progress(frame(0.0, 1.0, world_position=(x, y, z)), provider)
    assert progress.available
    assert progress.source == PROGRESS_SOURCE_GEOMETRY
    assert progress.fraction == pytest.approx(0.25, abs=0.01)


def test_progress_falls_back_to_telemetry() -> None:
    """No provider: the game's lap distance is still a position, and better than nothing."""
    progress = read_progress(frame(LENGTH_M * 0.5, 1.0), None)
    assert progress.available
    assert progress.source == PROGRESS_SOURCE_TELEMETRY
    assert progress.fraction == pytest.approx(0.5, abs=0.01)


def test_progress_unavailable_without_any_position() -> None:
    progress = read_progress(frame(0.0, 1.0, length_m=0.0), None)
    assert not progress.available
    assert progress.fraction is None


# --------------------------------------------------------------------- laps


def test_lap_manager_records_a_full_lap() -> None:
    mgr = LapManager(LapSettings(min_lap_time_s=1.0))
    completions = run(mgr, one_lap(start_lap=1, dt_s=4.0))
    assert len(completions) == 1
    got = completions[0]
    assert got.lap_number == 1
    assert got.lap_time_s == pytest.approx(24.0, abs=0.1)
    assert got.completeness > 0.9
    assert got.valid
    assert got.progress_source


def test_lap_manager_does_not_record_the_formation_lap() -> None:
    """Crossing the line on the out-lap starts the timed laps; it does not record one."""
    mgr = LapManager(LapSettings(min_lap_time_s=1.0))
    # Two out-lap crossings: the first starts the session, the second is a real lap.
    out_lap = [
        frame(0.0, 0.0, lap=0, sector=0),
        frame(300.0, 5.0, lap=0, sector=0),
        frame(700.0, 10.0, lap=0, sector=2),
        frame(1027.0, 15.0, lap=0, sector=2),
        frame(1.0, 20.0, lap=1, sector=0),
    ]
    assert run(mgr, out_lap) == [], "the out-lap must not be a timed lap"
    completions = run(mgr, one_lap(start_lap=1, dt_s=4.0, t0=25.0))
    assert len(completions) == 1
    assert completions[0].lap_number == 1


def test_lap_manager_rejects_an_incomplete_lap() -> None:
    """Crossing the line after only a fraction of the lap must not manufacture one.

    This is the check that stops a respawn or a reset from being recorded as a lap, which
    would otherwise poison the best lap and the theoretical lap with a two-second lap.
    """
    mgr = LapManager(LapSettings(min_lap_time_s=1.0, min_completeness=0.9))
    frames = [
        frame(0.0, 0.0, lap=1),
        frame(100.0, 3.0, lap=1),
        frame(300.0, 6.0, lap=1),  # only ~30% of the lap
        frame(1.0, 9.0, lap=2),
    ]
    assert run(mgr, frames) == [], "an incomplete lap must never be returned"
    assert mgr.rejected > 0


def test_lap_manager_ignores_an_invalid_frame_at_the_line() -> None:
    """An invalid frame's position cannot be trusted, so it must not close a lap even when
    it happens to sit on the start line."""
    mgr = LapManager(LapSettings(min_lap_time_s=1.0))
    frames = one_lap(start_lap=1, dt_s=4.0)
    frames[-1] = frame(1.0, 24.0, lap=2, valid=False, invalid_reason="stale")
    assert run(mgr, frames) == [], "an invalid frame must not complete a lap"


def test_lap_manager_rejects_an_absurd_lap_time() -> None:
    mgr = LapManager(LapSettings(min_lap_time_s=60.0))
    assert run(mgr, one_lap(start_lap=1, dt_s=1.0)) == []


def test_lap_manager_resyncs_after_a_counter_jump() -> None:
    """After a jump in the game's counter, the next crossing must not be a single lap."""
    mgr = LapManager(LapSettings(min_lap_time_s=1.0))
    frames = [
        frame(0.0, 0.0, lap=1),
        frame(200.0, 4.0, lap=1),
        frame(400.0, 8.0, lap=4),
        frame(1027.0, 12.0, lap=4),
        frame(1.0, 16.0, lap=5),
    ]
    run(mgr, frames)
    assert mgr.resyncs > 0


def test_lap_manager_falls_back_to_the_game_counter() -> None:
    """With no position at all the counter is the only signal, and must still be used."""
    mgr = LapManager(LapSettings(min_lap_time_s=1.0))
    for f in (frame(0.0, 0.0, lap=1), frame(400.0, 8.0, lap=1)):
        mgr.update(f, read_progress(f, None))
    # No geometry and no `lap_distance_m` on the frame, so the counter is all there is. The
    # reported time is required: a bare counter says the lap ended, not how long it took, and
    # inventing a duration from the gap between frames would silently pass anything as long
    # as it fell in range.
    crossed = frame(0.0, 20.0, lap=2)
    crossed.lap_distance_m = None
    crossed.last_lap_time_s = 20.0
    completions = [mgr.update_without_progress(crossed)]
    assert len(completions) == 1
    assert "counter" in completions[0].progress_source
    assert completions[0].lap_time_s == 20.0


def test_lap_manager_ignores_invalid_frames() -> None:
    """An invalid frame anywhere in a lap must not corrupt the measurement."""
    mgr = LapManager(LapSettings(min_lap_time_s=1.0))
    frames = one_lap(start_lap=1, dt_s=4.0)
    frames[3] = frame(frames[3].lap_distance_m, 12.0, lap=1, valid=False)
    completions = run(mgr, frames)
    assert len(completions) == 1
    assert completions[0].valid
    assert completions[0].completeness > 0.9


# ------------------------------------------------------------------ sectors


def sector_lap(start_lap: int = 1, dt_s: float = 5.0, t0: float = 0.0):
    """A lap with the sector index advanced as the car reaches each sector."""
    path = [0.0, 360.0, 700.0, 1027.0, 1.0]
    frames = []
    for i, s in enumerate(path):
        sector = min(2, int(s / LENGTH_M * 3))
        frames.append(frame(s, t0 + i * dt_s, lap=start_lap, sector=sector))
    return frames


def test_sector_manager_credits_the_internal_boundaries() -> None:
    """One lap from the start line credits sectors 1 and 2.

    The wrap from sector 2 back to sector 0 is the *next* line crossing, and the very first
    line crossing of a session only starts the clock, so three crossings need two laps.
    """
    mgr = SectorManager(SectorSettings())
    crossings = run(mgr, sector_lap())
    assert len(crossings) == 2
    assert [c.sector for c in crossings] == [1, 2]
    assert [c.sector_closed for c in crossings] == [0, 1]
    assert all(not c.inferred for c in crossings)


def test_sector_manager_credits_the_lap_boundary() -> None:
    """A second lap credits all three: two internal boundaries plus the line itself."""
    mgr = SectorManager(SectorSettings())
    run(mgr, sector_lap())
    crossings = run(mgr, sector_lap(start_lap=2, t0=25.0))
    assert [c.sector for c in crossings] == [1, 2, 0]
    assert [c.sector_closed for c in crossings] == [0, 1, 2]


def test_sector_manager_derives_the_third_sector() -> None:
    """F1 reports only two; the third is the remainder, and must be exactly the remainder."""
    mgr = SectorManager(SectorSettings())
    run(mgr, sector_lap())
    first, second, third = mgr.close_lap(20.0)
    assert first is not None and second is not None
    assert third == pytest.approx(20.0 - first - second)
    assert third > 0.0


def test_sector_manager_leaves_the_third_unknown_without_a_second_sector() -> None:
    """A remainder computed on an unknown sector 2 looks like a sector time and is not one."""
    mgr = SectorManager(SectorSettings())
    run(mgr, [frame(0.0, 0.0, sector=0), frame(400.0, 5.0, sector=0)])
    _, second, third = mgr.close_lap(30.0)
    assert second is None
    assert third is None


def test_sector_manager_rejects_a_negative_remainder() -> None:
    mgr = SectorManager(SectorSettings())
    run(mgr, sector_lap())
    _, _, third = mgr.close_lap(1.0)  # far less than sectors 1 + 2
    assert third is None


def test_sector_manager_keeps_crediting_every_lap() -> None:
    """Regression: resetting the sector clock at every lap boundary also re-armed the
    out-lap suppression, so the third sector of every lap after the first was dropped
    without any error. Nothing downstream would have noticed: the game does not report
    sector 3 either, so both numbers would have been quietly missing."""
    mgr = SectorManager(SectorSettings())
    for lap in range(3):
        run(mgr, sector_lap(start_lap=lap + 1, t0=lap * 25.0))
        first, second, third = mgr.close_lap(20.0)
        assert first is not None and second is not None, f"lap {lap + 1} lost an early sector"
        assert third is not None, f"lap {lap + 1} lost its third sector"
        mgr.new_lap()


def test_sector_manager_reset_suppresses_the_out_lap_again() -> None:
    """`reset` is for a new episode, so the next line crossing starts the clock.

    The sector index is held at 0 throughout: the point under test is the *line* crossing,
    and letting the game sector move would let the game path credit it and prove nothing
    about the out-lap rule.
    """
    mgr = SectorManager(SectorSettings())
    run(mgr, sector_lap())
    mgr.reset()
    # Out to the far side of the line to arm, then back across it, holding the sector index
    # at 0 so the only boundary credited is the internal one the car genuinely drove past.
    # The line crossing that follows is the out-lap ending: a fresh session has no timed
    # sectors yet, so there is nothing to close, and it must not be reported as sector 0
    # having been flown in the time it took to cross the line.
    crossings = run(mgr, [
        frame(0.0, 30.0, sector=0),
        frame(1027.0, 35.0, sector=0),
        frame(1.0, 40.0, sector=0),
    ])
    assert [c.sector for c in crossings] == [1], "the internal boundary is real"
    assert crossings[-1].sector_closed != 2, "the out-lap must not close sector 2"


def test_sector_manager_does_not_obey_a_contradicting_game_sector() -> None:
    """A game sector the position data contradicts must be counted, not obeyed: filing a
    measured time under the wrong sector is worse than having no sector time."""
    mgr = SectorManager(SectorSettings())
    frames = [
        frame(0.0, 0.0, sector=0),
        frame(100.0, 3.0, sector=0),
        frame(200.0, 6.0, sector=2),  # the car is nowhere near the sector 1 line
    ]
    run(mgr, frames)
    assert mgr.state.disagreements > 0
    assert mgr.state.times_s[1] is None, "a jump must not fabricate a sector 2 time"


def test_sector_manager_credits_a_crossing_only_the_game_saw() -> None:
    """If the car crosses inside a gap in the stream, `m_sector` is the only evidence. The
    elapsed time is still measured, so it is credited - and flagged, because where on the
    track it was measured is not known."""
    mgr = SectorManager(SectorSettings())
    run(
        mgr,
        [
            frame(0.0, 0.0, sector=0),
            frame(200.0, 4.0, sector=1),  # sector 1 started, but no frame saw the line
        ],
    )
    assert mgr.state.times_s[0] == pytest.approx(4.0), "the elapsed sector 1 time is real"
    inferred = [c for c in mgr.crossings if c.inferred]
    assert len(inferred) == 1
    assert inferred[0].sector == 1


def test_sector_manager_does_not_invent_a_time_for_a_skipped_sector() -> None:
    """A game that jumps two sectors at once must not get to file a time for either.

    The position is the better witness here - it was observed on the near side of both
    boundaries and past both of them - so what the position credits stands. What must not
    happen is the game's jump being taken as a second, independent claim and paying out
    sectors the position never crossed. A missing sector time is recoverable; a wrong one
    quietly filed under a sector the car was not in is not.
    """
    mgr = SectorManager(SectorSettings())
    crossings = run(
        mgr,
        [
            frame(0.0, 0.0, sector=0),
            frame(200.0, 4.0, sector=0),
            frame(700.0, 8.0, sector=2),
        ],
    )
    # The position credited sector 0 (1/3 of the lap) and nothing more. The second boundary
    # sits at 2/3 and this frame is past it too, but only one boundary is credited per
    # frame: a frame that has skipped a sector has no evidence of when the skipped one was
    # entered, and attributing the whole gap to it is the invention being tested against.
    # The game's 0 -> 2 is one step too many and is counted rather than obeyed.
    assert [c.sector for c in crossings] == [1]
    assert all(not c.inferred for c in crossings), "the game must not be the source of a credit"
    assert mgr.state.disagreements > 0
    assert mgr.state.times_s[1] is None, "sector 2 is not closed by anything here"


# -------------------------------------------------------------- checkpoints


def test_checkpoint_manager_credits_in_order() -> None:
    mgr = CheckpointManager(CheckpointSettings(fractions=tuple(i / 20.0 for i in range(1, 20))))
    crossings = run(mgr, [frame(i * 5.0, float(i)) for i in range(200)])
    assert [c.index for c in crossings] == list(range(19))
    assert mgr.jumps == 0
    assert mgr.state.highest == 18


def test_checkpoint_manager_flags_a_skip() -> None:
    """A jump over several markers at once must be visible, not quietly absorbed.

    This is the property that makes the checkpoint list usable as a progress measure: if a
    car teleports, the count stops agreeing with the lap and that has to be noticeable. The
    markers behind the car are unreachable once it is past them, so they can only be
    written off - and writing them off has to be counted.
    """
    mgr = CheckpointManager(CheckpointSettings(fractions=tuple(i / 20.0 for i in range(1, 20))))
    run(mgr, [frame(i * 5.0, float(i)) for i in range(40)])  # arm up to marker 2
    assert mgr.state.highest == 2
    crossings = run(mgr, [frame(LENGTH_M * 0.95, 10.0)])  # straight past everything
    assert mgr.jumps > 0, "a jump must raise the alarm, not just stop the count"
    assert mgr.state.skipped > 0, "markers left behind have to be accounted for"
    # Only the marker that was actually due is paid out; the rest of the swept run is not,
    # because the car demonstrably did not reach them one at a time.
    assert [c.index for c in crossings] == [3]


def test_checkpoint_manager_new_lap_restarts() -> None:
    mgr = CheckpointManager(CheckpointSettings(fractions=(0.25, 0.5, 0.75)))
    run(mgr, [frame(0.0, 0.0), frame(LENGTH_M * 0.3, 2.0)])
    assert mgr.state.highest == 0
    mgr.new_lap()
    assert mgr.state.highest == -1
    assert mgr.state.passed == set()


# ---------------------------------------------------------------- off-track


def test_offtrack_enters_and_exits() -> None:
    mgr = OffTrackManager(OffTrackSettings())
    frames = [
        frame(0.0, 0.0, surface=GRASS),
        frame(10.0, 2.0, surface=GRASS),
        frame(20.0, 4.0, surface=TARMAC),
    ]
    run(mgr, frames[:2])
    state = mgr.update(frames[2], read_progress(frames[2], None))
    assert not state.off_track
    assert len(state.events) == 1
    assert state.duration_s > 0.0


def test_offtrack_needs_more_than_a_bad_surface() -> None:
    """Grass counts as off only when the rule allows it."""
    assert OffTrackManager(OffTrackSettings(bad_surface_counts=True)).update(
        frame(0.0, 0.0, surface=GRASS), read_progress(frame(0.0, 0.0), None)
    ).off_track
    assert not OffTrackManager(OffTrackSettings(bad_surface_counts=False)).update(
        frame(0.0, 0.0, surface=GRASS), read_progress(frame(0.0, 0.0), None)
    ).off_track


def test_offtrack_holds_hysteresis(geometry) -> None:
    """Once off, the car stays off until it is inside the *exit* distance.

    Clearing at the enter distance instead would make the shutdown trigger chatter on the
    threshold, and a car running exactly along the boundary would flicker every frame.
    """
    mgr = OffTrackManager(OffTrackSettings(enter_distance_m=8.0, exit_distance_m=4.0))
    provider = make_curvature_provider(geometry)
    state = mgr.update(on_line(geometry, 100.0, 12.0, 0.0),
                       read_progress(on_line(geometry, 100.0, 12.0, 0.0), provider))
    assert state.off_track, "12 m out is past the 8 m enter distance"
    state = mgr.update(on_line(geometry, 100.0, 6.0, 1.0),
                       read_progress(on_line(geometry, 100.0, 6.0, 1.0), provider))
    assert state.off_track, "6 m is outside the 4 m exit distance, so still off"
    state = mgr.update(on_line(geometry, 100.0, 2.0, 2.0),
                       read_progress(on_line(geometry, 100.0, 2.0, 2.0), provider))
    assert not state.off_track, "2 m is inside the exit distance, so back on"


def test_offtrack_reports_the_peak_distance(geometry) -> None:
    mgr = OffTrackManager(OffTrackSettings())
    provider = make_curvature_provider(geometry)
    for offset, t in ((10.0, 0.0), (25.0, 1.0), (1.0, 2.0)):
        f = on_line(geometry, 100.0, offset, t)
        state = mgr.update(f, read_progress(f, provider))
    assert state.events[0].max_distance_m == pytest.approx(25.0, abs=0.5)
    assert state.peak_distance_m == pytest.approx(25.0, abs=0.5)


# ------------------------------------------------------------------ records


def test_records_track_the_best_lap() -> None:
    records = BestRecords()
    first = completion(lap_number=1, lap_time_s=30.0)
    records.submit(first)
    assert records.best_lap is first
    records.submit(completion(lap_number=2, lap_time_s=31.0, sector_times_s=(10.0, 10.0, 11.0)))
    assert records.best_lap is first
    update = records.submit(
        completion(lap_number=3, lap_time_s=29.0, sector_times_s=(9.0, 10.0, 10.0))
    )
    assert records.best_lap is not None and records.best_lap.lap_time_s == 29.0
    assert update.is_best_lap
    assert update.previous_best_s == pytest.approx(30.0)


def test_records_keep_invalid_laps_out_of_the_references() -> None:
    """An invalidated lap is kept in the log for display, but must never become a reference:
    a fast invalidated lap would otherwise set both the best lap and the theoretical lap, and
    every subsequent target time would be built on it."""
    records = BestRecords()
    records.submit(
        completion(lap_time_s=10.0, valid=False, sector_count=0,
                   sector_times_s=(None, None, None))
    )
    assert records.best_lap is None
    assert records.theoretical_lap_time_s is None
    assert records.best_sectors == [None, None, None]


def test_records_establish_a_theoretical_lap() -> None:
    records = BestRecords()
    records.submit(completion(lap_number=1, lap_time_s=30.0))
    assert records.theoretical_lap_time_s == pytest.approx(30.0)
    records.submit(completion(lap_number=2, lap_time_s=29.0, sector_times_s=(9.0, 10.0, 10.0)))
    assert records.theoretical_lap_time_s == pytest.approx(29.0)


def test_records_report_sector_improvements() -> None:
    records = BestRecords()
    records.submit(completion(lap_number=1, sector_times_s=(10.0, 10.0, 10.0)))
    update = records.submit(
        completion(lap_number=2, lap_time_s=30.0, sector_times_s=(9.0, 10.0, 11.0))
    )
    assert update.improved_sectors == (0,)


# ------------------------------------------------------------- end to end


def test_racing_state_produces_self_consistent_laps(provider, geometry) -> None:
    """The whole contract, driven for real: two laps, and the parts must add up.

    A lap whose sectors do not sum to the lap time is the failure mode that motivated
    deriving sector 3 at the seam, so it is asserted rather than assumed.
    """
    from apexrl.mock import MockDriver, MockSimulatorSource

    state = RacingState(provider=provider)
    for f in MockSimulatorSource(MockDriver(geometry, dt_s=0.05)):
        update = state.update(f)
        if update.lap_completed is not None and update.lap_completed.lap_number >= 2:
            break

    assert state.records.best_lap is not None
    for done in state.records.laps:
        assert done.sector_count == 3
        total = sum(v for v in done.sector_times_s if v is not None)
        assert total == pytest.approx(done.lap_time_s, abs=0.05)
    assert state.checkpoints.jumps == 0
    assert state.sectors.state.disagreements == 0

    # The lap manager's own history must carry the same sector times as the published event.
    # A completion is frozen, so the sector times arrive as a replacement object, and
    # without an explicit swap the manager keeps the original: `records.laps` would look
    # perfect while `laps.completions` showed `None` for the same laps. Reading the history
    # is the ordinary thing to do, and it would look like a timing bug rather than a
    # bookkeeping one.
    assert state.laps.completions
    for recorded in state.laps.completions:
        assert recorded.sector_count == 3, f"lap {recorded.lap_number} lost its sectors"
        total = sum(v for v in recorded.sector_times_s if v is not None)
        assert total == pytest.approx(recorded.lap_time_s, abs=0.05)


def test_racing_state_survives_a_gap_in_the_stream(provider, geometry) -> None:
    """A control loop must not be taken down by bookkeeping, and a frame too broken to
    place must still return an update."""
    state = RacingState(provider=provider)
    update = state.update(frame(0.0, 0.0, length_m=0.0, valid=False,
                                invalid_reason="stale"))
    assert update.lap_completed is None
    assert update.progress.available is False
    assert state.frames == 1


def test_racing_state_reset_clears_records(provider, geometry) -> None:
    from apexrl.mock import MockDriver, MockSimulatorSource

    state = RacingState(provider=provider)
    for f in MockSimulatorSource(MockDriver(geometry, dt_s=0.05)):
        if state.update(f).lap_completed is not None:
            break
    assert state.records.laps
    state.reset()
    assert state.records.laps == []
    assert state.records.best_lap is None
    assert state.frames == 0


def test_racing_update_is_frozen(provider) -> None:
    """A published update must not change under whoever is holding it."""
    state = RacingState(provider=provider)
    update = state.update(frame(0.0, 0.0))
    with pytest.raises(dataclasses.FrozenInstanceError):
        update.went_offtrack = True  # type: ignore[misc]
