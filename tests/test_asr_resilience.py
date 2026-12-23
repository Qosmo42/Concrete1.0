"""Tests for D5 runtime manifest check, D6 ASR worker resilience, and D7 start/stop/switch lock."""

from __future__ import annotations

import hashlib
import json
import queue
import threading
import time
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from occi.asr.engine import Hotword
from occi.asr.worker import AsrPipelineManager, AsrStreamWorker
from occi.audio.vad import VadDecision
from occi.config import LlmConfig, LlmProfileConfig, load_config
from occi.events import AudioFrame, Utterance
from occi.intelligence.llm_engine import LocalLlmEngine
from occi.system.model_manifest import verify_model_path_against_manifest


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def test_d5_verify_model_path_blocks_tampered_and_untrusted_custom(
    tmp_path: Path,
) -> None:
    """D5: Every model load rejects altered manifest files and unlisted models unless trusted."""
    models_dir = tmp_path / "models" / "llm"
    models_dir.mkdir(parents=True)
    gguf = models_dir / "test.gguf"
    gguf.write_bytes(b"VALID-GGUF-BYTES")

    custom = tmp_path / "models" / "custom_unlisted.gguf"
    custom.write_bytes(b"CUSTOM-MODEL")

    manifest = tmp_path / "models" / "MANIFEST.json"
    manifest.write_text(
        json.dumps(
            {
                "files": [
                    {
                        "path": "models/llm/test.gguf",
                        "size": len(b"VALID-GGUF-BYTES"),
                        "sha256": _sha256_bytes(b"VALID-GGUF-BYTES"),
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    ok, _ = verify_model_path_against_manifest(tmp_path, gguf, trust_custom=False)
    assert ok is True

    # Tamper the file on disk -> rejected before load.
    gguf.write_bytes(b"TAMPER-CORRUPTED")
    ok_bad, msg_bad = verify_model_path_against_manifest(
        tmp_path, gguf, trust_custom=False
    )
    assert ok_bad is False
    assert "SHA-256 mismatch" in msg_bad

    # Refuses unlisted custom model via LocalLlmEngine when trust_custom_model=False.
    cfg = LlmConfig(
        active_profile="normal",
        custom_model_path=str(custom),
        trust_custom_model=False,
        profiles={"normal": LlmProfileConfig(model_path="models/llm/test.gguf")},
    )
    eng = LocalLlmEngine(cfg, app_dir=tmp_path)
    assert eng.load() is False
    assert eng.load_error and "trust_custom_model" in eng.load_error

    # Allows unlisted model cleanly when trust_custom_model=True (checked via manifest helper).
    ok_trusted, _ = verify_model_path_against_manifest(
        tmp_path, custom, trust_custom=True
    )
    assert ok_trusted is True


def test_d5_asr_manager_verifies_vad_and_vosk_before_load(tmp_path: Path) -> None:
    """D5: AsrPipelineManager checks models against MANIFEST.json before preload/switch."""
    models = tmp_path / "models"
    vosk_en = models / "vosk-model-small-en-in-0.4"
    vosk_en.mkdir(parents=True)
    vad = models / "silero_vad.onnx"
    vad.write_bytes(b"BAD-VAD")
    vosk_file = vosk_en / "am.mdl"
    vosk_file.write_bytes(b"VOSK-EN")
    (models / "MANIFEST.json").write_text(
        json.dumps(
            {
                "files": [
                    {
                        "path": "models/silero_vad.onnx",
                        "size": len(b"EXPECTED-VAD"),
                        "sha256": _sha256_bytes(b"EXPECTED-VAD"),
                    },
                    {
                        "path": "models/vosk-model-small-en-in-0.4/am.mdl",
                        "size": len(b"VOSK-EN"),
                        "sha256": _sha256_bytes(b"VOSK-EN"),
                    },
                ]
            }
        ),
        encoding="utf-8",
    )

    cfg = load_config()
    mgr = AsrPipelineManager(
        config=cfg,
        app_dir=tmp_path,
        you_frame_queue=queue.Queue(maxsize=8),
        other_frame_queue=queue.Queue(maxsize=8),
        on_utterance=lambda _u: None,
    )
    with pytest.raises(RuntimeError, match="manifest check failed"):
        mgr.preload_models("english")


def test_d6_asr_worker_survives_frame_errors_and_rebuilds_recognizer() -> None:
    """D6: Frame exceptions isolate per frame; after 3 consecutive errors recognizer rebuilds & continues."""

    class _PassThroughVad:
        def process_frame(self, frame: AudioFrame) -> VadDecision:
            return VadDecision(in_speech=True, emit_frames=[frame], end_of_turn=False)

    class _BrokenThenHealthyRec:
        def __init__(self, fail_times: int) -> None:
            self.fail_times = fail_times
            self.calls = 0

        def set_hotwords(self, hotwords: list[Hotword]) -> None:
            del hotwords

        def accept_pcm16(self, samples: Any, ts: float) -> list[Utterance]:
            self.calls += 1
            if self.calls <= self.fail_times:
                raise ValueError("transient recognizer glitch")
            return [
                Utterance(
                    id=f"u-{self.calls}",
                    session_id="s-d6",
                    speaker="other",
                    start_time=ts,
                    end_time=ts + 0.1,
                    text="recovered transcript",
                    normalized_text="recovered transcript",
                    language="english",
                    is_final=True,
                )
            ]

        def finalize(self, ts: float, **_kwargs: Any) -> Utterance | None:
            return None

        def reset(self) -> None:
            pass

    q: queue.Queue[AudioFrame] = queue.Queue(maxsize=16)
    emitted: list[Utterance] = []
    errors: list[str] = []
    rec_first = _BrokenThenHealthyRec(fail_times=10)
    rebuilt_calls = {"n": 0}

    def _factory() -> _BrokenThenHealthyRec:
        rebuilt_calls["n"] += 1
        return _BrokenThenHealthyRec(fail_times=0)

    worker = AsrStreamWorker(
        speaker="other",
        frame_queue=q,
        vad_segmenter=_PassThroughVad(),  # type: ignore[arg-type]
        recognizer=rec_first,
        on_utterance=emitted.append,
        on_error=errors.append,
        recognizer_factory=_factory,
        error_rebuild_threshold=3,
    )
    worker.start()
    try:
        pcm = np.zeros(512, dtype=np.int16)
        for idx in range(5):
            q.put(
                AudioFrame(
                    speaker="other",
                    pcm16=pcm,
                    sample_rate=16000,
                    timestamp_s=float(idx),
                )
            )
        deadline = time.monotonic() + 2.0
        while not emitted and time.monotonic() < deadline:
            time.sleep(0.02)
        assert worker.is_alive is True
        assert worker.rebuilds >= 1
        assert rebuilt_calls["n"] >= 1
        assert any(u.normalized_text == "recovered transcript" for u in emitted)
    finally:
        worker.stop()


def test_d7_rapid_start_stop_and_language_switch_race_free(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """D7: Concurrent start/stop/switch_language calls serialize cleanly with monotonic generations."""
    models = tmp_path / "models"
    (models / "vosk-model-small-en-in-0.4").mkdir(parents=True)
    (models / "vosk-model-small-hi-0.22").mkdir(parents=True)
    (models / "silero_vad.onnx").write_bytes(b"vad")

    cfg = load_config()
    mgr = AsrPipelineManager(
        config=cfg,
        app_dir=tmp_path,
        you_frame_queue=queue.Queue(maxsize=16),
        other_frame_queue=queue.Queue(maxsize=16),
        on_utterance=lambda _u: None,
    )

    class _FakeVadSession:
        def score_chunk(self, _pcm: Any) -> float:
            return 0.0

    class _FakeVadModel:
        def create_stream_session(self) -> _FakeVadSession:
            return _FakeVadSession()

    class _FakeStreamRec:
        def set_hotwords(self, hotwords: list[Hotword]) -> None:
            del hotwords

        def accept_pcm16(self, samples: Any, ts: float) -> list[Utterance]:
            del samples, ts
            return []

        def finalize(self, ts: float, **_kwargs: Any) -> Utterance | None:
            del ts
            return None

        def reset(self) -> None:
            pass

    mgr._vad_model = _FakeVadModel()  # type: ignore[assignment]
    monkeypatch.setattr(
        mgr._model_cache,
        "get_model",
        lambda lang, keep_only_active=True: f"fake-{lang}",
    )
    monkeypatch.setattr(
        mgr, "_build_stream_recognizer", lambda **_kwargs: _FakeStreamRec()
    )

    errors: list[Exception] = []

    def _racer(idx: int) -> None:
        try:
            for step in range(4):
                lang = "hindi_hinglish" if (step + idx) % 2 else "english"
                mgr.switch_language(f"s-{idx}", lang)
            mgr.stop()
        except Exception as exc:
            errors.append(exc)

    threads = [threading.Thread(target=_racer, args=(i,)) for i in range(3)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=5.0)
    mgr.stop()

    assert not errors
    assert mgr.is_running is False
    assert mgr.generation >= 12
