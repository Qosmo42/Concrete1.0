"""Tests for audio quality diagnostics, low-volume normalization, and interlocutor warnings."""

from __future__ import annotations

import numpy as np

from audioflow.audio_diagnostics import (
    analyze_audio_track,
    diagnose_session_interlocutors,
    normalize_low_volume_speech,
)
from audioflow.core_audio import AudioSessionInfo, CoreAudioSnapshot


def test_normalize_low_volume_speech_boosts_quiet_and_leaves_silence_alone() -> None:
    sr = 16000
    t = np.linspace(0, 2.0, sr * 2, endpoint=False, dtype=np.float32)
    quiet = 0.015 * np.sin(2 * np.pi * 220.0 * t)  # ~ -39.5 dBFS RMS
    boosted, gain_db = normalize_low_volume_speech(quiet, target_rms_dbfs=-20.0, max_gain_db=18.0)
    assert gain_db >= 15.0
    assert float(np.max(np.abs(boosted))) > float(np.max(np.abs(quiet))) * 5.0
    assert float(np.max(np.abs(boosted))) <= 0.92

    # Normal speech is left untouched
    normal = 0.25 * np.sin(2 * np.pi * 220.0 * t)
    unchanged, gain_norm = normalize_low_volume_speech(normal)
    assert gain_norm == 0.0
    assert np.allclose(unchanged, normal)

    # Digital silence is never amplified
    silence = np.full(sr, 1e-5, dtype=np.float32)
    still_silent, gain_sil = normalize_low_volume_speech(silence)
    assert gain_sil == 0.0
    assert np.allclose(still_silent, silence)


def test_diagnose_session_interlocutors_flags_silent_loopback_and_low_volume() -> None:
    sr = 16000
    t = np.linspace(0, 6.0, sr * 6, endpoint=False, dtype=np.float32)
    quiet_mic = 0.02 * np.sin(2 * np.pi * 200.0 * t)
    silent_sys = np.full(sr * 6, 1e-5, dtype=np.float32)

    mic_diag = analyze_audio_track(quiet_mic, track_label="ME")
    sys_diag = analyze_audio_track(silent_sys, track_label="SYSTEM AUDIO")
    assert mic_diag.is_low_volume is True
    assert sys_diag.is_silent is True

    snap = CoreAudioSnapshot(
        render_sessions=[AudioSessionInfo(pid=123, process_name="ms-teams.exe", flow="render", state=1, peak=0.4)],
        capture_sessions=[],
        available=True,
    )
    warnings = diagnose_session_interlocutors(
        mic_diag,
        sys_diag,
        core_audio_snapshot=snap,
        selected_loopback_name="Speakers (Realtek(R) Audio) [Loopback]",
    )
    joined = " ".join(warnings).lower()
    assert "low-volume" in joined
    assert "ms-teams.exe" in joined
    assert "loopback" in joined
