"""Unit tests for M1 audio resampling, ring buffering, echo detection, and capture recovery."""

from __future__ import annotations

import logging
import os
import queue
import time
from typing import Any

import numpy as np
import pytest

from occi.audio.capture import (
    AudioStreamWorker,
    DualAudioCaptureManager,
    put_drop_oldest,
)
from occi.audio.devices import (
    list_input_devices,
    list_loopback_devices,
    resolve_input_device,
)
from occi.audio.echo_check import ECHO_WARNING_TEXT, EchoDetector
from occi.audio.resample import (
    AudioResampler,
    compute_rms_and_peak,
    downmix_to_mono,
    resample_pcm16,
)
from occi.audio.ring_buffer import AudioRingBuffer
from occi.config import AudioConfig
from occi.events import AudioFrame, EchoWarningEvent, StreamHealthEvent


def test_resample_48k_stereo_to_16k_mono_preserves_tone() -> None:
    """Resampling a 48 kHz stereo 440 Hz tone produces ~16 kHz mono at 440 Hz."""
    in_rate = 48000
    duration_s = 0.5
    t = np.arange(int(in_rate * duration_s), dtype=np.float32) / in_rate
    mono = 0.5 * np.sin(2.0 * np.pi * 440.0 * t)
    stereo = np.column_stack((mono, mono * 0.5))
    pcm_in = np.round(stereo * 32767.0).astype(np.int16).ravel()

    pcm_out = resample_pcm16(pcm_in, in_rate=48000, out_rate=16000, in_channels=2)
    assert pcm_out.dtype == np.int16
    assert abs(pcm_out.size - 8000) <= 5

    spectrum = np.abs(np.fft.rfft(pcm_out.astype(np.float32)))
    freqs = np.fft.rfftfreq(pcm_out.size, d=1.0 / 16000.0)
    peak_freq = float(freqs[int(np.argmax(spectrum))])
    assert abs(peak_freq - 440.0) <= 4.0


def test_stateful_resampler_chunks_44100_to_16000() -> None:
    """Streaming AudioResampler processes sequential 44.1 kHz stereo chunks smoothly."""
    resampler = AudioResampler(in_rate=44100, out_rate=16000, in_channels=2)
    t = np.arange(44100, dtype=np.float32) / 44100.0
    mono = 0.4 * np.sin(2.0 * np.pi * 300.0 * t)
    interleaved = np.column_stack((mono, mono)).astype(np.float32)
    pcm_in = np.round(interleaved * 32767.0).astype(np.int16).ravel()

    chunks = np.array_split(pcm_in, 20)
    out_parts = [resampler.process_bytes(chunk.tobytes()) for chunk in chunks]
    out_parts.append(resampler.flush())
    total_out = np.concatenate(out_parts)

    assert abs(total_out.size - 16000) <= 40
    rms, peak = compute_rms_and_peak(total_out)
    assert 0.1 < rms < 0.5
    assert 0.2 < peak < 0.6


def test_downmix_to_mono_empty() -> None:
    """Empty inputs return empty arrays cleanly."""
    assert downmix_to_mono(np.empty(0, dtype=np.int16), channels=2).size == 0
    assert compute_rms_and_peak(np.empty(0, dtype=np.int16)) == (0.0, 0.0)


def test_ring_buffer_bounded_wraparound() -> None:
    """AudioRingBuffer caps capacity and returns the chronological tail on wraparound."""
    rb = AudioRingBuffer(capacity_samples=10)
    rb.append(np.arange(6, dtype=np.int16))
    rb.append(np.arange(6, 14, dtype=np.int16))

    assert len(rb) == 10
    assert np.array_equal(rb.read_last(10), np.arange(4, 14, dtype=np.int16))
    assert np.array_equal(rb.read_last(3), np.arange(11, 14, dtype=np.int16))

    rb.append(np.arange(100, 125, dtype=np.int16))
    assert len(rb) == 10
    assert np.array_equal(rb.read_last(10), np.arange(115, 125, dtype=np.int16))

    rb.clear()
    assert len(rb) == 0


def test_put_drop_oldest_never_blocks() -> None:
    """Overflowing a bounded queue drops oldest items and keeps newest."""
    q: queue.Queue[int] = queue.Queue(maxsize=2)
    logger = logging.getLogger("occi.test.queue")
    dropped = [put_drop_oldest(q, i, logger, "test_q") for i in range(5)]

    assert dropped == [False, False, True, True, True]
    assert [q.get_nowait(), q.get_nowait()] == [3, 4]


def test_echo_detector_triggers_and_clears() -> None:
    """Correlated speaker-to-mic energy triggers the headphone warning, then clears."""
    detector = EchoDetector(
        bin_seconds=0.1,
        window_bins=40,
        min_active_bins=15,
        sustain_seconds=2.5,
    )
    events: list[EchoWarningEvent] = []

    # Simulate 5 seconds of remote speaker talking and leaking into mic at 40% level.
    for step in range(50):
        t = step * 0.1
        loop_rms = 0.02 + 0.08 * (0.5 + 0.5 * np.sin(step * 0.45))
        mic_rms = 0.4 * float(loop_rms)
        ev1 = detector.update("other", t, float(loop_rms))
        ev2 = detector.update("you", t, float(mic_rms))
        for ev in (ev1, ev2):
            if ev is not None:
                events.append(ev)

    assert any(ev.active and ev.message == ECHO_WARNING_TEXT for ev in events)

    # Now stop loopback leakage (operator wears headphones): warning should clear.
    clear_events: list[EchoWarningEvent] = []
    for step in range(50, 95):
        t = step * 0.1
        loop_rms = 0.02 + 0.08 * (0.5 + 0.5 * np.sin(step * 0.45))
        mic_rms = 0.0005  # silent mic while listening through headphones
        for speaker, val in (("other", float(loop_rms)), ("you", mic_rms)):
            ev = detector.update(speaker, t, val)
            if ev is not None:
                clear_events.append(ev)

    assert any(not ev.active for ev in clear_events)


def test_echo_detector_ignores_independent_speech() -> None:
    """Uncorrelated mic and speaker speech does not trigger a false echo warning."""
    detector = EchoDetector(
        bin_seconds=0.1,
        window_bins=40,
        min_active_bins=15,
        sustain_seconds=2.0,
    )
    events: list[EchoWarningEvent] = []
    for step in range(60):
        t = step * 0.1
        loop_rms = 0.02 + 0.08 * (0.5 + 0.5 * np.sin(step * 0.4))
        mic_rms = 0.02 + 0.08 * (0.5 - 0.5 * np.sin(step * 0.4))
        for speaker, val in (("other", float(loop_rms)), ("you", float(mic_rms))):
            ev = detector.update(speaker, t, val)
            if ev is not None:
                events.append(ev)

    assert not any(ev.active for ev in events)


class _FakeStream:
    def __init__(self, fail_after_checks: int = 999) -> None:
        self._checks = 0
        self._fail_after = fail_after_checks
        self.closed = False

    def start_stream(self) -> None:
        return None

    def stop_stream(self) -> None:
        return None

    def close(self) -> None:
        self.closed = True

    def is_active(self) -> bool:
        self._checks += 1
        return self._checks <= self._fail_after


class _FakePyAudio:
    def __init__(self, has_mic: bool = False) -> None:
        self._has_mic = has_mic
        self.open_calls = 0

    def get_host_api_count(self) -> int:
        return 1

    def get_host_api_info_by_index(self, _idx: int) -> dict[str, Any]:
        return {"index": 0, "name": "Windows WASAPI"}

    def get_default_input_device_info(self) -> dict[str, Any]:
        if not self._has_mic:
            raise OSError("No default input device")
        return {
            "index": 0,
            "name": "USB Mic",
            "hostApi": 0,
            "maxInputChannels": 1,
            "maxOutputChannels": 0,
            "defaultSampleRate": 16000.0,
            "isLoopbackDevice": False,
        }

    def get_default_wasapi_loopback(self) -> dict[str, Any]:
        return {
            "index": 1,
            "name": "Speakers [Loopback]",
            "hostApi": 0,
            "maxInputChannels": 2,
            "maxOutputChannels": 0,
            "defaultSampleRate": 16000.0,
            "isLoopbackDevice": True,
        }

    def get_device_info_generator(self):
        if self._has_mic:
            yield self.get_default_input_device_info()
        yield self.get_default_wasapi_loopback()

    def get_loopback_device_info_generator(self):
        yield self.get_default_wasapi_loopback()

    def open(self, **_kwargs: Any) -> _FakeStream:
        self.open_calls += 1
        return _FakeStream()

    def terminate(self) -> None:
        return None


def test_device_listing_handles_missing_microphone() -> None:
    """Device discovery returns empty mic list cleanly when no mic is connected."""
    fake_pa = _FakePyAudio(has_mic=False)
    assert list_input_devices(pa=fake_pa) == []
    assert resolve_input_device(None, pa=fake_pa) is None
    loopbacks = list_loopback_devices(pa=fake_pa)
    assert len(loopbacks) == 1
    assert loopbacks[0].is_loopback is True
    assert loopbacks[0].is_default is True


def test_loopback_worker_handles_silence_and_disconnect_recovery(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Loopback emits aligned synthetic silence during gaps and recovers after stream drop."""
    instances: list[_FakePyAudio] = []

    def _make_pa() -> _FakePyAudio:
        pa = _FakePyAudio(has_mic=False)
        if len(instances) == 0:
            # First opened stream dies on first active check to verify reconnect.
            pa.open = lambda **_kw: _FakeStream(fail_after_checks=0)  # type: ignore[method-assign]
        instances.append(pa)
        return pa

    monkeypatch.setattr("occi.audio.capture.pyaudio.PyAudio", _make_pa)

    frame_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=64)
    health_events: list[StreamHealthEvent] = []
    worker = AudioStreamWorker(
        speaker="other",
        is_loopback=True,
        preferred_device=None,
        sample_rate=16000,
        chunk_samples=512,
        frame_queue=frame_q,
        on_health=health_events.append,
    )
    worker.start()
    try:
        deadline = time.monotonic() + 3.0
        while time.monotonic() < deadline and (
            len(instances) < 2 or frame_q.qsize() < 2
        ):
            time.sleep(0.05)
    finally:
        worker.stop()

    assert len(instances) >= 2
    assert any(ev.state == "reconnecting" for ev in health_events)
    assert any(ev.state == "connected" for ev in health_events)
    assert not frame_q.empty()
    frame = frame_q.get_nowait()
    assert frame.is_synthetic_silence is True
    assert frame.pcm16.size == 512
    assert frame.rms == 0.0


def test_dual_manager_and_audio_panel_offscreen(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """AudioMonitorPanel batches updates cleanly without crashing on start/stop."""
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from PySide6.QtWidgets import QApplication

    from occi.ui.audio_panel import AudioMonitorPanel, rms_to_meter_percent

    monkeypatch.setattr(
        "occi.ui.audio_panel.list_input_devices",
        lambda: [],
    )
    monkeypatch.setattr(
        "occi.ui.audio_panel.list_loopback_devices",
        lambda: [],
    )

    assert rms_to_meter_percent(0.0) == 0
    assert rms_to_meter_percent(1.0) == 100
    assert 0 < rms_to_meter_percent(0.05) < 100

    app = QApplication.instance() or QApplication([])
    panel = AudioMonitorPanel(listening_allowed=True)
    panel.handle_echo_event(EchoWarningEvent(active=True, message=ECHO_WARNING_TEXT))
    panel.handle_health_event(
        StreamHealthEvent(speaker="you", state="connected", message="Microphone: Test")
    )
    panel._flush_ui_updates()
    assert (
        panel._echo_banner.isVisibleTo(panel)
        or panel._echo_banner.text() == ECHO_WARNING_TEXT
    )
    assert panel._you_status_label.text() == "Microphone: Test"

    # Verify DualAudioCaptureManager constructs and stops cleanly even before start.
    mgr = DualAudioCaptureManager(AudioConfig())
    mgr.stop()
    panel.close()
    app.processEvents()


def test_list_input_devices_prefers_wasapi_default_over_mme() -> None:
    """WASAPI default input device is marked default and ranked ahead of MME aliases."""

    class _MixedHostPa:
        def get_host_api_count(self) -> int:
            return 2

        def get_host_api_info_by_index(self, idx: int) -> dict[str, Any]:
            return (
                {"index": 0, "name": "MME"}
                if idx == 0
                else {"index": 1, "name": "Windows WASAPI"}
            )

        def get_host_api_info_by_type(self, _api_type: int) -> dict[str, Any]:
            return {"index": 1, "name": "Windows WASAPI", "defaultInputDevice": 1}

        def get_default_input_device_info(self) -> dict[str, Any]:
            return {"index": 0, "name": "MME Mic", "hostApi": 0}

        def get_device_info_generator(self):
            yield {
                "index": 0,
                "name": "Microsoft Sound Mapper - Input",
                "hostApi": 0,
                "maxInputChannels": 2,
                "maxOutputChannels": 0,
                "defaultSampleRate": 44100.0,
                "isLoopbackDevice": False,
            }
            yield {
                "index": 1,
                "name": "Headset Microphone (USB)",
                "hostApi": 1,
                "maxInputChannels": 1,
                "maxOutputChannels": 0,
                "defaultSampleRate": 48000.0,
                "isLoopbackDevice": False,
            }

        def terminate(self) -> None:
            return None

    devs = list_input_devices(pa=_MixedHostPa())
    assert len(devs) == 2
    assert devs[0].host_api_name == "Windows WASAPI"
    assert devs[0].is_default is True
    assert devs[1].is_default is False


def test_hotplug_pyaudio_refresh_recovers_while_sibling_runs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When mic starts missing while loopback runs, _SHARED_PA refreshes and discovers it."""
    import occi.audio.capture as cap_mod

    fresh_shared = cap_mod._SharedPyAudio()
    monkeypatch.setattr(cap_mod, "_SHARED_PA", fresh_shared)

    created: list[_FakePyAudio] = []

    def _make_pa() -> _FakePyAudio:
        # First PyAudio snapshot has no mic; subsequent snapshots see the plugged mic.
        pa = _FakePyAudio(has_mic=len(created) >= 1)
        created.append(pa)
        return pa

    monkeypatch.setattr("occi.audio.capture.pyaudio.PyAudio", _make_pa)

    you_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=32)
    other_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=32)
    you_health: list[StreamHealthEvent] = []

    other_worker = AudioStreamWorker(
        speaker="other",
        is_loopback=True,
        preferred_device=None,
        frame_queue=other_q,
    )
    you_worker = AudioStreamWorker(
        speaker="you",
        is_loopback=False,
        preferred_device=None,
        frame_queue=you_q,
        on_health=you_health.append,
    )
    other_worker.start()
    you_worker.start()
    try:
        deadline = time.monotonic() + 5.0
        while time.monotonic() < deadline and not any(
            ev.state == "connected" for ev in you_health
        ):
            time.sleep(0.05)
    finally:
        you_worker.stop()
        other_worker.stop()

    assert len(created) >= 2
    assert any(ev.state == "connected" for ev in you_health)


def test_loopback_idle_does_not_zero_pad_under_200ms_jitter() -> None:
    """2.2: Late loopback callbacks (< 200 ms) keep pending samples intact without zero holes."""
    emitted: list[AudioFrame] = []
    worker = AudioStreamWorker(
        speaker="other",
        is_loopback=True,
        preferred_device=None,
        sample_rate=16000,
        chunk_samples=512,
        on_frame=emitted.append,
    )
    pending = np.full(200, 1500, dtype=np.int16)
    silence = np.zeros(512, dtype=np.int16)

    # At +100 ms (< 200 ms), pending is NOT padded/flushed into 512 zeros.
    rem1, _ = worker._handle_loopback_idle(
        now=10.10,
        last_audio_s=10.00,
        last_silence_emit_s=10.00,
        pending=pending,
        silence_chunk=silence,
        chunk_duration_s=0.032,
    )
    assert rem1.size == 200
    assert emitted == []

    # At +220 ms (>= 200 ms), genuine silence flushes pending cleanly, then emits silence.
    rem2, last_sil = worker._handle_loopback_idle(
        now=10.22,
        last_audio_s=10.00,
        last_silence_emit_s=10.00,
        pending=rem1,
        silence_chunk=silence,
        chunk_duration_s=0.032,
    )
    assert rem2.size == 0
    assert len(emitted) == 1
    assert np.all(emitted[0].pcm16[:200] == 1500)
    assert np.all(emitted[0].pcm16[200:] == 0)

    rem3, _ = worker._handle_loopback_idle(
        now=10.26,
        last_audio_s=10.00,
        last_silence_emit_s=last_sil,
        pending=rem2,
        silence_chunk=silence,
        chunk_duration_s=0.032,
    )
    assert rem3.size == 0
    assert len(emitted) == 2
    assert emitted[1].is_synthetic_silence is True
