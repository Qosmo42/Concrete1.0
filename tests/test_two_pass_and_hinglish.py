"""Tests for Phase 5.1/5.5/6.2/6.3: two-pass RAM ring buffer, Whisper guard, Hinglish hint, privacy, health dot."""

from __future__ import annotations

import os
import tempfile
import time
from pathlib import Path

import numpy as np
from PySide6.QtWidgets import QApplication

from occi.asr.engine import AsrResult, Hotword
from occi.asr.two_pass import (
    HinglishHintMonitor,
    SecondPassCoordinator,
    should_accept_whisper_pass2,
    text_changed_materially,
)
from occi.audio.ring_buffer import AudioRingBuffer
from occi.config import load_config
from occi.conversation.transcript import TranscriptManager
from occi.events import Utterance
from occi.system.cpu_budget import CpuBudgetScheduler
from occi.ui.audio_panel import AudioMonitorPanel

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")


def test_whisper_pass2_guards_reject_short_lowlogprob_highcomp_or_repeats() -> None:
    short_pcm = np.ones(1600, dtype=np.int16)  # 0.1 s < 0.5 s
    good_pcm = np.ones(16000, dtype=np.int16)
    ok_res = AsrResult(text="check annual fee waiver")

    assert should_accept_whisper_pass2(short_pcm, ok_res) is False
    assert should_accept_whisper_pass2(good_pcm, ok_res, avg_logprob=-1.5) is False
    assert should_accept_whisper_pass2(good_pcm, ok_res, compression_ratio=2.8) is False
    loop_res = AsrResult(text="thank you thank you thank you thank you")
    assert should_accept_whisper_pass2(good_pcm, loop_res) is False
    assert should_accept_whisper_pass2(good_pcm, ok_res, avg_logprob=-0.4) is True


def test_second_pass_coordinator_clears_turn_buffer_and_respects_cpu_budget() -> None:
    budget = CpuBudgetScheduler(second_pass_backlog_limit_s=1.0)
    calls: list[int] = []

    class _FakeOffline:
        def decode(
            self, pcm16: np.ndarray, hotwords: list[Hotword] | None = None
        ) -> AsrResult:
            calls.append(pcm16.size)
            return AsrResult(text="check your HDFC annual fee", avg_confidence=0.92)

    class _Norm:
        def normalize(self, text: str) -> str:
            return text

    coord = SecondPassCoordinator(
        _FakeOffline(),
        cpu_budget=budget,
        postprocessor=_Norm(),
    )
    ring = AudioRingBuffer(16000 * 2)
    ring.append(np.full(8000, 1234, dtype=np.int16))
    turn_pcm = ring.read_last(len(ring))
    ring.clear()
    assert len(ring) == 0

    pass1 = Utterance(
        id="u-p2",
        session_id="s1",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text="check your hd",
        normalized_text="check your hd",
        language="english",
        is_final=True,
    )
    emitted: list[Utterance] = []
    accepted = coord.submit_turn(pass1, turn_pcm, [], emitted.append)
    assert accepted is True
    coord.wait_idle(timeout_s=2.0)
    assert len(emitted) == 1
    assert emitted[0].id == "u-p2"
    assert emitted[0].asr_pass == 2
    assert emitted[0].normalized_text == "check your HDFC annual fee"
    # PCM array must be zeroed in RAM immediately after Pass 2 finishes!
    assert np.all(turn_pcm == 0)

    # Under >1s Pass-1 backlog, Pass-2 is skipped (not queued) and buffer wiped.
    budget.update_asr_backlog("other", queued_frames=40, chunk_duration_s=0.032)
    turn_pcm2 = np.full(4000, 999, dtype=np.int16)
    skipped = coord.submit_turn(pass1, turn_pcm2, [], emitted.append)
    assert skipped is False
    assert np.all(turn_pcm2 == 0)
    assert coord.stats()["pass2_skipped"] == 1


def test_transcript_manager_replaces_pass2_in_place_only_notifying_material_changes() -> (
    None
):
    triggered: list[Utterance] = []
    tm = TranscriptManager(on_final_utterance=triggered.append)
    p1 = Utterance(
        id="u1",
        session_id="s1",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text="annual fee",
        normalized_text="annual fee",
        language="english",
        is_final=True,
    )
    tm.add_utterance(p1)
    assert len(triggered) == 1

    # Minor punctuation edit should replace visually but NOT re-trigger suggestion.
    p2_minor = Utterance(
        id="u1",
        session_id="s1",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text="annual fee.",
        normalized_text="annual fee.",
        language="english",
        is_final=True,
        asr_pass=2,
    )
    tm.add_utterance(p2_minor)
    _, finals, _ = tm.snapshot()
    assert len(finals) == 1 and finals[0].asr_pass == 2
    assert len(triggered) == 1
    assert text_changed_materially("annual fee", "cancel my platinum credit card")

    # Material change re-triggers downstream handler.
    p2_mat = Utterance(
        id="u1",
        session_id="s1",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text="cancel my platinum card",
        normalized_text="cancel my platinum card",
        language="english",
        is_final=True,
        asr_pass=2,
    )
    tm.add_utterance(p2_mat)
    assert len(triggered) == 2


def test_hinglish_hint_monitor_triggers_on_over_30pct_low_conf_without_autoswitch() -> (
    None
):
    mon = HinglishHintMonitor(window_seconds=60.0)
    utt = Utterance(
        id="uh1",
        session_id="s1",
        speaker="other",
        start_time=0.0,
        end_time=2.0,
        text="[unk] [unk] [unk] [unk] fee card [unk] hai",
        normalized_text="[unk] [unk] [unk] [unk] fee card [unk] hai",
        language="english",
        is_final=True,
        words=[
            ("[unk]", 0.0, 0.2, 0.2),
            ("[unk]", 0.2, 0.4, 0.2),
            ("[unk]", 0.4, 0.6, 0.2),
            ("[unk]", 0.6, 0.8, 0.2),
            ("fee", 0.8, 1.0, 0.8),
            ("card", 1.0, 1.2, 0.8),
            ("[unk]", 1.2, 1.4, 0.2),
            ("hai", 1.4, 1.6, 0.8),
        ],
        avg_confidence=0.42,
    )
    assert mon.record_utterance(utt, session_language="english", now_s=100.0) is True
    # Config session language must remain untouched (no automatic switching).
    cfg = load_config()
    assert cfg.asr.session_language == "english"


def test_no_audio_files_leaked_into_temp_during_ring_buffer_and_pass2() -> None:
    tmp_root = Path(tempfile.gettempdir())
    before = {p.name for p in tmp_root.glob("occi*")}

    budget = CpuBudgetScheduler()

    class _NoopOff:
        def decode(
            self, _pcm16: np.ndarray, hotwords: list[Hotword] | None = None
        ) -> AsrResult:
            return AsrResult(text="hello")

    class _NoopNorm:
        def normalize(self, text: str) -> str:
            return text

    coord = SecondPassCoordinator(
        _NoopOff(), cpu_budget=budget, postprocessor=_NoopNorm()
    )
    utt = Utterance(
        id="u-priv",
        session_id="s-priv",
        speaker="other",
        start_time=0.0,
        end_time=1.0,
        text="hello",
        normalized_text="hello",
        language="english",
        is_final=True,
    )
    coord.submit_turn(utt, np.ones(8000, dtype=np.int16), [], lambda _u: None)
    coord.wait_idle(timeout_s=1.0)
    time.sleep(0.05)
    after = {p.name for p in tmp_root.glob("occi*")}
    new_audio = [n for n in (after - before) if n.endswith((".wav", ".pcm", ".raw"))]
    assert new_audio == []


def test_audio_panel_renders_asr_health_dot() -> None:
    app = QApplication.instance() or QApplication([])
    assert app is not None
    panel = AudioMonitorPanel()
    panel.set_asr_health_stats(
        {"pass2_skipped": 0, "pass2_hit_rate": 0.5, "hotword_count": 76}
    )
    panel._flush_ui_updates()
    assert "ASR OK" in panel._asr_health_dot.text()

    panel.set_dropped_audio_count(2)
    panel._flush_ui_updates()
    assert "ASR Lag" in panel._asr_health_dot.text()
    panel.close()
