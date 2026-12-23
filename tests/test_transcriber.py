"""Tests for offline audio decoding, silence skipping, merging, and Whisper transcription."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest
import soundfile as sf

from audioflow.config import get_project_root, load_config, resolve_whisper_model_path
from audioflow.transcriber import OfflineTranscriber, load_audio_16k_mono


def test_load_audio_16k_mono_resamples_stereo_48k(tmp_path: Path) -> None:
    wav_path = tmp_path / "stereo_48k.wav"
    sr = 48000
    t = np.linspace(0, 1.0, sr, endpoint=False, dtype=np.float32)
    tone = 0.2 * np.sin(2 * np.pi * 440.0 * t)
    stereo = np.stack([tone, tone], axis=1)
    sf.write(str(wav_path), stereo, sr, subtype="PCM_16")

    audio_16k, duration = load_audio_16k_mono(wav_path)
    assert audio_16k.dtype == np.float32
    assert audio_16k.ndim == 1
    assert abs(duration - 1.0) < 0.01
    assert 15900 <= audio_16k.shape[0] <= 16100


def test_transcribe_session_chronological_merge_and_silence_skip(tmp_path: Path) -> None:
    cfg = load_config()
    cfg.transcription.keep_model_loaded = True

    mic_wav = tmp_path / "microphone.wav"
    sys_wav = tmp_path / "system_audio.wav"
    sr = 16000
    sf.write(str(mic_wav), np.full(sr * 2, 0.05, dtype=np.float32), sr)
    sf.write(str(sys_wav), np.zeros(sr * 2, dtype=np.float32), sr)

    class _FakeModel:
        def transcribe(self, audio: np.ndarray, **kwargs: object) -> tuple[list[Any], Any]:
            segs = [
                SimpleNamespace(start=0.5, end=1.8, text="Hello from microphone"),
            ]
            info = SimpleNamespace(language="en", language_probability=0.99)
            return (segs, info)

    transcriber = OfflineTranscriber(cfg, model_factory=lambda *a, **kw: _FakeModel())
    metadata = {
        "session_id": "test_session",
        "started_at": "2026-12-17T11:00:00+00:00",
        "ended_at": "2026-12-17T11:00:02+00:00",
        "duration_seconds": 2.0,
        "trigger_mode": "manual",
        "meeting_app": None,
        "mic_device_name": "Fake Mic",
        "loopback_device_name": "Fake Loopback",
    }

    result = transcriber.transcribe_session(tmp_path, mic_wav, sys_wav, metadata)
    assert len(result.segments) == 1
    assert result.segments[0].source == "ME"
    assert result.detected_languages["SYSTEM AUDIO"]["skipped_silence"] is True
    assert result.transcript_txt_path.is_file()
    assert result.transcript_json_path.is_file()

    txt_content = result.transcript_txt_path.read_text(encoding="utf-8")
    assert "[ME] Hello from microphone" in txt_content

    json_payload = json.loads(result.transcript_json_path.read_text(encoding="utf-8"))
    assert json_payload["processing_status"] == "completed"
    assert json_payload["segments"][0]["source"] == "ME"


def test_real_offline_whisper_small_preflight_wav(tmp_path: Path) -> None:
    preflight_wav = get_project_root() / "logs" / "preflight" / "synthetic_test.wav"
    if not preflight_wav.is_file():
        pytest.skip("Optional local preflight fixture not installed")

    silent_wav = tmp_path / "silent.wav"
    sf.write(str(silent_wav), np.zeros(16000, dtype=np.float32), 16000)

    cfg = load_config()
    try:
        resolve_whisper_model_path(cfg)
    except FileNotFoundError:
        pytest.skip("Optional local Whisper model not installed")
    transcriber = OfflineTranscriber(cfg)
    metadata = {
        "session_id": "preflight_real",
        "started_at": "2026-12-17T11:00:00+00:00",
        "ended_at": "2026-12-17T11:00:05+00:00",
        "duration_seconds": 5.304,
        "trigger_mode": "manual",
        "meeting_app": None,
        "mic_device_name": "Synthetic English",
        "loopback_device_name": "Silence",
    }

    result = transcriber.transcribe_session(tmp_path, preflight_wav, silent_wav, metadata)
    assert result.detected_languages["ME"]["language"] == "en"
    assert result.model_load_seconds >= 0.0
    assert result.inference_seconds > 0.0
    assert len(result.segments) >= 1
    joined = " ".join(s.text.lower() for s in result.segments)
    assert "transcription test" in joined or "audio flow" in joined


def test_silero_vad_pre_gate_skips_whisper_on_non_speech(tmp_path: Path) -> None:
    cfg = load_config()
    cfg.transcription.vad_pre_gate = True
    cfg.transcription.vad_filter = True

    noise_wav = tmp_path / "ambient_hum.wav"
    sr = 16000
    t = np.linspace(0, 1.5, int(sr * 1.5), endpoint=False, dtype=np.float32)
    # Above silence_peak_threshold (0.02 > 0.0005), but no speech
    sf.write(str(noise_wav), 0.02 * np.sin(2 * np.pi * 60.0 * t), sr)

    load_calls = 0

    def _fail_if_loaded(*args: object, **kwargs: object) -> object:
        nonlocal load_calls
        load_calls += 1
        raise AssertionError("WhisperModel should not be loaded when VAD pre-gate finds no speech")

    transcriber = OfflineTranscriber(
        cfg,
        model_factory=_fail_if_loaded,
        vad_pre_gate_fn=lambda _audio, _tcfg: (False, 0.0),
    )
    segs, info = transcriber.transcribe_track(noise_wav, "SYSTEM AUDIO")
    assert segs == []
    assert info["skipped_silence"] is True
    assert info["skipped_vad_no_speech"] is True
    assert load_calls == 0


def test_flac_decoding_matches_wav_transcription(tmp_path: Path) -> None:
    from audioflow.recorder import archive_track_to_flac

    preflight_wav = get_project_root() / "logs" / "preflight" / "synthetic_test.wav"
    if not preflight_wav.is_file():
        pytest.skip("Optional local preflight fixture not installed")
    wav_copy = tmp_path / "sample.wav"
    wav_copy.write_bytes(preflight_wav.read_bytes())
    flac_file = archive_track_to_flac(wav_copy, target_sample_rate=16000, remove_source=False)

    silent_wav = tmp_path / "silent.wav"
    sf.write(str(silent_wav), np.zeros(16000, dtype=np.float32), 16000)

    cfg = load_config()
    try:
        resolve_whisper_model_path(cfg)
    except FileNotFoundError:
        pytest.skip("Optional local Whisper model not installed")
    cfg.transcription.keep_model_loaded = True
    transcriber = OfflineTranscriber(cfg)
    meta = {
        "session_id": "flac_eq",
        "started_at": "2026-12-17T11:00:00+00:00",
        "ended_at": "2026-12-17T11:00:05+00:00",
        "duration_seconds": 5.304,
    }
    res_wav = transcriber.transcribe_session(tmp_path / "w", wav_copy, silent_wav, meta)
    res_flac = transcriber.transcribe_session(tmp_path / "f", flac_file, silent_wav, meta)
    transcriber.unload_model()

    txt_wav = " ".join(s.text.strip() for s in res_wav.segments)
    txt_flac = " ".join(s.text.strip() for s in res_flac.segments)
    assert txt_wav == txt_flac
    assert res_flac.model_load_seconds == 0.0  # warm cache reused!


def test_idle_unload_timer_releases_model() -> None:
    import time
    from types import SimpleNamespace

    cfg = load_config()
    cfg.transcription.keep_model_loaded = False
    cfg.transcription.model_idle_unload_sec = 0.15

    class _DummyModel:
        def transcribe(self, audio: np.ndarray, **kwargs: object) -> tuple[list[object], object]:
            return ([], SimpleNamespace(language="en", language_probability=1.0))

    transcriber = OfflineTranscriber(cfg, model_factory=lambda *a, **kw: _DummyModel())
    transcriber._ensure_model_loaded()
    assert transcriber._model is not None
    transcriber._schedule_idle_unload()
    deadline = time.monotonic() + 2.0
    while transcriber._model is not None and time.monotonic() < deadline:
        time.sleep(0.05)
    assert transcriber._model is None
