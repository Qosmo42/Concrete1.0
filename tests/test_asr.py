"""Unit tests for M2 Silero VAD segmentation, Vosk recognizer flow, Hinglish normalizer, and live transcript UI."""

from __future__ import annotations

import json
import os
import queue
import time
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from occi.asr.normalizer import HinglishNormalizer
from occi.asr.vosk_engine import VoskModelCache, VoskStreamRecognizer
from occi.asr.worker import AsrStreamWorker
from occi.audio.vad import SileroVadSession, VadSegmenter
from occi.config import AsrConfig, AsrModelsConfig
from occi.conversation.transcript import TranscriptManager
from occi.events import AudioFrame, Utterance


def _make_frame(
    speaker: str = "other",
    ts: float = 0.0,
    amp: int = 1000,
    is_synthetic_silence: bool = False,
) -> AudioFrame:
    pcm = (
        np.full(512, amp, dtype=np.int16)
        if not is_synthetic_silence
        else np.zeros(512, dtype=np.int16)
    )
    return AudioFrame(
        speaker=speaker,  # type: ignore[arg-type]
        pcm16=pcm,
        timestamp_s=ts,
        sample_rate=16000,
        is_synthetic_silence=is_synthetic_silence,
    )


def test_hinglish_normalizer_starter_dict_has_at_least_150_entries() -> None:
    """Starter dictionary meets the >= 150 entry requirement and normalizes accurately."""
    dict_path = Path("config/hinglish_normalizer.json").resolve()
    normalizer = HinglishNormalizer.from_json_file(dict_path)
    assert len(normalizer.entries) >= 150

    sample = "सर इस क्रेडिट कार्ड का प्राइस और एनुअल फीस क्या है और डिस्काउंट मिलेगा?"
    normalized = normalizer.normalize(sample)
    assert "credit card" in normalized
    assert "price" in normalized
    assert "annual fee" in normalized
    assert "discount" in normalized
    assert "सर" in normalized
    assert "मिलेगा?" in normalized


def test_hinglish_normalizer_custom_override_and_boundaries(tmp_path: Path) -> None:
    """Custom entries extend starter entries and respect word boundaries."""
    base_json = tmp_path / "base.json"
    custom_json = tmp_path / "custom.json"
    base_json.write_text(json.dumps({"प्राइस": "price"}), encoding="utf-8")
    custom_json.write_text(json.dumps({"वीआईपी": "VIP"}), encoding="utf-8")

    norm = HinglishNormalizer.from_json_file(base_json, custom_path=custom_json)
    assert norm.normalize("वीआईपी प्राइस बताइए") == "VIP price बताइए"


def test_silero_vad_session_v5_shapes_and_context_chaining() -> None:
    """SileroVadSession feeds (1, 576) audio + (2, 1, 128) state for v5 ONNX models."""
    recorded_inputs: list[dict[str, Any]] = []

    class _FakeMeta:
        def __init__(self, name: str, shape: list[int]) -> None:
            self.name = name
            self.shape = shape

    class _FakeOrtV5:
        def get_inputs(self) -> list[_FakeMeta]:
            return [
                _FakeMeta("input", [1, 576]),
                _FakeMeta("state", [2, 1, 128]),
                _FakeMeta("sr", []),
            ]

        def run(self, _out: Any, feed: dict[str, Any]) -> list[np.ndarray]:
            recorded_inputs.append(feed)
            next_state = np.ones((2, 1, 128), dtype=np.float32) * len(recorded_inputs)
            return [np.array([[0.82]], dtype=np.float32), next_state]

    session = SileroVadSession(_FakeOrtV5(), sample_rate=16000)  # type: ignore[arg-type]
    c1 = np.full(512, 1000, dtype=np.int16)
    c2 = np.full(512, 2000, dtype=np.int16)

    p1 = session.score_chunk(c1)
    p2 = session.score_chunk(c2)

    assert abs(p1 - 0.82) < 1e-5
    assert abs(p2 - 0.82) < 1e-5
    assert recorded_inputs[0]["input"].shape == (1, 576)
    assert recorded_inputs[0]["state"].shape == (2, 1, 128)
    assert int(recorded_inputs[0]["sr"]) == 16000
    # First 64 context samples in second call must equal tail of first chunk.
    assert np.allclose(
        recorded_inputs[1]["input"][0, :64], c1[-64:].astype(np.float32) / 32768.0
    )
    assert np.allclose(
        recorded_inputs[1]["state"], np.ones((2, 1, 128), dtype=np.float32)
    )


def test_silero_vad_session_v4_fallback_shapes() -> None:
    """SileroVadSession also supports legacy v4 (h, c) ONNX models."""

    class _FakeMeta:
        def __init__(self, name: str, shape: list[int]) -> None:
            self.name = name
            self.shape = shape

    class _FakeOrtV4:
        def get_inputs(self) -> list[_FakeMeta]:
            return [
                _FakeMeta("input", [1, 512]),
                _FakeMeta("h", [2, 1, 64]),
                _FakeMeta("c", [2, 1, 64]),
                _FakeMeta("sr", [1]),
            ]

        def run(self, _out: Any, feed: dict[str, Any]) -> list[np.ndarray]:
            assert feed["input"].shape == (1, 512)
            assert feed["sr"].shape == (1,)
            return [
                np.array([[0.35]], dtype=np.float32),
                np.zeros((2, 1, 64), dtype=np.float32),
                np.zeros((2, 1, 64), dtype=np.float32),
            ]

    session = SileroVadSession(_FakeOrtV4(), sample_rate=16000)  # type: ignore[arg-type]
    prob = session.score_chunk(np.zeros(512, dtype=np.int16))
    assert abs(prob - 0.35) < 1e-5


def test_vad_segmenter_preroll_brief_pause_and_end_of_turn() -> None:
    """VadSegmenter includes pre-roll padding, bridges short pauses, and ends after min_silence_ms."""
    # Sequence of synthetic probabilities:
    # 12 silence -> 3 speech -> 10 brief silence (320 ms < 700 ms) -> 2 speech -> 22 silence (704 ms >= 700 ms)
    probs = [0.1] * 12 + [0.9] * 3 + [0.1] * 10 + [0.9] * 2 + [0.1] * 22
    idx = 0

    def scorer(_pcm: np.ndarray) -> float:
        nonlocal idx
        val = probs[idx]
        idx += 1
        return val

    seg = VadSegmenter(
        scorer=scorer,
        threshold=0.5,
        min_silence_ms=700,
        speech_pad_ms=300,
        chunk_ms=32,
    )

    decisions = [
        seg.process_frame(_make_frame("other", ts=i * 0.032)) for i in range(len(probs))
    ]

    # Before speech starts (indices 0..11), nothing emitted.
    assert all(len(d.emit_frames) == 0 for d in decisions[:12])

    # Onset at index 12 emits 10 pre-roll frames (~320 ms) + onset frame = 11 frames.
    assert len(decisions[12].emit_frames) == 11
    assert decisions[12].in_speech is True

    # Brief 320 ms pause (indices 15..24) must NOT trigger end_of_turn.
    assert not any(d.end_of_turn for d in decisions[15:25])
    assert decisions[25].in_speech is True

    # Final 704 ms silence triggers exactly one end_of_turn at index 27 + 22 - 1 = 48.
    eot_indices = [i for i, d in enumerate(decisions) if d.end_of_turn]
    assert len(eot_indices) == 1
    assert eot_indices[0] == 48
    assert seg.in_speech is False


def test_vosk_recognizer_partial_final_and_normalization(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """VoskStreamRecognizer emits deduplicated partials and normalized finals."""

    class _FakeKaldiRecognizer:
        def __init__(self, _model: Any, _rate: float) -> None:
            self.calls = 0

        def AcceptWaveform(self, _raw: bytes) -> bool:  # noqa: N802
            self.calls += 1
            return self.calls == 3

        def PartialResult(self) -> str:  # noqa: N802
            return json.dumps({"partial": "क्रेडिट कार्ड"})

        def Result(self) -> str:  # noqa: N802
            return json.dumps({"text": "क्रेडिट कार्ड प्राइस"})

        def FinalResult(self) -> str:  # noqa: N802
            return json.dumps({"text": "डिस्काउंट"})

    monkeypatch.setattr(
        "occi.asr.vosk_engine.vosk.KaldiRecognizer", _FakeKaldiRecognizer
    )

    normalizer = HinglishNormalizer(
        {"क्रेडिट कार्ड": "credit card", "प्राइस": "price", "डिस्काउंट": "discount"}
    )
    rec = VoskStreamRecognizer(
        model=object(),
        speaker="other",
        session_id="sess-1",
        language="hindi_hinglish",
        normalizer=normalizer,
    )

    chunk = np.ones(512, dtype=np.int16)
    e1 = rec.accept_pcm16(chunk, 1.0)
    e2 = rec.accept_pcm16(chunk, 1.032)  # same partial -> deduplicated!
    e3 = rec.accept_pcm16(chunk, 1.064)  # final from AcceptWaveform

    assert (
        len(e1) == 1
        and e1[0].is_final is False
        and e1[0].normalized_text == "credit card"
    )
    assert e2 == []
    assert (
        len(e3) == 1
        and e3[0].is_final is True
        and e3[0].normalized_text == "credit card price"
    )

    # Simulate VAD end_of_turn finalize after another partial.
    rec._start_time = 2.0
    fin = rec.finalize(2.5)
    assert fin is not None
    assert fin.is_final is True
    assert fin.normalized_text == "discount"


def test_vosk_model_cache_loads_only_active_language(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Switching languages evicts the previous Vosk model to save RAM."""
    en_dir = tmp_path / "en"
    hi_dir = tmp_path / "hi"
    en_dir.mkdir()
    hi_dir.mkdir()

    loaded_paths: list[str] = []

    class _FakeModel:
        def __init__(self, path: str) -> None:
            loaded_paths.append(path)

    monkeypatch.setattr("occi.asr.vosk_engine.vosk.Model", _FakeModel)

    cfg = AsrConfig(
        session_language="english",
        models=AsrModelsConfig(english=str(en_dir), hindi_hinglish=str(hi_dir)),
    )
    cache = VoskModelCache(cfg, app_dir=tmp_path)

    m_en = cache.get_model("english", keep_only_active=True)
    assert cache.get_model("english", keep_only_active=True) is m_en
    assert len(loaded_paths) == 1

    cache.get_model("hindi_hinglish", keep_only_active=True)
    assert "english" not in cache._models
    assert "hindi_hinglish" in cache._models


def test_asr_worker_and_transcript_panel_offscreen(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """AsrStreamWorker emits partials/finals into TranscriptManager and TranscriptPanel renders them."""
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from PySide6.QtWidgets import QApplication

    from occi.ui.transcript_panel import TranscriptPanel

    class _FakeKaldi:
        def __init__(self, _m: Any, _r: float) -> None:
            self.n = 0

        def AcceptWaveform(self, _b: bytes) -> bool:  # noqa: N802
            self.n += 1
            return False

        def PartialResult(self) -> str:  # noqa: N802
            return json.dumps({"partial": "hello"})

        def FinalResult(self) -> str:  # noqa: N802
            return json.dumps({"text": "hello there"})

    monkeypatch.setattr("occi.asr.vosk_engine.vosk.KaldiRecognizer", _FakeKaldi)

    frame_q: queue.Queue[AudioFrame] = queue.Queue(maxsize=32)
    transcript = TranscriptManager()

    probs = [0.9, 0.9, 0.1, 0.1]
    idx = 0

    def scorer(_pcm: np.ndarray) -> float:
        nonlocal idx
        v = probs[min(idx, len(probs) - 1)]
        idx += 1
        return v

    seg = VadSegmenter(
        scorer=scorer, threshold=0.5, min_silence_ms=64, speech_pad_ms=32, chunk_ms=32
    )
    rec = VoskStreamRecognizer(
        model=object(),
        speaker="you",
        session_id="s1",
        language="english",
        normalizer=HinglishNormalizer(),
    )
    worker = AsrStreamWorker(
        speaker="you",
        frame_queue=frame_q,
        vad_segmenter=seg,
        recognizer=rec,
        on_utterance=transcript.add_utterance,
    )

    for i in range(4):
        frame_q.put(_make_frame("you", ts=i * 0.032))

    worker.start()
    try:
        deadline = time.monotonic() + 2.0
        while time.monotonic() < deadline:
            _, finals, _ = transcript.snapshot()
            if finals:
                break
            time.sleep(0.02)
    finally:
        worker.stop()

    _, finals, partials = transcript.snapshot()
    assert len(finals) == 1
    assert finals[0].normalized_text == "hello there"
    assert partials["you"] is None

    app = QApplication.instance() or QApplication([])
    panel = TranscriptPanel(transcript)
    # Add a synthetic active partial from 'other' as well.
    transcript.add_utterance(
        Utterance(
            id="p1",
            session_id="s1",
            speaker="other",
            start_time=1.0,
            end_time=1.2,
            text="kya price hai",
            normalized_text="kya price hai",
            language="hindi_hinglish",
            is_final=False,
        )
    )
    panel.refresh_if_changed()
    plain = panel.get_plain_text()
    assert "You: hello there" in plain
    assert "Other: kya price hai" in plain
    panel.close()
    app.processEvents()


def test_vad_segmenter_preserves_in_turn_pauses_between_pad_and_min_silence() -> None:
    """2.1: Frames during a 300-640 ms in-turn pause are forwarded until end-of-turn."""
    # 2 speech -> 16 silent (512 ms: > 300 ms speech_pad_ms, < 700 ms min_silence_ms) -> 2 speech -> 23 silent
    probs = [0.9] * 2 + [0.1] * 16 + [0.9] * 2 + [0.1] * 23
    idx = 0

    def scorer(_pcm: np.ndarray) -> float:
        nonlocal idx
        val = probs[idx]
        idx += 1
        return val

    seg = VadSegmenter(
        scorer=scorer,
        threshold=0.5,
        min_silence_ms=700,
        speech_pad_ms=300,
        chunk_ms=32,
    )
    decisions = [
        seg.process_frame(_make_frame("other", ts=i * 0.032)) for i in range(len(probs))
    ]

    # Every frame across the 512 ms pause (indices 2..17) must be forwarded cleanly.
    for i in range(2, 18):
        assert len(decisions[i].emit_frames) == 1, f"Dropped frame {i} inside open turn"
        assert decisions[i].end_of_turn is False

    # End of turn arrives at index 19 + 22 = 41; frames after EOT must NOT be emitted.
    eot_indices = [i for i, d in enumerate(decisions) if d.end_of_turn]
    assert eot_indices == [41]
    assert decisions[41].emit_frames == []
    assert decisions[42].emit_frames == []


def test_vosk_build_recognizer_never_calls_set_grammar(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """2.4: Vosk recognizer must never invoke SetGrammar() even when custom_vocab is passed."""
    grammar_calls: list[str] = []

    class _FakeKaldi:
        def __init__(self, _model: Any, _rate: float) -> None:
            return None

        def SetGrammar(self, grammar: str) -> None:  # noqa: N802
            grammar_calls.append(grammar)

    monkeypatch.setattr("occi.asr.vosk_engine.vosk.KaldiRecognizer", _FakeKaldi)
    VoskStreamRecognizer(
        model=object(),
        speaker="other",
        session_id="s-24",
        language="english",
        normalizer=HinglishNormalizer(),
        custom_vocab=["annual fee", "HDFC"],
    )
    assert grammar_calls == []
