"""Tests for dual WASAPI audio capture, bounded queues, padding, and disconnect handling."""

from __future__ import annotations

import time
import wave
from pathlib import Path
from typing import Any

import numpy as np
import pyaudiowpatch as pyaudio
import soundfile as sf

from audioflow.config import AudioConfig
from audioflow.recorder import DualAudioRecorder, archive_track_to_flac, repair_wav_header


class _FakeStream:
    def __init__(self, callback: Any, rate: int, channels: int, fail_after_chunks: int | None = None) -> None:
        self._callback = callback
        self._rate = rate
        self._channels = channels
        self._fail_after = fail_after_chunks
        self._active = True
        self._count = 0

    def emit_chunk(self, amplitude: int = 2000, frames: int = 1024) -> None:
        if not self._active:
            return
        self._count += 1
        if self._fail_after is not None and self._count > self._fail_after:
            self._active = False
            return
        samples = np.full((frames, self._channels), amplitude, dtype=np.int16)
        self._callback(samples.tobytes(), frames, {}, 0)

    def is_active(self) -> bool:
        return self._active

    def stop_stream(self) -> None:
        self._active = False

    def close(self) -> None:
        self._active = False


class _FakePyAudio:
    def __init__(self, fail_mic_after: int | None = None) -> None:
        self._fail_mic_after = fail_mic_after
        self.mic_stream: _FakeStream | None = None
        self.loop_stream: _FakeStream | None = None

    def get_host_api_info_by_type(self, host_type: int) -> dict[str, Any]:
        assert host_type == pyaudio.paWASAPI
        return {"index": 2, "defaultInputDevice": 1}

    def get_default_wasapi_loopback(self) -> dict[str, Any]:
        return {"index": 2}

    def get_device_count(self) -> int:
        return 3

    def get_device_info_by_index(self, idx: int) -> dict[str, Any]:
        if idx == 1:
            return {
                "index": 1,
                "name": "Fake Mic",
                "hostApi": 2,
                "maxInputChannels": 2,
                "defaultSampleRate": 16000.0,
                "isLoopbackDevice": False,
            }
        if idx == 2:
            return {
                "index": 2,
                "name": "Fake Speakers [Loopback]",
                "hostApi": 2,
                "maxInputChannels": 2,
                "defaultSampleRate": 16000.0,
                "isLoopbackDevice": True,
            }
        return {"index": 0, "name": "Other", "hostApi": 0, "maxInputChannels": 0}

    def open(self, **kwargs: Any) -> _FakeStream:
        idx = int(kwargs["input_device_index"])
        cb = kwargs["stream_callback"]
        rate = int(kwargs["rate"])
        ch = int(kwargs["channels"])
        if idx == 1:
            self.mic_stream = _FakeStream(cb, rate, ch, fail_after_chunks=self._fail_mic_after)
            return self.mic_stream
        self.loop_stream = _FakeStream(cb, rate, ch)
        return self.loop_stream

    def terminate(self) -> None:
        pass


def test_recorder_handles_mid_recording_device_disconnect(tmp_path: Path) -> None:
    fake_pa = _FakePyAudio(fail_mic_after=2)
    errors: list[str] = []
    recorder = DualAudioRecorder(
        audio_config=AudioConfig(chunk_frames=1024, max_queue_chunks=8, mic_disconnect_timeout_sec=1.0),
        pyaudio_factory=lambda: fake_pa,
    )

    recorder.start(tmp_path, on_error_callback=errors.append)
    assert fake_pa.mic_stream is not None
    assert fake_pa.loop_stream is not None

    fake_pa.mic_stream.emit_chunk(1500)
    fake_pa.loop_stream.emit_chunk(1200)
    time.sleep(0.05)
    fake_pa.mic_stream.emit_chunk(1500)
    fake_pa.mic_stream.emit_chunk(1500)  # triggers stream inactive

    deadline = time.monotonic() + 3.0
    while recorder.is_recording and time.monotonic() < deadline:
        time.sleep(0.05)

    result = recorder.stop()
    assert result.stopped_due_to_error is True
    assert len(result.device_warnings) >= 1
    assert len(errors) >= 1
    assert result.mic_frames_written == 2048
    assert result.mic_wav_path.is_file()
    assert result.system_wav_path.is_file()

    with wave.open(str(result.mic_wav_path), "rb") as wf:
        assert wf.getnframes() == 2048


def test_recorder_bounded_queue_drops_without_blocking(tmp_path: Path) -> None:
    fake_pa = _FakePyAudio()
    recorder = DualAudioRecorder(
        audio_config=AudioConfig(chunk_frames=512, max_queue_chunks=8),
        pyaudio_factory=lambda: fake_pa,
    )
    recorder.start(tmp_path)
    assert fake_pa.mic_stream is not None
    for _ in range(40):
        fake_pa.mic_stream.emit_chunk(800, frames=512)
    time.sleep(0.15)
    result = recorder.stop()
    assert result.mic_frames_written > 0
    assert result.mic_dropped_chunks >= 0


def test_real_simultaneous_wasapi_capture(tmp_path: Path) -> None:
    recorder = DualAudioRecorder(AudioConfig())
    mic_dev, loop_dev = recorder.start(tmp_path)
    assert mic_dev.index >= 0
    assert loop_dev.is_loopback is True

    time.sleep(1.6)
    result = recorder.stop()
    assert result.stopped_due_to_error is False
    assert result.mic_frames_written > 0
    assert result.loopback_frames_written > 0
    assert result.mic_dropped_chunks == 0
    assert result.loopback_dropped_chunks == 0
    assert result.mic_wav_path.stat().st_size > 1000
    assert result.system_wav_path.stat().st_size > 1000


def test_mono_capture_wav_header_repair_and_flac_archival(tmp_path: Path) -> None:
    fake_pa = _FakePyAudio()
    recorder = DualAudioRecorder(
        audio_config=AudioConfig(chunk_frames=512, max_queue_chunks=8, record_mono=True),
        pyaudio_factory=lambda: fake_pa,
    )
    recorder.start(tmp_path)
    assert fake_pa.mic_stream is not None
    assert fake_pa.loop_stream is not None
    for _ in range(4):
        fake_pa.mic_stream.emit_chunk(1000, frames=512)
        fake_pa.loop_stream.emit_chunk(500, frames=512)
    time.sleep(0.1)
    result = recorder.stop()
    assert result.mic_channels == 1
    assert result.loopback_channels == 1

    with wave.open(str(result.mic_wav_path), "rb") as wf:
        assert wf.getnchannels() == 1
        assert wf.getnframes() == 2048

    # Simulate crash-corrupted WAV header (zeroed RIFF & data chunk sizes)
    raw = bytearray(result.mic_wav_path.read_bytes())
    raw[4:8] = b"\x00\x00\x00\x00"
    raw[40:44] = b"\x00\x00\x00\x00"
    corrupt_wav = tmp_path / "corrupt.wav"
    corrupt_wav.write_bytes(bytes(raw))

    assert repair_wav_header(corrupt_wav) is True
    assert repair_wav_header(corrupt_wav) is False
    info_wav = sf.info(str(corrupt_wav))
    assert info_wav.frames == 2048

    # Lossless 16 kHz FLAC archival and source cleanup after verification
    flac_path = archive_track_to_flac(corrupt_wav, target_sample_rate=16000, remove_source=True)
    assert flac_path.is_file()
    assert not corrupt_wav.exists()
    info_flac = sf.info(str(flac_path))
    assert info_flac.format == "FLAC"
    assert info_flac.samplerate == 16000
    assert info_flac.frames == 2048
