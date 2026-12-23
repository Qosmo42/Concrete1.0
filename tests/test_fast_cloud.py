"""Focused offline integration tests for AudioFlow v0.5 Fast Cloud Transcription."""

from __future__ import annotations

import json
import threading
import time
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import soundfile as sf

from audioflow.cli import main as cli_main
from audioflow.cloud_transcription import (
    encode_audio_bytes_16k,
    encode_wav_bytes_16k,
    split_audio_for_cloud,
)
from audioflow.config import load_config
from audioflow.progressive import ProgressiveSessionWorker
from audioflow.providers import (
    ASRProviderMode,
    ASRProviderRouter,
    CloudNotAuthorizedError,
    FreeCloudBackend,
    FreeQuotaTracker,
    ParakeetLocalBackend,
    QuotaExhaustedError,
)
from audioflow.transcriber import OfflineTranscriber, TranscriptSegment
from audioflow.upstream_pipeline import UpstreamWhisperXSherpaBackend


def test_fast_cloud_fail_closed_and_explicit_local_fallback(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cfg = load_config()
    assert cfg.cloud_transcription.enabled is False
    assert cfg.cloud_transcription.organization_authorized is False
    assert cfg.cloud_transcription.allow_paid_fallback is False
    assert cfg.cloud_transcription.fallback_to_local is True

    # Fail closed when fallback_to_local=False without any network calls
    cfg.cloud_transcription.fallback_to_local = False
    cloud = FreeCloudBackend(
        cfg,
        groq_client_factory=lambda *a: (_ for _ in ()).throw(AssertionError("SDK must not run")),
        gemini_client_factory=lambda *a: (_ for _ in ()).throw(AssertionError("SDK must not run")),
    )
    router = ASRProviderRouter(cfg, cloud_backend=cloud)
    router.set_provider_mode(ASRProviderMode.FAST_CLOUD)
    with pytest.raises(CloudNotAuthorizedError):
        router.transcribe_array(np.full(16000, 0.1, dtype=np.float32), "ME")

    # Explicit fallback_to_local=True routes cleanly to local engine
    cfg.cloud_transcription.fallback_to_local = True
    fake_whisper = OfflineTranscriber(
        cfg,
        model_factory=lambda *a, **kw: SimpleNamespace(
            transcribe=lambda audio, **kw: (
                [SimpleNamespace(start=0.0, end=1.2, text="Local fallback segment")],
                SimpleNamespace(language="it", language_probability=0.98),
            )
        ),
    )
    parakeet_off = ParakeetLocalBackend(cfg, model_factory=None)
    monkeypatch.setattr(parakeet_off, "is_available", lambda: False)
    router2 = ASRProviderRouter(cfg, whisper_backend=fake_whisper, parakeet_backend=parakeet_off, cloud_backend=cloud)
    router2.set_provider_mode(ASRProviderMode.FAST_CLOUD)
    segs, info = router2.transcribe_array(np.full(16000, 0.1, dtype=np.float32), "ME")
    assert len(segs) == 1
    assert segs[0].text == "Local fallback segment"
    assert info["provider"] == "whisper_local"


def test_flac_compression_and_speech_aware_chunking() -> None:
    sr = 16000
    t = np.linspace(0, 90, sr * 90, endpoint=False, dtype=np.float32)
    # 90s synthetic voiced/silence waveform
    envelope = ((np.sin(2 * np.pi * 0.25 * t) > 0).astype(np.float32)) * 0.08
    audio = envelope * np.sin(2 * np.pi * 220.0 * t).astype(np.float32)

    flac_bytes, flac_name, flac_mime = encode_audio_bytes_16k(audio, fmt="flac")
    wav_bytes = encode_wav_bytes_16k(audio)
    assert flac_name == "audio.flac"
    assert flac_mime == "audio/flac"
    assert len(flac_bytes) < len(wav_bytes) * 0.55

    chunks = split_audio_for_cloud(
        audio,
        max_chunk_sec=35.0,
        overlap_sec=2.0,
        max_file_mb=24.0,
        encode_format="flac",
    )
    assert len(chunks) >= 3
    assert chunks[0][0] == 0.0
    assert chunks[-1][1] == pytest.approx(90.0, abs=0.1)
    for start_s, end_s, arr in chunks:
        assert end_s > start_s
        assert arr.size > 0
        assert (end_s - start_s) <= 35.5


def test_groq_sdk_whisper_v3_turbo_and_v3_adapters(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cfg = load_config()
    cfg.cloud_transcription.enabled = True
    cfg.cloud_transcription.organization_authorized = True
    cfg.cloud_transcription.provider = "groq_whisper_v3_turbo"
    cfg.transcription.normalize_low_volume = False
    monkeypatch.setenv("GROQ_API_KEY", "gsk_dummy_v05")

    seen_calls: list[dict[str, object]] = []

    class _FakeTranscriptions:
        def create(self, **kwargs: object) -> object:
            seen_calls.append(kwargs)
            model = str(kwargs["model"])
            if model == "whisper-large-v3-turbo":
                return SimpleNamespace(
                    language="it",
                    text="Buongiorno a tutti iniziamo.",
                    segments=[SimpleNamespace(start=0.1, end=1.8, text="Buongiorno a tutti iniziamo.")],
                    words=[
                        SimpleNamespace(word="Buongiorno", start=0.1, end=0.5),
                        SimpleNamespace(word="a", start=0.5, end=0.6),
                        SimpleNamespace(word="tutti", start=0.6, end=1.1),
                        SimpleNamespace(word="iniziamo.", start=1.2, end=1.8),
                    ],
                )
            return SimpleNamespace(
                language="it",
                text="Ottimo lavoro squadra.",
                segments=[SimpleNamespace(start=0.0, end=1.4, text="Ottimo lavoro squadra.")],
                words=[
                    SimpleNamespace(word="Ottimo", start=0.0, end=0.4),
                    SimpleNamespace(word="lavoro", start=0.4, end=0.9),
                    SimpleNamespace(word="squadra.", start=0.9, end=1.4),
                ],
            )

    fake_client = SimpleNamespace(audio=SimpleNamespace(transcriptions=_FakeTranscriptions()))
    tracker = FreeQuotaTracker(max_daily_audio_seconds=500, max_hourly_audio_seconds=500, max_requests_per_minute=10)
    cloud = FreeCloudBackend(cfg, quota_tracker=tracker, groq_client_factory=lambda _key: fake_client)

    audio = np.full(16000 * 2, 0.08, dtype=np.float32)
    segs1, info1, words1 = cloud.transcribe_array_with_words(audio, "ME", language="it")
    assert info1["cloud_model"] == "whisper-large-v3-turbo"
    assert info1["language"] == "it"
    assert len(words1) == 4
    assert segs1[0].text == "Buongiorno a tutti iniziamo."
    assert seen_calls[0]["file"][0] == "audio.flac"
    assert seen_calls[0]["timestamp_granularities"] == ["word", "segment"]

    cfg.cloud_transcription.provider = "groq_whisper_v3"
    segs2, info2, words2 = cloud.transcribe_array_with_words(audio, "ME", language="it")
    assert info2["cloud_model"] == "whisper-large-v3"
    assert len(words2) == 3
    assert segs2[0].text == "Ottimo lavoro squadra."

    # Verify HTTP 429 rate limit raises QuotaExhaustedError and router falls back locally
    class _RateLimitedError(RuntimeError):
        status_code = 429

    class _RateLimitedTranscriptions:
        def create(self, **kwargs: object) -> object:
            raise _RateLimitedError("429 Too Many Requests")

    cloud_429 = FreeCloudBackend(
        cfg,
        quota_tracker=FreeQuotaTracker(max_daily_audio_seconds=500, max_hourly_audio_seconds=500, max_requests_per_minute=10),
        groq_client_factory=lambda _key: SimpleNamespace(audio=SimpleNamespace(transcriptions=_RateLimitedTranscriptions())),
    )
    fake_whisper = OfflineTranscriber(
        cfg,
        model_factory=lambda *a, **kw: SimpleNamespace(
            transcribe=lambda a_in, **kw: (
                [SimpleNamespace(start=0.0, end=1.0, text="Fallback after 429")],
                SimpleNamespace(language="it", language_probability=0.95),
            )
        ),
    )
    parakeet_off = ParakeetLocalBackend(cfg, model_factory=None)
    monkeypatch.setattr(parakeet_off, "is_available", lambda: False)
    router = ASRProviderRouter(cfg, whisper_backend=fake_whisper, parakeet_backend=parakeet_off, cloud_backend=cloud_429)
    router.set_provider_mode(ASRProviderMode.FAST_CLOUD)
    fb_segs, fb_info = router.transcribe_array(audio, "ME", language="it")
    assert fb_info["provider"] == "whisper_local"
    assert fb_info["fallback_from"] == "fast_cloud"
    assert fb_segs[0].text == "Fallback after 429"


def test_gemini_transcribe_sdk_and_flash_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cfg = load_config()
    cfg.cloud_transcription.enabled = True
    cfg.cloud_transcription.organization_authorized = True
    cfg.cloud_transcription.provider = "gemini_transcribe"
    cfg.transcription.normalize_low_volume = False
    monkeypatch.setenv("GEMINI_API_KEY", "AIza_dummy_v05")

    deleted_files: list[str] = []

    class _FakeFiles:
        def upload(self, file: str, config: dict[str, str] | None = None) -> object:
            return SimpleNamespace(uri="https://files.example/123", mime_type="audio/flac", name="files/123")

        def delete(self, name: str) -> None:
            deleted_files.append(name)

    class _FakeInteractions:
        def create(self, **kwargs: object) -> object:
            assert kwargs["model"] == "gemini-transcribe-1"
            return SimpleNamespace(
                output_text="Ciao Marco benvenuto",
                steps=[
                    SimpleNamespace(
                        content=[
                            SimpleNamespace(
                                annotations=[
                                    SimpleNamespace(type="word_info", text="Ciao", start_offset="0.1s", end_offset="0.4s"),
                                    SimpleNamespace(type="word_info", text="Marco", start_offset="0.4s", end_offset="0.9s"),
                                    SimpleNamespace(type="word_info", text="benvenuto", start_offset="0.9s", end_offset="1.5s"),
                                ]
                            )
                        ]
                    )
                ],
            )

    fake_genai = SimpleNamespace(files=_FakeFiles(), interactions=_FakeInteractions(), models=SimpleNamespace())
    cloud = FreeCloudBackend(
        cfg,
        quota_tracker=FreeQuotaTracker(max_daily_audio_seconds=500, max_hourly_audio_seconds=500, max_requests_per_minute=10),
        gemini_client_factory=lambda _key: fake_genai,
    )
    audio = np.full(16000 * 2, 0.08, dtype=np.float32)
    segs, info, words = cloud.transcribe_array_with_words(audio, "ME", language="it")
    assert deleted_files == ["files/123"]
    assert info["cloud_model"] == "gemini-transcribe-1"
    assert len(words) == 3
    assert segs[0].text == "Ciao Marco benvenuto"

    # Verify fallback to gemini-2.5-flash when gemini-transcribe-1 returns 404
    class _NotFound404(RuntimeError):
        status_code = 404

    class _FallbackInteractions:
        def create(self, **kwargs: object) -> object:
            raise _NotFound404("404 model gemini-transcribe-1 not found")

    class _FakeModels:
        def generate_content(self, model: str, contents: object) -> object:
            assert model == "gemini-2.5-flash"
            return SimpleNamespace(text='[{"start": 0.1, "end": 1.6, "text": "Trascrizione fallback flash"}]')

    fake_genai_fb = SimpleNamespace(files=_FakeFiles(), interactions=_FallbackInteractions(), models=_FakeModels())
    cloud_fb = FreeCloudBackend(
        cfg,
        quota_tracker=FreeQuotaTracker(max_daily_audio_seconds=500, max_hourly_audio_seconds=500, max_requests_per_minute=10),
        gemini_client_factory=lambda _key: fake_genai_fb,
    )
    fb_segs, fb_info, _ = cloud_fb.transcribe_array_with_words(audio, "ME", language="it")
    assert fb_info["cloud_model"] == "gemini-2.5-flash"
    assert fb_info["gemini_fallback_from"] == "gemini-transcribe-1"
    assert fb_segs[0].text == "Trascrizione fallback flash"


def test_concurrent_cloud_asr_and_local_sherpa_diarization(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cfg = load_config()
    cfg.cloud_transcription.enabled = True
    cfg.cloud_transcription.organization_authorized = True
    cfg.cloud_transcription.provider = "groq_whisper_v3_turbo"
    cfg.transcription.diarization_enabled = True
    cfg.transcription.normalize_low_volume = False
    monkeypatch.setenv("GROQ_API_KEY", "gsk_dummy_concurrent")

    mic_wav = tmp_path / "mic.wav"
    sys_wav = tmp_path / "sys.wav"
    sf.write(str(mic_wav), np.full(16000 * 4, 0.08, dtype=np.float32), 16000, subtype="PCM_16")
    sf.write(str(sys_wav), np.full(16000 * 4, 0.07, dtype=np.float32), 16000, subtype="PCM_16")

    # Barrier proves Cloud ASR and Local Sherpa-ONNX Diarization execute concurrently on mic track
    barrier = threading.Barrier(2, timeout=3.0)
    barrier_passed = {"count": 0}
    lock = threading.Lock()

    class _FakeTranscriptions:
        def create(self, **kwargs: object) -> object:
            with lock:
                if barrier_passed["count"] == 0:
                    barrier_passed["count"] += 1
                    barrier.wait()
            return SimpleNamespace(
                language="it",
                text="Ciao come stai? Tutto bene grazie.",
                segments=[
                    SimpleNamespace(start=0.1, end=1.5, text="Ciao come stai?"),
                    SimpleNamespace(start=2.0, end=3.5, text="Tutto bene grazie."),
                ],
                words=[
                    SimpleNamespace(word="Ciao", start=0.1, end=0.5),
                    SimpleNamespace(word="come", start=0.5, end=0.9),
                    SimpleNamespace(word="stai?", start=0.9, end=1.5),
                    SimpleNamespace(word="Tutto", start=2.0, end=2.5),
                    SimpleNamespace(word="bene", start=2.5, end=3.0),
                    SimpleNamespace(word="grazie.", start=3.0, end=3.5),
                ],
            )

    def _fake_diarize(wav_path: Path, _cfg: object) -> tuple[list[dict[str, object]], float]:
        if wav_path == mic_wav:
            barrier.wait()
            return (
                [
                    {"start": 0.0, "end": 1.7, "speaker": "SPEAKER_00"},
                    {"start": 1.9, "end": 3.8, "speaker": "SPEAKER_01"},
                ],
                0.25,
            )
        return ([{"start": 0.0, "end": 3.8, "speaker": "SPEAKER_00"}], 0.2)

    cloud = FreeCloudBackend(
        cfg,
        quota_tracker=FreeQuotaTracker(max_daily_audio_seconds=500, max_hourly_audio_seconds=500, max_requests_per_minute=10),
        groq_client_factory=lambda _key: SimpleNamespace(audio=SimpleNamespace(transcriptions=_FakeTranscriptions())),
        diarization_fn=_fake_diarize,
    )
    router = ASRProviderRouter(cfg, cloud_backend=cloud)
    router.set_provider_mode(ASRProviderMode.FAST_CLOUD)

    out_dir = tmp_path / "out_session"
    res = router.transcribe_session(
        session_dir=out_dir,
        mic_wav=mic_wav,
        system_wav=sys_wav,
        metadata={"session_id": "concurrent_cloud", "duration_seconds": 4.0},
    )
    assert res.provider == "fast_cloud"
    assert res.is_cloud is True
    assert res.model_info["diarization_source"] == "sherpa_onnx_concurrent"
    labels = [s.source for s in res.segments]
    assert "ME / Speaker 1" in labels
    assert "ME / Speaker 2" in labels
    assert "SYSTEM / Speaker 1" in labels
    assert (out_dir / "transcript.txt").is_file()
    assert (out_dir / "transcript.json").is_file()


def test_progressive_fast_cloud_live_segments_and_finalize_diarization(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cfg = load_config()
    cfg.transcription.progressive_enabled = True
    cfg.transcription.vad_pre_gate = False
    cfg.transcription.normalize_low_volume = False
    cfg.cloud_transcription.enabled = True
    cfg.cloud_transcription.organization_authorized = True
    cfg.cloud_transcription.provider = "groq_whisper_v3_turbo"
    cfg.cloud_transcription.live_chunk_seconds = 5.0
    monkeypatch.setenv("GROQ_API_KEY", "gsk_dummy_prog")

    call_idx = 0

    class _FakeTranscriptions:
        def create(self, **kwargs: object) -> object:
            nonlocal call_idx
            call_idx += 1
            return SimpleNamespace(
                language="it",
                text=f"Frase dal vivo {call_idx}",
                segments=[SimpleNamespace(start=0.2, end=1.5, text=f"Frase dal vivo {call_idx}")],
                words=[],
            )

    cloud = FreeCloudBackend(
        cfg,
        quota_tracker=FreeQuotaTracker(max_daily_audio_seconds=500, max_hourly_audio_seconds=500, max_requests_per_minute=10),
        groq_client_factory=lambda _key: SimpleNamespace(audio=SimpleNamespace(transcriptions=_FakeTranscriptions())),
    )
    router = ASRProviderRouter(cfg, cloud_backend=cloud)
    router.set_provider_mode(ASRProviderMode.FAST_CLOUD)

    live_received: list[TranscriptSegment] = []
    worker = ProgressiveSessionWorker(
        cfg,
        router,
        on_live_segment=live_received.append,
        diarization_fn=lambda p, c: (
            [
                {"start": 0.0, "end": 5.0, "speaker": "SPEAKER_00"},
                {"start": 5.0, "end": 11.0, "speaker": "SPEAKER_01"},
            ],
            0.1,
        ),
    )

    sr = 16000
    full_audio = np.full(sr * 11, 0.06, dtype=np.float32)
    pcm = (full_audio * 32767.0).astype(np.int16).tobytes()
    for off in range(0, len(pcm), sr * 2):
        worker.feed_pcm("ME", pcm[off : off + sr * 2], sr)
        time.sleep(0.01)

    mic_wav = tmp_path / "microphone.wav"
    sys_wav = tmp_path / "system_audio.wav"
    sf.write(str(mic_wav), full_audio, sr, subtype="PCM_16")
    sf.write(str(sys_wav), np.zeros(sr * 11, dtype=np.float32), sr, subtype="PCM_16")

    res = worker.finalize(
        tmp_path,
        mic_wav,
        sys_wav,
        {"session_id": "prog_cloud", "duration_seconds": 11.0},
    )
    assert res.progressive is True
    assert res.is_cloud is True
    assert res.provider == "fast_cloud"
    assert len(live_received) >= 1
    assert res.model_info["diarization_source"] == "sherpa_onnx_finalize"
    assert res.model_info["first_segment_latency_seconds"] is not None
    assert any(s.source.startswith("ME / Speaker") for s in res.segments)


def test_quota_tracker_rpd_and_provider_status_reporting(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    tracker = FreeQuotaTracker(
        max_daily_audio_seconds=1000,
        max_hourly_audio_seconds=1000,
        max_requests_per_minute=10,
        max_requests_per_day=2,
        min_billed_seconds=10.0,
        state_path=tmp_path / "q.json",
    )
    tracker.check_and_consume(5.0)
    tracker.check_and_consume(5.0)
    with pytest.raises(QuotaExhaustedError):
        tracker.check_and_consume(5.0)
    summary = tracker.get_quota_summary()
    assert summary["requests_last_day"] == 2
    assert summary["max_requests_per_day"] == 2
    assert summary["exhausted"] is True

    cfg = load_config()
    cloud = FreeCloudBackend(cfg, quota_tracker=FreeQuotaTracker(max_requests_per_day=100))
    st_disabled = cloud.get_provider_status("groq_whisper_v3_turbo")
    assert st_disabled["ready"] is False
    assert "Disabled" in st_disabled["reason"]

    cfg.cloud_transcription.enabled = True
    st_org = cloud.get_provider_status("groq_whisper_v3_turbo")
    assert "Awaiting Org Auth" in st_org["reason"]

    cfg.cloud_transcription.organization_authorized = True
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    st_key = cloud.get_provider_status("groq_whisper_v3_turbo")
    assert "Missing GROQ_API_KEY" in st_key["reason"]

    monkeypatch.setenv("GROQ_API_KEY", "gsk_ready")
    st_ready = cloud.get_provider_status("groq_whisper_v3_turbo")
    assert st_ready["ready"] is True
    assert st_ready["reason"] == "Ready"


def test_cli_v05_check_and_transcribe_fast_cloud(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rc_check = cli_main(["--check"])
    out_check = capsys.readouterr().out
    payload = json.loads(out_check)
    assert payload["version"] == "0.5.0"
    assert "cloud_status" in payload
    assert payload["cloud_enabled"] is False
    assert rc_check in (0, 1)

    wav_path = tmp_path / "clip.wav"
    sf.write(str(wav_path), np.full(16000, 0.08, dtype=np.float32), 16000, subtype="PCM_16")
    out_dir = tmp_path / "cli_cloud_out"

    # With cloud disabled & fallback_to_local=True, --provider fast_cloud falls back cleanly offline
    cfg = load_config()
    fake_upstream = UpstreamWhisperXSherpaBackend(
        cfg,
        runner_fn=lambda cmd, env: Path(cmd[cmd.index("--out-json") + 1]).write_text(
            json.dumps(
                {
                    "language": "it",
                    "diarization": [{"start": 0.0, "end": 1.0, "speaker": "SPEAKER_00"}],
                    "segments": [{"start": 0.0, "end": 1.0, "speaker": "SPEAKER_00", "text": "CLI fallback"}],
                }
            ),
            encoding="utf-8",
        ),
    )
    monkeypatch.setattr("audioflow.providers.UpstreamWhisperXSherpaBackend", lambda c: fake_upstream)
    rc_tx = cli_main(
        [
            "--transcribe",
            str(wav_path),
            "--output-dir",
            str(out_dir),
            "--provider",
            "fast_cloud",
            "--cloud-provider",
            "groq_whisper_v3_turbo",
        ]
    )
    tx_out = json.loads(capsys.readouterr().out)
    assert rc_tx == 0
    assert tx_out["status"] == "OK"
    assert tx_out["is_cloud"] is False
    assert (out_dir / "transcript.txt").is_file()


def test_gui_v05_fast_cloud_controls(tmp_path: Path) -> None:
    from audioflow.devices import AudioDeviceInfo
    from audioflow.gui import AudioFlowApp
    from audioflow.session_manager import SessionManager

    class _NoopRecorder:
        is_recording = False

        def get_levels(self) -> tuple[float, float]:
            return (0.0, 0.0)

        def get_elapsed_seconds(self) -> float:
            return 0.0

        def start(self, session_dir: Path, **kwargs: object) -> tuple[AudioDeviceInfo, AudioDeviceInfo]:
            return (
                AudioDeviceInfo(0, "Mic", 1, 16000, False, True),
                AudioDeviceInfo(1, "Loop", 1, 16000, True, True),
            )

    cfg = load_config()
    cfg.storage_dir = str(tmp_path / "gui_v05")
    cfg.meeting_detection.enabled = False
    manager = SessionManager(cfg, recorder=_NoopRecorder())  # type: ignore[arg-type]

    app = AudioFlowApp(config=cfg, session_manager=manager, enable_tray=False)
    app.withdraw()
    try:
        engine_vals = list(app._engine_menu.cget("values"))
        assert "Fast Cloud Transcription" in engine_vals
        assert app._cloud_badge.cget("text") == "OFFLINE"

        app._on_cloud_provider_selected("Gemini Transcribe")
        assert cfg.cloud_transcription.provider == "gemini_transcribe"
        assert "Gemini Transcribe" in app._cloud_quota_label.cget("text")

        app._on_engine_selected("Fast Cloud Transcription")
        # Still OFFLINE because cloud is disabled & fallback_to_local=True
        assert app._cloud_badge.cget("text") == "OFFLINE"
        assert "Fallback: Local" in app._cloud_quota_label.cget("text")

        app._cloud_fallback_var.set(False)
        app._on_toggle_cloud_fallback()
        assert "Fallback: OFF (Fail-Closed)" in app._cloud_quota_label.cget("text")
    finally:
        app._on_close()
