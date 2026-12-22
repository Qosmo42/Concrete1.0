from __future__ import annotations

from fastapi.testclient import TestClient

from app.cleanup import CleanupResult, VocabularyData
from app.config import Settings
from app.engine import SegmentInfo, TranscriptionResult
from app.hardware import GpuInfo, HardwareSnapshot, RuntimeProfile
from app.main import create_app


class FakeWhisperEngine:
    def __init__(self) -> None:
        gpu = GpuInfo(
            index=0,
            name="NVIDIA GeForce RTX 4050 Laptop GPU",
            total_vram_mb=6144,
            free_vram_mb=5100,
            used_vram_mb=1044,
            compute_capability=(8, 9),
            driver_version="560.94",
        )
        self.hardware = HardwareSnapshot(
            cpu_cores=12,
            ct2_cuda_device_count=1,
            gpus=(gpu,),
            selected_gpu=gpu,
        )
        self.profile = RuntimeProfile(
            device="cuda",
            device_index=0,
            compute_type="int8_float16",
            model_id="deepdml/faster-whisper-large-v3-turbo-ct2",
            usable_vram_mb=4076,
            tier="gpu-mid-6gb",
            selection_reason="test fake",
            cpu_threads=8,
        )
        self.is_loaded = True
        self.load_error = None
        self.load_ms = 420
        self.last_call: dict = {}

    async def load(self) -> None:
        self.is_loaded = True

    async def transcribe_bytes(
        self,
        audio_bytes: bytes,
        filename: str = "audio.webm",
        language: str | None = None,
        initial_prompt: str | None = None,
    ) -> TranscriptionResult:
        self.last_call = {
            "size": len(audio_bytes),
            "filename": filename,
            "language": language,
            "initial_prompt": initial_prompt,
        }
        return TranscriptionResult(
            text="quels sont les taches en retard sur le chantie",
            language=language or "fr",
            language_probability=0.98,
            duration_seconds=3.2,
            inference_ms=215,
            segments=(SegmentInfo(id=0, start=0.0, end=3.2, text="quels sont les taches en retard sur le chantie"),),
            model_id=self.profile.model_id,
            device=self.profile.device,
            compute_type=self.profile.compute_type,
        )


class FakeCleaner:
    async def clean(
        self,
        raw_text: str,
        *,
        language: str | None = None,
        context_terms: list[str] | None = None,
        force_enable: bool | None = None,
    ) -> CleanupResult:
        _ = (language, context_terms)
        if force_enable is False:
            return CleanupResult(text=raw_text, applied=False, skipped_reason="disabled")
        return CleanupResult(
            text="Quelles sont les tâches en retard sur le chantier ?",
            applied=True,
            model="claude-haiku-4-5",
            latency_ms=180,
        )


def _make_client(max_audio_mb: int = 25) -> tuple[TestClient, FakeWhisperEngine]:
    settings = Settings(
        load_model_on_startup=False,
        cleanup_enabled=True,
        anthropic_api_key="sk-fake",
        max_audio_mb=max_audio_mb,
    )
    engine = FakeWhisperEngine()
    vocab = VocabularyData(whisper_prompt_hint="BuildWise, chantier", terms=("BuildWise", "chantier"))
    app = create_app(settings=settings, engine=engine, cleaner=FakeCleaner(), vocab=vocab)
    return TestClient(app), engine


def test_health_reports_hardware_and_profile():
    client, _ = _make_client()
    with client:
        resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ready"
    assert body["hardware"]["selected_gpu"]["name"] == "NVIDIA GeForce RTX 4050 Laptop GPU"
    assert body["hardware"]["selected_gpu"]["compute_capability"] == "8.9"
    assert body["profile"]["device"] == "cuda"
    assert body["profile"]["compute_type"] == "int8_float16"
    assert body["cleanup"]["ready"] is True


def test_transcribe_endpoint_runs_asr_and_cleanup():
    client, engine = _make_client()
    with client:
        resp = client.post(
            "/transcribe",
            files={"file": ("dictation.webm", b"fake-webm-bytes", "audio/webm")},
            data={"context_terms": '["Résidence Les Oliviers", "SOTACIB"]'},
        )
    assert resp.status_code == 200
    body = resp.json()
    assert body["raw_text"] == "quels sont les taches en retard sur le chantie"
    assert body["text"] == "Quelles sont les tâches en retard sur le chantier ?"
    assert body["cleanup_applied"] is True
    assert body["language"] == "fr"
    assert engine.last_call["language"] is None  # auto-detect by default
    assert "SOTACIB" in engine.last_call["initial_prompt"]


def test_openai_compatible_endpoint_formats():
    client, _ = _make_client()
    with client:
        r_json = client.post(
            "/v1/audio/transcriptions",
            files={"file": ("clip.wav", b"RIFF....", "audio/wav")},
            data={"response_format": "json"},
        )
        assert r_json.status_code == 200
        assert r_json.json() == {"text": "Quelles sont les tâches en retard sur le chantier ?"}

        r_text = client.post(
            "/v1/audio/transcriptions",
            files={"file": ("clip.wav", b"RIFF....", "audio/wav")},
            data={"response_format": "text", "cleanup": "false"},
        )
        assert r_text.status_code == 200
        assert r_text.text == "quels sont les taches en retard sur le chantie"


def test_empty_and_oversized_files_rejected():
    client, _ = _make_client(max_audio_mb=1)
    with client:
        r_empty = client.post(
            "/transcribe",
            files={"file": ("empty.webm", b"", "audio/webm")},
        )
        assert r_empty.status_code == 400

        r_big = client.post(
            "/transcribe",
            files={"file": ("huge.webm", b"x" * (1024 * 1024 + 1), "audio/webm")},
        )
        assert r_big.status_code == 413
