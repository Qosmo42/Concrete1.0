"""Unit tests for Phase 2.5 audio front end (80 Hz HPF, mic slow AGC + limiter, optional RNNoise)."""

from __future__ import annotations

import math
import sys
import types

import numpy as np

from occi.audio.frontend import AudioFrontend, DcHighPassFilter, SlowAgcLimiter


def test_dc_highpass_attenuates_dc_and_low_rumble_while_passing_speech_band() -> None:
    """2.5: 80 Hz HPF strongly removes DC offset + 20 Hz hum while preserving 500 Hz."""
    hpf = DcHighPassFilter(sample_rate=16000, cutoff_hz=80.0)
    t = np.arange(8000, dtype=np.float64) / 16000.0
    dc_plus_hum = (5000.0 + 3000.0 * np.sin(2.0 * np.pi * 20.0 * t)).astype(np.int16)
    speech_500 = (4000.0 * np.sin(2.0 * np.pi * 500.0 * t)).astype(np.int16)

    out_hum = hpf.process(dc_plus_hum)
    # Ignore initial 50 ms transient; steady-state DC/20 Hz amplitude drops dramatically.
    assert abs(float(np.mean(out_hum[1600:]))) < 50.0
    assert float(np.sqrt(np.mean(out_hum[1600:].astype(np.float64) ** 2))) < 900.0

    hpf.reset()
    out_speech = hpf.process(speech_500)
    in_rms = float(np.sqrt(np.mean(speech_500[1600:].astype(np.float64) ** 2)))
    out_rms = float(np.sqrt(np.mean(out_speech[1600:].astype(np.float64) ** 2)))
    assert out_rms > in_rms * 0.85


def test_slow_agc_boosts_quiet_mic_caps_at_18db_and_limits_peaks() -> None:
    """2.5: Slow AGC raises quiet speech toward -20 dBFS, caps gain <= +18 dB, and prevents clipping."""
    agc = SlowAgcLimiter(sample_rate=16000, target_dbfs=-20.0, max_gain_db=18.0)
    t = np.arange(512, dtype=np.float64) / 16000.0
    # -42 dBFS sine (~0.008 peak) over ~2 seconds -> gain ramps cleanly up to +18 dB cap.
    quiet = np.round(0.008 * 32767.0 * np.sin(2.0 * math.pi * 400.0 * t)).astype(
        np.int16
    )
    for _ in range(70):
        out_quiet = agc.process(quiet)
    assert agc.current_gain <= (10.0 ** (18.0 / 20.0)) + 1e-3
    assert agc.current_gain > 5.0
    assert np.max(np.abs(out_quiet)) > np.max(np.abs(quiet)) * 4

    # Sudden loud burst (0.95 full scale) must be peak-limited <= 0.98.
    loud = np.full(512, int(0.95 * 32767), dtype=np.int16)
    out_loud = agc.process(loud)
    assert float(np.max(np.abs(out_loud))) / 32768.0 <= 0.981


def test_frontend_never_applies_agc_to_loopback_other_stream() -> None:
    """2.5: Loopback ('other') ignores agc_enabled=True while mic ('you') applies it."""
    t = np.arange(512, dtype=np.float64) / 16000.0
    quiet = np.round(0.01 * 32767.0 * np.sin(2.0 * math.pi * 440.0 * t)).astype(
        np.int16
    )
    mic_fe = AudioFrontend(speaker="you", agc_enabled=True)
    loop_fe = AudioFrontend(speaker="other", agc_enabled=True)
    assert loop_fe.agc_enabled is False
    assert mic_fe.agc_enabled is True

    for _ in range(40):
        mic_out = mic_fe.process_16k(quiet)
        loop_out = loop_fe.process_16k(quiet)
    assert np.array_equal(loop_out, quiet)
    assert np.max(np.abs(mic_out)) > np.max(np.abs(quiet)) * 2


def test_optional_rnnoise_fails_soft_and_processes_48k_when_present(
    monkeypatch,
) -> None:
    """2.5: Missing pyrnnoise degrades cleanly; mocked pyrnnoise runs on 48 kHz 480-sample frames."""
    fe_missing = AudioFrontend(speaker="other", denoise_enabled=True)
    fe_missing._rnnoise._unavailable = True
    raw48 = np.full(960, 1234, dtype=np.int16)
    assert np.array_equal(fe_missing.process_pre_resample(raw48, 48000), raw48)

    calls: list[int] = []

    class _FakeRNNoise:
        def __init__(self, sample_rate: int = 48000) -> None:
            assert sample_rate == 48000

        def denoise_chunk(self, arr, partial: bool = False):
            calls.append(int(arr.size))
            yield 0.9, (arr // 2).astype(np.int16)

    fake_mod = types.ModuleType("pyrnnoise")
    fake_mod.RNNoise = _FakeRNNoise  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "pyrnnoise", fake_mod)

    fe = AudioFrontend(speaker="other", denoise_enabled=True)
    out = fe.process_pre_resample(raw48, 48000)
    assert calls == [480, 480]
    assert np.all(out == 617)
