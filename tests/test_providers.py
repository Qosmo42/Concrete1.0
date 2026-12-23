"""Tests for zero-cost ASR provider router, Parakeet ONNX local, and fail-closed free cloud."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import soundfile as sf

from audioflow.config import get_project_root, load_config
from audioflow.providers import (
    ASRProviderMode,
    ASRProviderRouter,
    CloudNotAuthorizedError,
    FreeCloudBackend,
    FreeQuotaTracker,
    ParakeetLocalBackend,
    QuotaExhaustedError,
)
from audioflow.transcriber import OfflineTranscriber


def test_free_cloud_disabled_by_default_and_fails_closed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    cfg = load_config()
    assert cfg.cloud_transcription.enabled is False
    assert cfg.cloud_transcription.organization_authorized is False
    assert cfg.cloud_transcription.allow_paid_fallback is False

    # Even if forced to FREE_CLOUD with fallback_to_local=False, must fail closed without network calls
    cfg.cloud_transcription.fallback_to_local = False
    cloud = FreeCloudBackend(
        cfg,
        transport_fn=lambda *a: (_ for _ in ()).throw(AssertionError("Network must not be called")),
    )
    router = ASRProviderRouter(cfg, cloud_backend=cloud)
    router.set_provider_mode(ASRProviderMode.FREE_CLOUD)
    with pytest.raises(CloudNotAuthorizedError):
        router.transcribe_array(np.full(16000, 0.1, dtype=np.float32), "ME")

    # With fallback_to_local=True, falls back strictly to local engine (never paid cloud)
    cfg.cloud_transcription.fallback_to_local = True
    fake_whisper = OfflineTranscriber(
        cfg,
        model_factory=lambda *a, **kw: SimpleNamespace(
            transcribe=lambda audio, **kw: (
                [SimpleNamespace(start=0.0, end=1.0, text="Local fallback")],
                SimpleNamespace(language="en", language_probability=0.99),
            )
        ),
    )
    parakeet_off = ParakeetLocalBackend(cfg, model_factory=None)
    monkeypatch.setattr(parakeet_off, "is_available", lambda: False)
    router2 = ASRProviderRouter(cfg, whisper_backend=fake_whisper, parakeet_backend=parakeet_off, cloud_backend=cloud)
    router2.set_provider_mode(ASRProviderMode.FREE_CLOUD)
    segs, info = router2.transcribe_array(np.full(16000, 0.1, dtype=np.float32), "ME")
    assert len(segs) == 1
    assert segs[0].text == "Local fallback"
    assert info["provider"] == "whisper_local"


def test_quota_tracker_and_mocked_groq_free_cloud(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    now_t = 1000.0
    tracker = FreeQuotaTracker(
        max_daily_audio_seconds=30,
        max_hourly_audio_seconds=25,
        max_requests_per_minute=2,
        min_billed_seconds=10.0,
        state_path=tmp_path / "quota.json",
        clock_fn=lambda: now_t,
    )
    assert tracker.check_and_consume(4.0) == 10.0  # Groq minimum 10s rule
    assert tracker.check_and_consume(12.0) == 12.0
    with pytest.raises(QuotaExhaustedError):
        tracker.check_and_consume(5.0)  # RPM=2 reached

    now_t += 65.0
    with pytest.raises(QuotaExhaustedError):
        tracker.check_and_consume(5.0)  # Hourly 22 + 10 > 25 reached

    cfg = load_config()
    cfg.cloud_transcription.enabled = True
    cfg.cloud_transcription.organization_authorized = True
    cfg.cloud_transcription.provider = "groq_free"
    cfg.cloud_transcription.api_key_env_var = "TEST_GROQ_KEY"
    monkeypatch.setenv("TEST_GROQ_KEY", "gsk_test_dummy")

    calls: list[str] = []

    def _mock_transport(url: str, headers: dict[str, str], body: bytes, timeout: float) -> tuple[int, bytes]:
        calls.append(url)
        return (
            200,
            json.dumps(
                {"language": "it", "segments": [{"start": 0.1, "end": 1.2, "text": "Ciao mondo"}]}
            ).encode(),
        )

    fresh_tracker = FreeQuotaTracker(max_daily_audio_seconds=100, max_hourly_audio_seconds=100, max_requests_per_minute=5)
    cloud = FreeCloudBackend(cfg, quota_tracker=fresh_tracker, transport_fn=_mock_transport)
    segs, info = cloud.transcribe_array(np.full(16000, 0.1, dtype=np.float32), "ME")
    assert len(calls) == 1
    assert segs[0].text == "Ciao mondo"
    assert info["language"] == "it"


def test_real_offline_parakeet_u8u8_on_preflight_wav(tmp_path: Path) -> None:
    preflight_wav = get_project_root() / "logs" / "preflight" / "synthetic_test.wav"
    if not preflight_wav.is_file():
        pytest.skip("Optional local preflight fixture not installed")

    silent_wav = tmp_path / "silent.wav"
    sf.write(str(silent_wav), np.zeros(16000, dtype=np.float32), 16000)

    cfg = load_config()
    cfg.transcription.provider = "parakeet_local"
    router = ASRProviderRouter(cfg)
    if not router.parakeet_backend.is_available():
        pytest.skip("Optional Parakeet ONNX model not installed")

    result = router.transcribe_session(
        tmp_path,
        preflight_wav,
        silent_wav,
        {"session_id": "parakeet_real", "duration_seconds": 5.304},
    )
    router.unload_models()
    assert result.provider == "parakeet_local"
    assert result.is_cloud is False
    joined = " ".join(s.text.lower() for s in result.segments)
    assert "automatic transcription test" in joined
    assert "audio flow is working" in joined
