"""Tests for pluggable ASR engine protocols, Vosk/Sherpa wrappers, and ASR settings."""

from __future__ import annotations

import os
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
from PySide6.QtWidgets import QApplication

from occi.asr.engine import AsrResult, Hotword, OfflineAsrEngine, StreamingAsrEngine
from occi.asr.normalizer import HinglishNormalizer
from occi.asr.sherpa_engine import (
    SherpaOfflineEngine,
    SherpaStreamingEngine,
    clean_decoded_text,
    group_tokens_to_words,
)
from occi.asr.vosk_engine import VoskStreamingEngine
from occi.config import load_config
from occi.ui.settings_dialog import SettingsDialog

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")


class _FakeKaldi:
    def __init__(self) -> None:
        self.reset_called = False

    def AcceptWaveform(self, _raw: bytes) -> bool:
        return True

    def Result(self) -> str:
        return '{"text": "annual fee too high"}'

    def PartialResult(self) -> str:
        return '{"partial": ""}'

    def FinalResult(self) -> str:
        return '{"text": ""}'

    def Reset(self) -> None:
        self.reset_called = True


def _make_normalizer(tmp_path: Path) -> HinglishNormalizer:
    norm_file = tmp_path / "norm.json"
    norm_file.write_text("{}", encoding="utf-8")
    return HinglishNormalizer.from_json_file(norm_file)


def test_vosk_streaming_engine_implements_protocol(
    monkeypatch: Any,
    tmp_path: Path,
) -> None:
    norm = _make_normalizer(tmp_path)
    fake_kaldi = _FakeKaldi()
    monkeypatch.setattr(
        VoskStreamingEngine,
        "_build_recognizer",
        staticmethod(lambda _m, _sr, _v: fake_kaldi),
    )
    engine = VoskStreamingEngine(
        model=object(),
        speaker="other",
        session_id="s-eng",
        language="english",
        normalizer=norm,
    )
    assert isinstance(engine, StreamingAsrEngine)
    engine.set_hotwords([Hotword(phrase="annual fee", boost=1.8)])
    utts = engine.accept_pcm16(np.ones(512, dtype=np.int16), 1.0)
    assert len(utts) == 1
    assert utts[0].text == "annual fee too high"
    assert utts[0].asr_pass == 1
    engine.reset()
    assert fake_kaldi.reset_called is True


def test_clean_decoded_text_and_word_grouping() -> None:
    cleaned, unk_cnt = clean_decoded_text("pay \u2047\u2047 five hundred")
    assert unk_cnt == 2
    assert cleaned == "pay five hundred"

    words, avg_conf = group_tokens_to_words(
        ["\u2581ann", "ual", "\u2581fee"],
        [0.10, 0.25, 0.50],
        [0.9, 0.8, 0.7],
        turn_start_s=2.0,
    )
    assert len(words) == 2
    assert words[0][0] == "annual"
    assert words[0][1] == 2.1
    assert words[0][2] == 2.25
    assert words[0][3] == 0.85
    assert words[1][0] == "fee"
    assert avg_conf == 0.775


def test_sherpa_streaming_engine_with_mocked_backend(
    monkeypatch: Any,
    tmp_path: Path,
) -> None:
    model_dir = tmp_path / "zipformer"
    model_dir.mkdir()
    for name in (
        "encoder.int8.onnx",
        "decoder.int8.onnx",
        "joiner.int8.onnx",
        "tokens.txt",
        "bpe.vocab",
    ):
        (model_dir / name).write_bytes(b"stub")

    captured_kwargs: list[dict[str, Any]] = []

    class _FakeStream:
        def __init__(self) -> None:
            self.finished = False

        def accept_waveform(self, _sr: int, _samples: list[float]) -> None:
            pass

        def input_finished(self) -> None:
            self.finished = True

    class _FakeOnlineRecognizer:
        def __init__(self, kwargs: dict[str, Any]) -> None:
            self.kwargs = kwargs
            self.endpoint = False

        @classmethod
        def from_transducer(cls, **kwargs: Any) -> _FakeOnlineRecognizer:
            captured_kwargs.append(kwargs)
            return cls(kwargs)

        def create_stream(self) -> _FakeStream:
            return _FakeStream()

        def is_ready(self, _s: _FakeStream) -> bool:
            return False

        def decode_stream(self, _s: _FakeStream) -> None:
            pass

        def is_endpoint(self, _s: _FakeStream) -> bool:
            return self.endpoint

        def reset(self, _s: _FakeStream) -> None:
            pass

        def get_result_all(self, _s: _FakeStream) -> Any:
            return SimpleNamespace(
                text="cash \u2047 back offer",
                tokens=["\u2581cash", "\u2581back", "\u2581offer"],
                timestamps=[0.1, 0.3, 0.5],
                ys_probs=[0.95, 0.85, 0.90],
            )

    fake_mod = SimpleNamespace(OnlineRecognizer=_FakeOnlineRecognizer)
    monkeypatch.setattr("occi.asr.sherpa_engine._import_sherpa", lambda: fake_mod)

    engine = SherpaStreamingEngine(
        model_dir=model_dir,
        speaker="other",
        session_id="s-sh",
        language="english",
        normalizer=_make_normalizer(tmp_path),
    )
    assert isinstance(engine, StreamingAsrEngine)
    assert captured_kwargs[0]["num_threads"] == 1
    assert captured_kwargs[0]["enable_endpoint_detection"] is True
    assert captured_kwargs[0]["rule1_min_trailing_silence"] == 2.4
    assert captured_kwargs[0]["rule2_min_trailing_silence"] == 0.8
    assert captured_kwargs[0]["rule3_min_utterance_length"] == 20.0
    assert captured_kwargs[0]["decoding_method"] == "greedy_search"

    utts = engine.accept_pcm16(np.full(512, 1000, dtype=np.int16), 1.0)
    assert len(utts) == 1
    assert utts[0].is_final is False
    assert utts[0].text == "cash back offer"
    assert utts[0].avg_confidence == 0.925
    assert engine.last_unk_char_count == 1

    fin = engine.finalize(2.0, eot_detected_s=10.0)
    assert fin is not None and fin.is_final is True

    engine.set_hotwords([Hotword(phrase="HDFC cashback", boost=1.8)])
    assert captured_kwargs[-1]["decoding_method"] == "modified_beam_search"
    assert captured_kwargs[-1]["max_active_paths"] == 4
    assert captured_kwargs[-1]["modeling_unit"] == "bpe"


def test_sherpa_offline_moonshine_engine_with_mock(
    monkeypatch: Any,
    tmp_path: Path,
) -> None:
    moon_dir = tmp_path / "moonshine"
    moon_dir.mkdir()
    for name in (
        "preprocess.onnx",
        "encode.int8.onnx",
        "uncached_decode.int8.onnx",
        "cached_decode.int8.onnx",
        "tokens.txt",
    ):
        (moon_dir / name).write_bytes(b"stub")

    class _FakeOffStream:
        def __init__(self) -> None:
            self.result = SimpleNamespace(
                text="check annual fee",
                tokens=["\u2581check", "\u2581annual", "\u2581fee"],
                timestamps=[0.1, 0.4, 0.7],
                ys_probs=[0.9, 0.9, 0.9],
            )

        def accept_waveform(self, _sr: int, _samples: list[float]) -> None:
            pass

    class _FakeOfflineRecognizer:
        @classmethod
        def from_moonshine(cls, **_kwargs: Any) -> _FakeOfflineRecognizer:
            return cls()

        def create_stream(self) -> _FakeOffStream:
            return _FakeOffStream()

        def decode_stream(self, _s: _FakeOffStream) -> None:
            pass

    fake_mod = SimpleNamespace(OfflineRecognizer=_FakeOfflineRecognizer)
    monkeypatch.setattr("occi.asr.sherpa_engine._import_sherpa", lambda: fake_mod)

    off = SherpaOfflineEngine(model_dir=moon_dir, engine_type="sherpa_moonshine")
    assert isinstance(off, OfflineAsrEngine)
    res = off.decode(np.ones(1600, dtype=np.int16))
    assert res.text == "check annual fee"
    assert res.avg_confidence == 0.9


def test_asr_result_defaults() -> None:
    res = AsrResult(text="hello cashback")
    assert res.text == "hello cashback"
    assert res.words == []
    assert res.avg_confidence is None


def test_settings_dialog_round_trips_advanced_asr_options() -> None:
    app = QApplication.instance() or QApplication([])
    assert app is not None
    cfg = load_config()
    dlg = SettingsDialog(cfg)
    dlg._asr_first_engine.setCurrentIndex(1)  # sherpa_zipformer
    dlg._asr_second_enabled.setChecked(True)
    dlg._asr_second_engine.setCurrentIndex(1)  # sherpa_moonshine
    dlg._asr_hotwords_chk.setChecked(True)
    dlg._asr_hpf_chk.setChecked(True)
    dlg._asr_agc_chk.setChecked(True)
    dlg._asr_denoise_chk.setChecked(True)

    updated = dlg.build_updated_config()
    assert updated.asr.first_pass.engine == "sherpa_zipformer"
    assert updated.asr.second_pass.enabled is True
    assert updated.asr.second_pass.engine == "sherpa_moonshine"
    assert updated.asr.hotwords.enabled is True
    assert updated.asr.frontend.highpass_enabled is True
    assert updated.asr.frontend.agc_enabled is True
    assert updated.asr.frontend.denoise is True
    dlg.close()
