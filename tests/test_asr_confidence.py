"""Tests for Phase 5.2-5.3 confidence calibration, UI grey-out, trigger & entity safety."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import numpy as np
from PySide6.QtWidgets import QApplication

from occi.asr.confidence import (
    LOW_WORD_CONF_THRESHOLD,
    calibrate_confidence,
    calibrate_words,
    compute_calibration_curve,
    extract_low_confidence_numbers,
    reply_echoes_low_conf_number,
)
from occi.asr.normalizer import HinglishNormalizer
from occi.asr.vosk_engine import VoskStreamingEngine
from occi.config import load_config
from occi.conversation.context import ContextEngine
from occi.conversation.transcript import TranscriptManager
from occi.events import Utterance
from occi.intelligence.recommender import RecommenderService
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.intelligence.trigger import evaluate_trigger
from occi.packs.loader import load_all_packs
from occi.ui.transcript_panel import TranscriptPanel

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")


def test_vosk_enables_set_words_and_extracts_word_confidences(
    monkeypatch: Any,
    tmp_path: Path,
) -> None:
    norm_file = tmp_path / "n.json"
    norm_file.write_text("{}", encoding="utf-8")
    norm = HinglishNormalizer.from_json_file(norm_file)

    class _FakeKaldiWords:
        def __init__(self) -> None:
            self.set_words_arg: bool | None = None

        def SetWords(self, enabled: bool) -> None:
            self.set_words_arg = enabled

        def AcceptWaveform(self, _raw: bytes) -> bool:
            return True

        def Result(self) -> str:
            return json.dumps(
                {
                    "text": "annual fee five hundred",
                    "result": [
                        {"word": "annual", "start": 0.1, "end": 0.3, "conf": 0.92},
                        {"word": "fee", "start": 0.3, "end": 0.5, "conf": 0.31},
                        {"word": "five", "start": 0.5, "end": 0.7, "conf": 0.88},
                        {"word": "hundred", "start": 0.7, "end": 1.0, "conf": 0.95},
                    ],
                }
            )

        def PartialResult(self) -> str:
            return '{"partial": ""}'

        def FinalResult(self) -> str:
            return '{"text": ""}'

    fake = _FakeKaldiWords()
    monkeypatch.setattr("occi.asr.vosk_engine.vosk.KaldiRecognizer", lambda *_a: fake)
    rec = VoskStreamingEngine(
        model=object(),
        speaker="other",
        session_id="s-w",
        language="english",
        normalizer=norm,
    )
    assert fake.set_words_arg is True
    utts = rec.accept_pcm16(np.ones(512, dtype=np.int16), 1.0)
    assert len(utts) == 1
    assert len(utts[0].words) == 4
    assert utts[0].words[1][0] == "fee"
    assert utts[0].words[1][3] < LOW_WORD_CONF_THRESHOLD
    assert utts[0].avg_confidence is not None


def test_calibration_curve_and_transcript_panel_grey_out_and_pass2_tick() -> None:
    app = QApplication.instance() or QApplication([])
    assert app is not None

    assert calibrate_confidence(-1.0, "sherpa_zipformer") > 0.0
    words, avg = calibrate_words(
        [("cashback", 0.1, 0.4, 0.9), ("fee", 0.5, 0.7, 0.2)], "vosk"
    )
    assert len(words) == 2 and avg == 0.55

    curve = compute_calibration_curve([(0.9, True), (0.85, True), (0.2, False)], bins=5)
    assert curve["sample_count"] == 3
    assert curve["ece"] is not None

    tm = TranscriptManager()
    utt = Utterance(
        id="u1",
        session_id="s1",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text="annual fee",
        normalized_text="annual fee",
        language="english",
        is_final=True,
        words=[("annual", 0.0, 0.4, 0.90), ("fee", 0.4, 0.8, 0.20)],
        avg_confidence=0.55,
        asr_pass=2,
    )
    html_out = TranscriptPanel._format_utterance_html(utt, is_partial=False)
    assert "#888888" in html_out
    assert "&#10003;" in html_out
    tm.add_utterance(utt)


def test_low_avg_confidence_turn_does_not_trigger_on_its_own() -> None:
    utt = Utterance(
        id="u-low",
        session_id="s1",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text="what is your annual plan option?",
        normalized_text="what is your annual plan option?",
        language="english",
        is_final=True,
        avg_confidence=0.25,
    )
    dec = evaluate_trigger(utt, [], retrieval_score=0.0)
    assert dec.should_trigger is False
    assert dec.reason == "low_asr_confidence"


def test_recommender_rejects_ai_reply_echoing_low_confidence_asr_number() -> None:
    cfg = load_config()
    packs = load_all_packs(Path("packs").resolve()).packs
    pack = packs["sales"]
    retriever = KnowledgeRetriever()
    retriever.index_packs(packs)

    utt = Utterance(
        id="u-num",
        session_id="s-num",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text="why was I charged 7850 on my card?",
        normalized_text="why was I charged 7850 on my card?",
        language="english",
        is_final=True,
        words=[("7850", 0.4, 0.8, 0.30)],
        avg_confidence=0.65,
    )
    assert "7850" in extract_low_confidence_numbers(utt)

    retrieved = retriever.retrieve(pack=pack, recent_utterances=[utt], top_k=3)
    assert reply_echoes_low_conf_number(
        "I will verify the 7850 charge for you within 24 hours.",
        [utt],
        retrieved,
    ) == ["7850"]

    class _BadEchoLlm:
        is_loaded = True

        def count_tokens(self, text: str) -> int:
            return max(1, len(text) // 4)

        def generate_json_stream(self, **_kw: Any) -> str:
            return json.dumps(
                {
                    "should_suggest": True,
                    "reply": "I see the 7850 charge, let me check your account.",
                }
            )

    ctx = ContextEngine()
    rec = RecommenderService(
        config=cfg,
        system_prompt_path=Path("prompts/copilot_system.txt"),
        retriever=retriever,
        context_engine=ctx,
        llm_engine=_BadEchoLlm(),
    )
    sug, timings = rec.generate_suggestion_sync(
        pack=pack,
        recent_utterances=[utt],
        trigger_utterance=utt,
        force=True,
    )
    assert timings.used_cards_only is True
    assert "7850" not in sug.suggested_reply
    retriever.close()
