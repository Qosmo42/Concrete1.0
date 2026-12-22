"""Tests for telemetry recording, offline replay and the rolling buffer.

The recording format is long-lived data, so these tests care about more than the happy
path: a file written by a killed process, a record written by a newer build, and a
frame whose fields were never populated all have to degrade safely rather than raise.
"""

from __future__ import annotations

import dataclasses
import json
import logging
from pathlib import Path

import pytest

from apexrl.recording import (
    RecordedSession,
    RecordedTelemetrySource,
    RecordingFormatError,
    RecordingMetadata,
    TelemetryRecorder,
    frame_from_dict,
    frame_to_dict,
    read_metadata,
)
from apexrl.telemetry.base import (
    LIVE_MODE,
    MOCK_MODE,
    TelemetryFrame,
    TelemetrySource,
)
from apexrl.telemetry.telemetry_buffer import TelemetryBuffer

# --------------------------------------------------------------------------- helpers


def _frame(index: int, **overrides) -> TelemetryFrame:
    """A frame stamped at a deterministic instant, so ordering is checkable."""
    frame = TelemetryFrame(
        speed_kmh=float(100 + index),
        gear=index % 9,
        current_lap_num=index,
        tyre_compound="C3",
        wheel_slip=(0.1, 0.2, 0.3, 0.4),
        surface_types=(2, 2, 2, 2),
        tyre_wear=(10.5, 11.25, 12.0, 13.75),
        tyre_surface_temperature_c=(60 + index, 61, 62, 63),
        tyre_internal_temperature_c=(70, 71, 72, 73),
        tyre_pressure=(21.0, 21.1, 21.2, 21.3),
        damage={"total": index, "aero_worst": 1},
        sector_times_s=(30.0 + index, 31.0, None),
        last_lap_time_s=None if index == 0 else 90.0 + index,
        track_id=7,
        **overrides,
    )
    return frame.stamp(
        monotonic_s=1000.0 + index * 0.02, unix_s=1_700_000_000.0 + index * 0.02
    )


def _record(path: Path, count: int = 5, **kwargs) -> TelemetryRecorder:
    """Record ``count`` frames. ``kwargs`` go to the recorder, ``frame_kwargs`` to the frames."""
    frame_kwargs = kwargs.pop("frame_kwargs", {})
    recorder = TelemetryRecorder(path, **kwargs)
    for i in range(count):
        recorder.write(_frame(i, **frame_kwargs))
    return recorder


def _approx_equal(a, b) -> bool:
    """Compare frames allowing for float32-sized error on values that came off the wire."""
    if isinstance(a, float) or isinstance(b, float):
        if a is None or b is None:
            return a is b
        return abs(float(a) - float(b)) < 1e-6
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        return len(a) == len(b) and all(_approx_equal(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return set(a) == set(b) and all(_approx_equal(a[k], b[k]) for k in a)
    return a == b


# ------------------------------------------------------------------------------ codec


class TestFrameCodec:
    def test_round_trips_every_field(self):
        original = _frame(3, mode=LIVE_MODE, source="f1_2021_udp")
        restored = frame_from_dict(frame_to_dict(original))

        differing = [
            f.name
            for f in dataclasses.fields(TelemetryFrame)
            if not _approx_equal(getattr(original, f.name), getattr(restored, f.name))
        ]
        assert differing == [], f"fields lost in round trip: {differing}"

    def test_restores_container_types(self):
        """Tuples must come back as tuples, not the JSON lists they were written as."""
        restored = frame_from_dict(frame_to_dict(_frame(1)))

        assert isinstance(restored.wheel_slip, tuple)
        assert isinstance(restored.surface_types, tuple)
        assert isinstance(restored.damage, dict)
        assert restored.sector_times_s == (31.0, 31.0, None)
        assert isinstance(restored.speed_kmh, float)
        assert isinstance(restored.current_lap_num, int)

    def test_to_dict_does_not_alias_the_live_frame(self):
        frame = _frame(0)
        payload = frame_to_dict(frame)
        payload["surface_types"].append(99)
        payload["damage"]["total"] = -1

        assert frame.surface_types == (2, 2, 2, 2)
        assert frame.damage["total"] == 0

    def test_missing_fields_fall_back_to_declared_defaults(self):
        restored = frame_from_dict({"speed_kmh": 123.0})

        assert restored.speed_kmh == 123.0
        assert restored.surface_types == TelemetryFrame().surface_types
        assert restored.damage == {}
        assert restored.valid is True
        assert restored.mode == MOCK_MODE

    @pytest.mark.parametrize(
        "bad",
        [
            {"speed_kmh": "not a number"},
            {"surface_types": "not a list"},
            {"damage": ["not", "a", "mapping"]},
            {"current_lap_num": None},
        ],
    )
    def test_unusable_values_degrade_to_defaults(self, bad):
        """A corrupt value must not become a None or a string inside a live frame."""
        restored = frame_from_dict(bad)

        assert isinstance(restored.speed_kmh, float)
        assert isinstance(restored.surface_types, tuple)
        assert isinstance(restored.damage, dict)
        assert isinstance(restored.current_lap_num, int)

    def test_rejects_a_non_object_record(self):
        with pytest.raises(TypeError):
            frame_from_dict([1, 2, 3])

    def test_sparse_omits_defaulted_fields(self):
        frame = TelemetryFrame(speed_kmh=123.0)
        dense = frame_to_dict(frame)
        sparse = frame_to_dict(frame, sparse=True)

        assert "speed_kmh" in sparse
        assert "brake" not in sparse
        assert "surface_types" not in sparse
        assert len(sparse) < len(dense)

    def test_sparse_keeps_falsy_values_that_are_not_the_default(self):
        """A field that is genuinely False/0-but-not-default must still be written."""
        frame = TelemetryFrame(valid=False, pit_status=0, damage={"total": 0})
        sparse = frame_to_dict(frame, sparse=True)

        assert "valid" in sparse and sparse["valid"] is False
        assert "damage" in sparse
        # 0 is the default for pit_status, so it may be omitted; the point is that
        # False is not confused with an int 0 default.
        assert sparse.get("pit_status", 0) == 0

    def test_sparse_round_trip_is_lossless(self):
        """Omitting defaults must reconstruct the identical frame."""
        # A default-valued field is the interesting case here, so build the frame
        # explicitly rather than through _frame, which always sets damage.
        original = TelemetryFrame(
            speed_kmh=123.0, gear=4, pit_status=0, valid=False, mode=LIVE_MODE
        )
        restored = frame_from_dict(frame_to_dict(original, sparse=True))

        differing = [
            f.name
            for f in dataclasses.fields(TelemetryFrame)
            if not _approx_equal(getattr(original, f.name), getattr(restored, f.name))
        ]
        assert differing == [], f"sparse round trip lost: {differing}"

    def test_sparse_preserves_fields_unknown_to_this_build(self):
        restored = frame_from_dict(
            frame_to_dict(TelemetryFrame(speed_kmh=200.0), sparse=True)
            | {"some_future_field": 7}
        )
        assert restored.extra["_unknown_fields"] == {"some_future_field": 7}

    def test_preserves_fields_unknown_to_this_build(self):
        """A newer build's extra fields must survive visibly, not vanish silently."""
        restored = frame_from_dict({"speed_kmh": 200.0, "some_future_field": 7})

        assert restored.extra["_unknown_fields"] == {"some_future_field": 7}
        assert restored.speed_kmh == 200.0


# --------------------------------------------------------------------------- recorder


class TestTelemetryRecorder:
    def test_writes_metadata_header_before_any_frame(self, tmp_path):
        target = tmp_path / "session.jsonl"
        recorder = _record(target, model="ppo-v3", experiment_id="exp-014")
        recorder.close()

        lines = target.read_text(encoding="utf-8").strip().splitlines()
        assert len(lines) == 6  # header + 5 frames
        header = json.loads(lines[0])
        assert "metadata" in header
        assert header["metadata"]["model"] == "ppo-v3"
        assert header["metadata"]["experiment_id"] == "exp-014"

    def test_metadata_records_the_required_session_facts(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(
            target,
            game="f1_2021",
            track_id=7,
            track_name="Silverstone",
            session_uid=1234,
            session_type="Race",
            model="ppo-v3",
            experiment_id="exp-014",
            frame_kwargs={"mode": LIVE_MODE, "source": "f1_2021_udp"},
        ):
            pass

        meta = read_metadata(target)
        assert meta["schema_version"] >= 1
        assert meta["started_unix_s"] > 0
        assert meta["started_monotonic_s"] > 0
        assert meta["game"] == "f1_2021"
        assert meta["track_id"] == 7
        assert meta["track_name"] == "Silverstone"
        assert meta["session_uid"] == 1234
        assert meta["session_type"] == "Race"
        assert meta["model"] == "ppo-v3"
        assert meta["experiment_id"] == "exp-014"
        assert meta["mode"] == LIVE_MODE

    def test_unknown_session_facts_stay_none_rather_than_guessed(self, tmp_path):
        """A recording started before the session packet must not invent a track."""
        target = tmp_path / "session.jsonl"
        with _record(target, model="ppo-v3"):
            pass

        meta = read_metadata(target)
        assert meta["track_id"] is None
        assert meta["session_uid"] is None
        assert meta["game"] is None
        assert meta["model"] == "ppo-v3"

    def test_explicit_metadata_is_not_overwritten_by_defaults(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with TelemetryRecorder(
            target, metadata=RecordingMetadata(model="from-metadata", game="f1_2021")
        ) as recorder:
            pass

        meta = read_metadata(target)
        assert meta["model"] == "from-metadata"
        assert meta["game"] == "f1_2021"

    def test_records_capture_time_not_flush_time(self, tmp_path):
        """The frame is copied on write, so later mutation cannot rewrite history."""
        target = tmp_path / "session.jsonl"
        live = _frame(0, mode=LIVE_MODE, source="f1_2021_udp")
        with TelemetryRecorder(target) as recorder:
            recorder.write(live)
            live.speed_kmh = 999.0
            live.tyre_compound = "MUTATED"

        replayed = next(iter(RecordedSession(target).frames()))
        assert replayed.speed_kmh == 100.0
        assert replayed.tyre_compound == "C3"

    def test_never_clobbers_an_existing_recording_by_default(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 1):
            pass
        second = TelemetryRecorder(target)
        try:
            assert second.path != target
            assert second.path.exists()
        finally:
            second.close()
        assert target.exists(), "the original recording must survive"

    def test_overwrite_is_opt_in(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 1):
            pass
        with TelemetryRecorder(target, overwrite=True) as recorder:
            assert recorder.path == target

    def test_creates_missing_parent_directories(self, tmp_path):
        target = tmp_path / "nested" / "deeper" / "session.jsonl"
        with _record(target, 1):
            pass
        assert target.exists()

    def test_rejects_a_nonsense_flush_interval(self, tmp_path):
        with pytest.raises(ValueError):
            TelemetryRecorder(tmp_path / "s.jsonl", flush_every=0)

    def test_writing_after_close_is_an_error(self, tmp_path):
        recorder = _record(tmp_path / "s.jsonl", 1)
        recorder.close()
        with pytest.raises(RuntimeError):
            recorder.write(_frame(0))

    def test_close_is_idempotent(self, tmp_path):
        recorder = _record(tmp_path / "s.jsonl", 1)
        recorder.close()
        recorder.close()

    def test_frames_are_flushed_immediately(self, tmp_path):
        """A killed process must not lose frames that were already 'written'."""
        target = tmp_path / "session.jsonl"
        recorder = TelemetryRecorder(target)
        recorder.write(_frame(0))
        # Read the file *without* closing the recorder: the header and the frame have to
        # already be on disk, which is the whole reason every line is flushed.
        assert target.read_text(encoding="utf-8").count("\n") == 2
        assert [f.speed_kmh for f in RecordedSession(target).frames()] == [100.0]
        recorder.close()

    def test_counts_frames_excluding_the_header(self, tmp_path):
        recorder = _record(tmp_path / "s.jsonl", 4)
        try:
            assert recorder.frames_written == 4
        finally:
            recorder.close()

    def test_writes_sparsely_to_keep_long_sessions_practical(self, tmp_path):
        """Sparse writing must not make a recording bigger than the dense form."""
        target = tmp_path / "session.jsonl"
        with _record(target, 20):
            pass

        dense_bytes = sum(
            len(json.dumps(frame_to_dict(_frame(i)), separators=(",", ":")).encode())
            for i in range(20)
        )
        recorded_bytes = target.stat().st_size
        assert recorded_bytes <= dense_bytes

    def test_sparse_saves_mostly_on_frames_full_of_defaults(self, tmp_path):
        """The saving is largest when most fields are still at their defaults."""
        # A racing-start frame: valid=True, empty damage, all-neutral motion.
        target = tmp_path / "session.jsonl"
        with TelemetryRecorder(target) as recorder:
            for _ in range(20):
                recorder.write(TelemetryFrame(current_lap_num=1))

        dense_bytes = sum(
            len(
                json.dumps(
                    frame_to_dict(TelemetryFrame(current_lap_num=1)),
                    separators=(",", ":"),
                ).encode()
            )
            for _ in range(20)
        )
        assert target.stat().st_size < dense_bytes / 2

    def test_a_sparse_recording_still_replays_every_value(self, tmp_path):
        target = tmp_path / "session.jsonl"
        originals = [_frame(i) for i in range(10)]
        with TelemetryRecorder(target) as recorder:
            for frame in originals:
                recorder.write(frame)

        replayed = RecordedTelemetrySource(target).all_frames()
        assert len(replayed) == 10
        for original, restored in zip(originals, replayed):
            assert _approx_equal(original.speed_kmh, restored.speed_kmh)
            assert _approx_equal(original.surface_types, restored.surface_types)
            assert _approx_equal(original.damage, restored.damage)
            assert _approx_equal(original.sector_times_s, restored.sector_times_s)


# ------------------------------------------------------------------------------ replay


class TestReplay:
    def test_replays_a_session_without_a_game(self, tmp_path):
        """Replay must not need F1, a socket or a track to be installed."""
        target = tmp_path / "session.jsonl"
        with _record(target, 5, frame_kwargs={"mode": LIVE_MODE, "source": "f1_2021_udp"}):
            pass

        with RecordedTelemetrySource(target) as source:
            assert isinstance(source, TelemetrySource)
            assert source.connected
            speeds = [source.read().speed_kmh for _ in range(5)]
        assert speeds == [100.0, 101.0, 102.0, 103.0, 104.0]

    def test_preserves_a_live_recording_as_live_data(self, tmp_path):
        """A live recording must not be silently relabelled as mock on replay."""
        target = tmp_path / "session.jsonl"
        with _record(
            target, 2, frame_kwargs={"mode": LIVE_MODE, "source": "f1_2021_udp"}
        ):
            pass

        source = RecordedTelemetrySource(target)
        assert source.mode == LIVE_MODE
        assert source.read().mode == LIVE_MODE

    def test_replay_preserves_frame_provenance(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(
            target, 1, frame_kwargs={"mode": LIVE_MODE, "source": "f1_2021_udp"}
        ):
            pass

        frame = RecordedTelemetrySource(target).read()
        assert frame.mode == LIVE_MODE
        assert frame.source == "f1_2021_udp"

    def test_header_adopts_the_provenance_of_the_first_frame(self, tmp_path):
        """The header must not claim a mode the frames contradict."""
        target = tmp_path / "session.jsonl"
        # No ``mode=`` passed to the recorder: it has to learn the mode from the data.
        with _record(
            target, 2, frame_kwargs={"mode": LIVE_MODE, "source": "f1_2021_udp"}
        ):
            pass

        meta = read_metadata(target)
        assert meta["mode"] == LIVE_MODE
        assert meta["source"] == "f1_2021_udp"
        assert all(f.mode == LIVE_MODE for f in RecordedSession(target).frames())

    def test_header_stays_consistent_for_mock_frames(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 2, frame_kwargs={"mode": MOCK_MODE, "source": "mock"}):
            pass

        meta = read_metadata(target)
        assert meta["mode"] == MOCK_MODE
        assert meta["source"] == "mock"

    def test_defaults_to_mock_only_when_the_header_is_silent(self, tmp_path):
        """A recording with no frames has no provenance, so mock is the safe fallback."""
        target = tmp_path / "session.jsonl"
        with TelemetryRecorder(target):
            pass

        assert read_metadata(target)["mode"] is None
        source = RecordedTelemetrySource(target)
        assert source.mode == MOCK_MODE
        assert len(source) == 0

    def test_an_empty_recording_still_gets_a_header(self, tmp_path):
        """Closing without ever writing a frame must still leave a readable file."""
        target = tmp_path / "session.jsonl"
        with TelemetryRecorder(target, model="ppo-v3"):
            pass

        lines = target.read_text(encoding="utf-8").strip().splitlines()
        assert len(lines) == 1
        assert "metadata" in json.loads(lines[0])
        assert list(RecordedSession(target).frames()) == []

    def test_preserves_frame_order_and_timestamps(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 10, frame_kwargs={"mode": LIVE_MODE, "source": "f1_2021_udp"}):
            pass

        frames = list(RecordedTelemetrySource(target).all_frames())
        assert [f.current_lap_num for f in frames] == list(range(10))
        assert all(
            later.host_monotonic_s > earlier.host_monotonic_s
            for earlier, later in zip(frames, frames[1:])
        ), "host monotonic time must be strictly increasing across a recording"
        assert all(
            later.host_unix_s > earlier.host_unix_s
            for earlier, later in zip(frames, frames[1:])
        ), "host wall-clock time must be strictly increasing across a recording"

    def test_recovers_from_a_truncated_final_line(self, tmp_path, caplog):
        """The expected shape of a recording whose writer was killed mid-write."""
        target = tmp_path / "session.jsonl"
        with _record(target, 3, frame_kwargs={"mode": LIVE_MODE, "source": "f1_2021_udp"}):
            pass
        with target.open("a", encoding="utf-8") as handle:
            handle.write('{"frame": {"speed_kmh": 9.9')

        with caplog.at_level(logging.WARNING):
            session = RecordedSession(target)
            frames = list(session.frames())

        assert [f.speed_kmh for f in frames] == [100.0, 101.0, 102.0]
        assert session.malformed_lines == 1
        assert 9.9 not in [f.speed_kmh for f in frames], "the truncated frame must not be recovered"

    def test_strict_mode_refuses_to_skip(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 1):
            pass
        with target.open("a", encoding="utf-8") as handle:
            handle.write("not json\n")

        with pytest.raises(RecordingFormatError):
            list(RecordedSession(target, strict=True).frames())

    def test_rejects_a_file_that_is_not_a_recording(self, tmp_path):
        target = tmp_path / "bad.jsonl"
        target.write_text("this is not json\n", encoding="utf-8")

        with pytest.raises(RecordingFormatError):
            RecordedTelemetrySource(target)

    def test_reads_metadata_without_decoding_every_frame(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 50, model="ppo-v3"):
            pass

        assert read_metadata(target)["model"] == "ppo-v3"

    def test_iterating_consumes_the_shared_cursor(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 3):
            pass

        source = RecordedTelemetrySource(target)
        assert len(list(source)) == 3
        assert source.remaining == 0
        assert not source.connected
        assert source.read() is None

    def test_all_frames_does_not_consume(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 3):
            pass

        source = RecordedTelemetrySource(target)
        assert len(source.all_frames()) == 3
        assert source.remaining == 3

    def test_rewind_restarts_the_session(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 2):
            pass

        source = RecordedTelemetrySource(target)
        assert [source.read().speed_kmh for _ in range(2)] == [100.0, 101.0]
        source.rewind()
        assert source.connected
        assert source.read().speed_kmh == 100.0

    def test_loop_never_exhausts(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 2):
            pass

        source = RecordedTelemetrySource(target, loop=True)
        assert [source.read().speed_kmh for _ in range(5)] == [
            100.0,
            101.0,
            100.0,
            101.0,
            100.0,
        ]

    def test_rejects_a_nonsense_rate(self, tmp_path):
        target = tmp_path / "session.jsonl"
        with _record(target, 1):
            pass
        with pytest.raises(ValueError):
            RecordedTelemetrySource(target, rate_hz=0.0)

    def test_missing_file_is_a_clear_error(self, tmp_path):
        with pytest.raises(FileNotFoundError):
            RecordedTelemetrySource(tmp_path / "absent.jsonl")


# ----------------------------------------------------------------------------- buffer


class TestTelemetryBuffer:
    def test_exposes_the_oldest_retained_frame(self):
        buffer = TelemetryBuffer(maxlen=3)
        for i in range(5):
            buffer.push(_frame(i))

        assert buffer.oldest.speed_kmh == 102.0
        assert buffer.latest.speed_kmh == 104.0

    def test_oldest_falls_back_to_latest_when_history_is_disabled(self):
        """With maxlen=0 nothing is retained, so 'oldest' must still answer."""
        buffer = TelemetryBuffer(maxlen=0)
        buffer.push(_frame(0))

        assert len(buffer) == 0
        assert buffer.oldest is buffer.latest
        assert buffer.latest.speed_kmh == 100.0

    def test_oldest_is_none_when_empty(self):
        assert TelemetryBuffer().oldest is None

    def test_counts_evictions(self):
        buffer = TelemetryBuffer(maxlen=2)
        for i in range(5):
            buffer.push(_frame(i))

        assert buffer.total_written == 5
        assert buffer.total_evicted == 3
        assert len(buffer) == 2

    def test_no_eviction_while_below_capacity(self):
        buffer = TelemetryBuffer(maxlen=4)
        for i in range(3):
            buffer.push(_frame(i))

        assert buffer.total_evicted == 0
        assert not buffer.is_full

    def test_clear_keeps_the_running_totals(self):
        buffer = TelemetryBuffer(maxlen=1)
        for i in range(3):
            buffer.push(_frame(i))
        buffer.clear()

        assert len(buffer) == 0
        assert buffer.latest is None
        assert buffer.total_written == 3

    def test_reset_clears_history_and_counters(self):
        """A new session must not inherit the previous session's totals."""
        buffer = TelemetryBuffer(maxlen=1)
        for i in range(3):
            buffer.push(_frame(i))
        buffer.reset()

        assert len(buffer) == 0
        assert buffer.latest is None
        assert buffer.oldest is None
        assert buffer.total_written == 0
        assert buffer.total_evicted == 0

    def test_stats_report_occupancy(self):
        buffer = TelemetryBuffer(maxlen=8)
        for i in range(4):
            buffer.push(_frame(i))

        stats = buffer.stats()
        assert stats["capacity"] == 8
        assert stats["size"] == 4
        assert stats["fill_ratio"] == pytest.approx(0.5)
        assert stats["total_written"] == 4
        assert stats["total_evicted"] == 0
        assert stats["enabled"] is True

    def test_stats_derive_a_rate_from_frame_timestamps(self):
        buffer = TelemetryBuffer(maxlen=10)
        for i in range(5):  # 0.02 s apart
            buffer.push(_frame(i))

        stats = buffer.stats()
        assert stats["mean_interval_s"] == pytest.approx(0.02)
        assert stats["frame_rate_hz"] == pytest.approx(50.0)
        assert stats["window_s"] == pytest.approx(0.08)

    def test_stats_report_no_rate_without_an_interval(self):
        buffer = TelemetryBuffer(maxlen=10)
        buffer.push(_frame(0))

        stats = buffer.stats()
        assert stats["frame_rate_hz"] is None
        assert stats["mean_interval_s"] is None

    def test_stats_tolerate_unstamped_frames(self):
        """Hand-built frames carry no host timing, so a rate cannot be computed."""
        buffer = TelemetryBuffer(maxlen=10)
        for i in range(3):
            buffer.push(TelemetryFrame(speed_kmh=float(i)))

        stats = buffer.stats()
        assert stats["size"] == 3
        assert stats["frame_rate_hz"] is None
        assert stats["first_monotonic_s"] is None

    def test_describe_mentions_capacity_and_rate(self):
        buffer = TelemetryBuffer(maxlen=4)
        for i in range(5):
            buffer.push(_frame(i))

        text = buffer.describe()
        assert "TelemetryBuffer" in text
        assert "4/4" in text
        assert "50.0Hz" in text
        assert "evicted=1" in text


# ---------------------------------------------------------------------- host timing


class TestHostTiming:
    def test_a_fresh_frame_is_unstamped_and_has_no_age(self):
        frame = TelemetryFrame()

        assert not frame.is_stamped
        assert frame.age_s() is None
        assert frame.host_monotonic_s == 0.0
        assert frame.host_unix_s == 0.0

    def test_stamp_attaches_both_clocks(self):
        frame = TelemetryFrame().stamp(monotonic_s=500.0, unix_s=1_700_000_000.0)

        assert frame.is_stamped
        assert frame.host_monotonic_s == 500.0
        assert frame.host_unix_s == 1_700_000_000.0

    def test_age_is_measured_from_the_monotonic_clock(self):
        frame = TelemetryFrame().stamp(monotonic_s=500.0, unix_s=1.0)

        assert frame.age_s(now_monotonic_s=500.25) == pytest.approx(0.25)

    def test_age_never_goes_negative(self):
        """A monotonic clock cannot run backwards, so clamp rather than return < 0."""
        frame = TelemetryFrame().stamp(monotonic_s=500.0)

        assert frame.age_s(now_monotonic_s=499.0) == 0.0

    def test_replaying_does_not_restamp_a_captured_frame(self, tmp_path):
        """A replayed session must keep its capture time, not look captured now."""
        target = tmp_path / "session.jsonl"
        captured = _frame(0).stamp(monotonic_s=123.0, unix_s=1_700_000_000.0)
        with TelemetryRecorder(target) as recorder:
            recorder.write(captured)

        replayed = RecordedTelemetrySource(target).all_frames()[0]
        assert replayed.host_monotonic_s == 123.0
        assert replayed.host_unix_s == 1_700_000_000.0
