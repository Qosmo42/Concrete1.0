"""Tests for SessionManager end-to-end lifecycle and CustomTkinter GUI responsiveness."""

from __future__ import annotations

import json
import time
from datetime import UTC
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import soundfile as sf

from audioflow.config import AppConfig
from audioflow.devices import AudioDeviceInfo
from audioflow.gui import AudioFlowApp
from audioflow.meeting_detector import MeetingCandidate
from audioflow.recorder import RecordingResult
from audioflow.session_manager import SessionManager, SessionState
from audioflow.transcriber import OfflineTranscriber


class _StubRecorder:
    def __init__(self, mic_samples: np.ndarray, sys_samples: np.ndarray) -> None:
        self._mic_samples = mic_samples
        self._sys_samples = sys_samples
        self._recording = False
        self._session_dir: Path | None = None

    @property
    def is_recording(self) -> bool:
        return self._recording

    def get_levels(self) -> tuple[float, float]:
        return (0.25, 0.15) if self._recording else (0.0, 0.0)

    def get_elapsed_seconds(self) -> float:
        return 1.2 if self._recording else 0.0

    def start(self, session_dir: Path, **kwargs: object) -> tuple[AudioDeviceInfo, AudioDeviceInfo]:
        self._session_dir = session_dir
        self._recording = True
        sf.write(str(session_dir / "microphone.wav"), self._mic_samples, 16000, subtype="PCM_16")
        sf.write(str(session_dir / "system_audio.wav"), self._sys_samples, 16000, subtype="PCM_16")
        mic_dev = AudioDeviceInfo(0, "Stub Mic", 1, 16000, False, True)
        loop_dev = AudioDeviceInfo(1, "Stub Loopback", 1, 16000, True, True)
        return (mic_dev, loop_dev)

    def stop(self) -> RecordingResult:
        from datetime import datetime, timedelta

        assert self._session_dir is not None
        self._recording = False
        now = datetime.now(UTC)
        return RecordingResult(
            session_dir=self._session_dir,
            mic_wav_path=self._session_dir / "microphone.wav",
            system_wav_path=self._session_dir / "system_audio.wav",
            started_at=now - timedelta(seconds=2),
            ended_at=now,
            duration_seconds=2.0,
            mic_device_name="Stub Mic",
            loopback_device_name="Stub Loopback",
            mic_sample_rate=16000,
            loopback_sample_rate=16000,
            mic_channels=1,
            loopback_channels=1,
            mic_frames_written=len(self._mic_samples),
            loopback_frames_written=len(self._sys_samples),
            mic_dropped_chunks=0,
            loopback_dropped_chunks=0,
        )


def test_session_manager_full_automated_outputs(tmp_path: Path) -> None:
    cfg = AppConfig(storage_dir=str(tmp_path / "sessions"))
    cfg.meeting_detection.enabled = False

    sr = 16000
    mic_audio = np.full(sr * 2, 0.04, dtype=np.float32)
    sys_audio = np.full(sr * 2, 0.03, dtype=np.float32)

    class _FakeModel:
        def transcribe(self, audio: np.ndarray, **kwargs: object) -> tuple[list[object], object]:
            return (
                [SimpleNamespace(start=0.2, end=1.5, text="Automated test utterance")],
                SimpleNamespace(language="en", language_probability=0.98),
            )

    recorder = _StubRecorder(mic_audio, sys_audio)
    transcriber = OfflineTranscriber(cfg, model_factory=lambda *a, **kw: _FakeModel())
    manager = SessionManager(cfg, recorder=recorder, transcriber=transcriber)  # type: ignore[arg-type]
    manager.startup()

    try:
        session_dir = manager.authorize_and_start(trigger_mode="manual")
        assert manager.state == SessionState.RECORDING

        future = manager.stop_and_transcribe()
        result = future.result(timeout=10.0)
        assert manager.state == SessionState.COMPLETED
        assert len(result.segments) == 2

        for expected in (
            "microphone.flac",
            "system_audio.flac",
            "transcript.txt",
            "transcript.json",
            "metadata.json",
        ):
            assert (session_dir / expected).is_file(), f"Missing {expected}"

        assert not (session_dir / "microphone.wav").exists()
        assert not (session_dir / "system_audio.wav").exists()

        meta = json.loads((session_dir / "metadata.json").read_text(encoding="utf-8"))
        assert meta["processing_status"] == "completed"
        assert meta["authorized_by_user"] is True
        assert meta["audio_storage"]["archive_format"] == "flac_16k"
    finally:
        manager.shutdown(wait_for_transcription=True)


def test_interrupted_session_recovery_and_meeting_end_auto_stop(tmp_path: Path) -> None:
    import wave

    sessions_root = tmp_path / "sessions"
    interrupted = sessions_root / "2026-12-17_10-00-00_abc123"
    interrupted.mkdir(parents=True)

    # Create a real WAV and corrupt its header to simulate crash during recording
    mic_wav = interrupted / "microphone.wav"
    with wave.open(str(mic_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes((np.full(8000, 1000, dtype=np.int16)).tobytes())
    raw = bytearray(mic_wav.read_bytes())
    raw[4:8] = b"\x00\x00\x00\x00"
    raw[40:44] = b"\x00\x00\x00\x00"
    mic_wav.write_bytes(bytes(raw))

    (interrupted / "metadata.json").write_text(
        json.dumps(
            {
                "session_id": "2026-12-17_10-00-00_abc123",
                "started_at": "2026-12-17T10:00:00+00:00",
                "processing_status": "recording",
                "authorized_by_user": True,
                "trigger_mode": "manual",
            }
        ),
        encoding="utf-8",
    )

    cfg = AppConfig(storage_dir=str(sessions_root))
    cfg.meeting_detection.enabled = False
    cfg.audio.keep_raw_wav = True

    class _FakeModel:
        def transcribe(self, audio: np.ndarray, **kwargs: object) -> tuple[list[object], object]:
            return (
                [SimpleNamespace(start=0.0, end=0.5, text="Recovered utterance")],
                SimpleNamespace(language="en", language_probability=0.99),
            )

    sr = 16000
    recorder = _StubRecorder(np.full(sr, 0.04, dtype=np.float32), np.zeros(sr, dtype=np.float32))
    transcriber = OfflineTranscriber(cfg, model_factory=lambda *a, **kw: _FakeModel())
    manager = SessionManager(cfg, recorder=recorder, transcriber=transcriber)  # type: ignore[arg-type]
    manager.startup()

    try:
        assert len(manager.recoverable_sessions) == 1
        rec_info = manager.recoverable_sessions[0]
        assert "microphone.wav" in rec_info.repaired_wavs

        fut = manager.recover_and_transcribe(interrupted)
        res = fut.result(timeout=10.0)
        assert len(res.segments) == 1
        assert (interrupted / "transcript.txt").is_file()
        assert (interrupted / "microphone.wav").is_file()  # keep_raw_wav=True preserved WAV
        assert (interrupted / "microphone.flac").is_file()

        # Verify automatic stop+transcribe when tracked meeting ends
        cand = MeetingCandidate(
            app_name="Microsoft Teams",
            process_name="ms-teams.exe",
            window_title="Sync | Microsoft Teams",
            mic_active=True,
            confidence="high",
            key="ms-teams.exe:sync | microsoft teams",
        )
        session2 = manager.authorize_and_start(
            trigger_mode="meeting_detected",
            meeting_app="Microsoft Teams",
            meeting_candidate=cand,
        )
        assert manager.state == SessionState.RECORDING
        manager._handle_meeting_ended(cand.key, "Microsoft Teams call ended")
        assert manager._pending_future is not None
        manager._pending_future.result(timeout=10.0)
        assert manager.state == SessionState.COMPLETED
        assert (session2 / "transcript.txt").is_file()
    finally:
        manager.shutdown(wait_for_transcription=True)


def test_gui_instantiation_and_responsiveness(tmp_path: Path) -> None:
    cfg = AppConfig(storage_dir=str(tmp_path / "gui_sessions"))
    cfg.meeting_detection.enabled = False

    sr = 16000
    recorder = _StubRecorder(np.zeros(sr, dtype=np.float32), np.zeros(sr, dtype=np.float32))

    class _SlowModel:
        def transcribe(self, audio: np.ndarray, **kwargs: object) -> tuple[list[object], object]:
            time.sleep(0.4)
            return ([], SimpleNamespace(language="en", language_probability=1.0))

    transcriber = OfflineTranscriber(cfg, model_factory=lambda *a, **kw: _SlowModel())
    manager = SessionManager(cfg, recorder=recorder, transcriber=transcriber)  # type: ignore[arg-type]

    app = AudioFlowApp(config=cfg, session_manager=manager, enable_tray=False)
    app.withdraw()

    ticks: list[float] = []

    def _measure_tick() -> None:
        ticks.append(time.perf_counter())
        if len(ticks) < 6:
            app.after(50, _measure_tick)
        else:
            app._on_close()

    app.after(50, _measure_tick)
    app.mainloop()

    assert len(ticks) >= 6
    intervals = [ticks[i] - ticks[i - 1] for i in range(1, len(ticks))]
    assert max(intervals) < 0.35


def test_gui_v03_controls_and_progressive_session(tmp_path: Path) -> None:
    cfg = AppConfig(storage_dir=str(tmp_path / "prog_sessions"))
    cfg.meeting_detection.enabled = False
    cfg.transcription.progressive_enabled = True
    cfg.transcription.progressive_chunk_seconds = 5.0
    cfg.transcription.vad_pre_gate = False
    cfg.transcription.normalize_low_volume = False

    sr = 16000
    speech = np.full(sr * 6, 0.05, dtype=np.float32)

    class _StreamingStubRecorder(_StubRecorder):
        def start(self, session_dir: Path, **kwargs: object) -> tuple[AudioDeviceInfo, AudioDeviceInfo]:
            devs = super().start(session_dir, **kwargs)
            cb = kwargs.get("on_pcm_chunk")
            if callable(cb):
                pcm = (speech * 32767.0).astype(np.int16).tobytes()
                cb("ME", pcm, sr)
            return devs

    class _FakeModel:
        def transcribe(self, audio: np.ndarray, **kwargs: object) -> tuple[list[object], object]:
            return (
                [SimpleNamespace(start=0.2, end=1.4, text="Live progressive utterance")],
                SimpleNamespace(language="en", language_probability=0.99),
            )

    recorder = _StreamingStubRecorder(speech, np.zeros(sr * 6, dtype=np.float32))
    transcriber = OfflineTranscriber(cfg, model_factory=lambda *a, **kw: _FakeModel())
    manager = SessionManager(cfg, recorder=recorder, transcriber=transcriber)  # type: ignore[arg-type]

    app = AudioFlowApp(config=cfg, session_manager=manager, enable_tray=False)
    app.withdraw()
    try:
        assert app._cloud_badge.cget("text") == "OFFLINE"
        assert "Backlog:" in app._provider_label.cget("text")
        app._on_engine_selected("Whisper Small")
        assert manager.get_active_provider_info()["effective_provider"] == "whisper_local"

        manager.authorize_and_start(trigger_mode="manual")
        fut = manager.stop_and_transcribe()
        res = fut.result(timeout=10.0)
        assert res.progressive is True
        assert any("Live progressive utterance" in s.text for s in res.segments)
        assert any("SYSTEM AUDIO is silent" in w for w in res.audio_warnings)
    finally:
        app._on_close()
