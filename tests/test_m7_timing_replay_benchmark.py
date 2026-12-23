"""Unit and integration tests for M7 timings, replay, benchmark, low-memory mode, soak, and offline guarantee."""

from __future__ import annotations

import json
import subprocess
import sys
import time
import wave
from pathlib import Path
from typing import Any

import numpy as np

from occi.audio.ring_buffer import AudioRingBuffer
from occi.config import load_config
from occi.conversation.context import ContextEngine
from occi.conversation.transcript import TranscriptManager
from occi.events import Utterance
from occi.system.timing import (
    TimingRecord,
    TimingRecorder,
    compute_percentile,
    summarize_stage_percentiles,
)
from tools.benchmark import compute_wer_report, run_benchmark
from tools.replay import run_replay


def _write_test_wav(
    path: Path, duration_s: float = 0.6, freq_hz: float = 440.0
) -> None:
    rate = 16000
    t = np.arange(int(rate * duration_s), dtype=np.float32) / rate
    samples = np.round(0.3 * np.sin(2.0 * np.pi * freq_hz * t) * 32767.0).astype(
        np.int16
    )
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(samples.tobytes())


def test_timing_recorder_csv_and_percentiles(tmp_path: Path) -> None:
    """TimingRecorder persists stage metrics to CSV and computes P50/P95 accurately."""
    csv_path = tmp_path / "logs" / "timings.csv"
    recorder = TimingRecorder(csv_path)

    for i in range(1, 21):
        base = float(i * 10)
        rec = TimingRecord.from_timestamps(
            utterance_id=f"u-{i}",
            eot_detected_s=base,
            asr_final_s=base + 0.010,
            retrieval_done_s=base + 0.025,
            llm_first_token_s=base + 0.075,
            llm_complete_s=base + 0.175,
            ui_shown_s=base + 0.185,
            used_cards_only=False,
            trigger_start_s=base + 0.010,
            card_shown_s=base + 0.030,
            llm_skipped=False,
            cache_hit=(i % 2 == 0),
        )
        recorder.record(rec)

    loaded = TimingRecorder.load_csv(csv_path)
    assert len(loaded) == 20
    assert abs(loaded[0].eot_to_asr_final_ms - 10.0) < 0.2
    assert abs(loaded[0].asr_to_retrieval_ms - 15.0) < 0.2
    assert abs(loaded[0].retrieval_to_first_token_ms - 50.0) < 0.2
    assert abs(loaded[0].first_token_to_complete_ms - 100.0) < 0.2
    assert abs(loaded[0].complete_to_ui_shown_ms - 10.0) < 0.2
    assert abs(loaded[0].card_shown_ms - 30.0) < 0.2
    assert abs(loaded[0].refined_shown_ms - 185.0) < 0.2
    assert loaded[0].llm_skipped is False
    assert loaded[0].cache_hit is False
    assert loaded[1].cache_hit is True

    summary = summarize_stage_percentiles(loaded)
    assert abs(summary["total_eot_to_ui_ms"]["p50_ms"] - 185.0) < 0.5
    assert abs(summary["total_eot_to_ui_ms"]["p95_ms"] - 185.0) < 0.5
    assert abs(summary["card_shown_ms"]["p50_ms"] - 30.0) < 0.5
    assert abs(summary["refined_shown_ms"]["p50_ms"] - 185.0) < 0.5
    assert compute_percentile([10.0, 20.0, 30.0, 40.0], 50.0) == 25.0


def test_replay_pipeline_produces_redacted_transcript_and_suggestions(
    tmp_path: Path,
) -> None:
    """tools/replay.py feeds WAV files through the full pipeline and outputs a JSON report."""
    you_wav = tmp_path / "you.wav"
    other_wav = tmp_path / "other.wav"
    _write_test_wav(you_wav, duration_s=0.4, freq_hz=300.0)
    _write_test_wav(other_wav, duration_s=0.4, freq_hz=500.0)

    def fake_vad(_speaker: str):
        state = {"count": 0}

        def _score(_pcm: np.ndarray) -> float:
            state["count"] += 1
            return 0.9 if state["count"] <= 6 else 0.1

        return _score

    class _FakeRec:
        def __init__(
            self, speaker: str, session_id: str, lang: str, _norm: Any
        ) -> None:
            self.speaker = speaker
            self.session_id = session_id
            self.lang = lang
            self.emitted = False

        def accept_pcm16(self, _pcm: np.ndarray, _ts: float) -> list[Utterance]:
            return []

        def finalize(
            self, ts: float, eot_detected_s: float | None = None
        ) -> Utterance | None:
            if self.emitted:
                return None
            self.emitted = True
            txt = (
                "Hello, sharing our rewards card details."
                if self.speaker == "you"
                else "Annual fee is too expensive and my OTP is 123456"
            )
            return Utterance(
                id=f"rep-{self.speaker}",
                session_id=self.session_id,
                speaker=self.speaker,  # type: ignore[arg-type]
                start_time=0.0,
                end_time=ts,
                text=txt,
                normalized_text=txt,
                language=self.lang,
                is_final=True,
                eot_detected_s=eot_detected_s or time.perf_counter(),
                asr_final_s=time.perf_counter(),
            )

    class _FakeLlm:
        is_loaded = True

        def count_tokens(self, text: str) -> int:
            return max(1, len(text.split()))

        def generate_json_stream(
            self,
            messages: list[dict[str, str]],
            json_schema: dict[str, Any],  # noqa: ARG002
            on_token: Any = None,  # noqa: ARG002
            on_first_token: Any = None,
            cancel_event: Any = None,  # noqa: ARG002
        ) -> str:
            # Verify OTP was redacted before reaching the LLM prompt.
            assert "123456" not in messages[1]["content"]
            if on_first_token is not None:
                on_first_token()
            return json.dumps(
                {
                    "should_suggest": True,
                    "intent": "pricing_concern",
                    "suggested_reply": "Let us check whether you qualify for the first-year waiver.",
                    "reason": "Addresses annual fee objection directly.",
                    "strategy": "handle_objection",
                    "confidence": "high",
                    "card_ids_used": ["sales-price-001"],
                    "needs_info": None,
                    "topic": "Annual fee concern",
                    "customer_need": "Lower annual fee",
                }
            )

        def generate_summary(self, *_args: Any, **_kwargs: Any) -> None:
            return None

    report = run_replay(
        wav_you=you_wav,
        wav_other=other_wav,
        pack_id="sales",
        language="english",
        vad_scorer_factory=fake_vad,
        recognizer_factory=_FakeRec,
        llm_backend=_FakeLlm(),
    )

    assert len(report["transcript"]) == 2
    other_lines = [u["text"] for u in report["transcript"] if u["speaker"] == "other"]
    assert other_lines == ["Annual fee is too expensive and my OTP is [REDACTED_OTP]"]
    assert len(report["suggestions"]) == 1
    assert report["suggestions"][0]["intent"] == "pricing_concern"
    assert "total_eot_to_ui_ms" in report["timing_summary"]


def test_benchmark_low_memory_and_wer_report(
    tmp_path: Path,
    monkeypatch: Any,
) -> None:
    """run_benchmark validates low_memory_mode config, P50/P95 stages, RAM, and jiwer WER."""
    monkeypatch.setattr("tools.benchmark.LocalLlmEngine.load", lambda _self: False)
    wer_res = compute_wer_report(
        [
            {
                "id": "w1",
                "reference": "annual fee is zero",
                "hypothesis": "annual fee is zero",
            },
            {"id": "w2", "reference": "hello world", "hypothesis": "hello word"},
        ]
    )
    assert wer_res["sample_count"] == 2
    assert wer_res["overall_wer"] is not None
    assert 0.0 < wer_res["overall_wer"] < 0.5

    wer_file = tmp_path / "wer.json"
    wer_file.write_text(
        json.dumps([{"id": "w1", "reference": "test call", "hypothesis": "test call"}]),
        encoding="utf-8",
    )

    report = run_benchmark(low_memory=True, wer_manifest=wer_file)
    assert report["low_memory_mode"] is True
    assert report["llm_profile"] == "low_memory"
    assert report["n_ctx"] <= 1536
    assert report["snippet_count"] == 30
    assert report["memory"]["peak_ram_mb"] > 0.0
    assert report["stage_timings_ms"]["total_eot_to_ui_ms"]["p50_ms"] >= 0.0
    assert report["wer"]["overall_wer"] == 0.0


def test_long_session_60_minutes_simulated_memory_is_bounded() -> None:
    """Simulating 60 minutes of audio chunks and turns keeps buffers strictly bounded."""
    # 60 minutes at 16 kHz / 512 samples = 112,500 chunks.
    ring = AudioRingBuffer(capacity_samples=16000 * 10)
    chunk = np.ones(512, dtype=np.int16)
    for _ in range(112_500):
        ring.append(chunk)
    assert len(ring) == 160_000

    # 1,200 alternating utterances (~1 every 3 seconds for 60 minutes).
    transcript = TranscriptManager(max_utterances=500)
    ctx = ContextEngine(
        competitors=["HDFC"], products=["Rewards Card"], low_memory_mode=True
    )
    for i in range(1200):
        utt = Utterance(
            id=f"soak-{i}",
            session_id="soak",
            speaker="other" if i % 2 == 0 else "you",
            start_time=float(i),
            end_time=float(i) + 1.0,
            text="The annual fee with HDFC seems expensive for our budget.",
            normalized_text="The annual fee with HDFC seems expensive for our budget.",
            language="english",
            is_final=True,
        )
        safe = transcript.add_utterance(utt)
        ctx.process_utterance(safe)

    _, finals, _ = transcript.snapshot()
    assert len(finals) == 500
    assert len(ctx.state.open_issues) == 1  # All pricing/budget turns stay linked!
    assert len(ctx._recent_turns) <= 12
    assert len(ctx.state.summary.split()) <= 120


def test_full_pipeline_runs_cleanly_under_strict_offline_guard(tmp_path: Path) -> None:
    """Full pipeline runs inside an isolated process with offline_guard blocking sockets."""
    root = Path(__file__).resolve().parent.parent
    cfg = load_config()
    assert cfg.low_memory_mode is False

    script = f"""
import time
from pathlib import Path
from occi.system.offline_guard import install_offline_guard
install_offline_guard(allow_loopback=False)

from occi.config import load_config, resolve_app_path
from occi.packs.loader import load_all_packs
from occi.intelligence.retrieval import KnowledgeRetriever
from occi.intelligence.llm_engine import LocalLlmEngine
from occi.intelligence.recommender import RecommenderService
from occi.conversation.context import ContextEngine
from occi.conversation.transcript import TranscriptManager
from occi.storage.db import OcciDatabase
from occi.storage.retention import purge_expired_sessions
from occi.system.timing import TimingRecord, TimingRecorder
from occi.events import Utterance

cfg = load_config()
cfg.llm.profiles["normal"].model_path = str(Path({str(tmp_path)!r}) / "missing.gguf")
app_dir = Path({str(root)!r})
tmp = Path({str(tmp_path)!r})
db = OcciDatabase(tmp / "offline_test.db")
db.create_session("off-1", time.time(), "sales", "english")

packs = load_all_packs(resolve_app_path(cfg.packs.directory, app_dir=app_dir)).packs
retriever = KnowledgeRetriever()
retriever.index_packs(packs)
ctx = ContextEngine()
tm = TranscriptManager(on_final_utterance=lambda u: (ctx.process_utterance(u), db.add_utterance(u)))
llm = LocalLlmEngine(cfg.llm, app_dir=app_dir)
llm.load()  # Enters cards-only mode cleanly when GGUF not present
svc = RecommenderService(cfg, app_dir / "prompts" / "copilot_system.txt", retriever, ctx, llm)

utt = Utterance(
    id="u1", session_id="off-1", speaker="other",
    start_time=0.0, end_time=1.0,
    text="I already have an HDFC card, why switch?",
    normalized_text="I already have an HDFC card, why switch?",
    language="english", is_final=True,
    eot_detected_s=time.perf_counter(), asr_final_s=time.perf_counter(),
)
safe = tm.add_utterance(utt)
sug, timings = svc.generate_suggestion_sync(packs["sales"], [safe], safe, force=True)
assert sug.should_suggest and sug.card_ids_used == ["sales-obj-001"]

rec = TimingRecord.from_timestamps(
    sug.utterance_id, timings.eot_detected_s, timings.asr_final_s,
    timings.retrieval_done_s, timings.llm_first_token_s,
    timings.llm_complete_s, time.perf_counter(), timings.used_cards_only,
    timings.trigger_start_s,
)
TimingRecorder(tmp / "timings.csv").record(rec)
assert len(db.load_session_utterances("off-1")) == 1
purge_expired_sessions(db, retention_days=7)
db.close()
retriever.close()
print("OFFLINE_FULL_PIPELINE_OK")
"""
    proc = subprocess.run(
        [sys.executable, "-c", script],
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert "OFFLINE_FULL_PIPELINE_OK" in proc.stdout


def test_timing_recorder_legacy_csv_migration(tmp_path: Path) -> None:
    """TimingRecorder backs up pre-P0 9-column CSVs before writing expanded schema."""
    csv_path = tmp_path / "timings.csv"
    legacy_header = (
        "recorded_at_utc,utterance_id,used_cards_only,eot_to_asr_final_ms,"
        "asr_to_retrieval_ms,retrieval_to_first_token_ms,first_token_to_complete_ms,"
        "complete_to_ui_shown_ms,total_eot_to_ui_ms\n"
    )
    legacy_row = (
        "2026-12-01T00:00:00+00:00,old-1,False,10.0,15.0,50.0,100.0,10.0,185.0\n"
    )
    csv_path.write_text(legacy_header + legacy_row, encoding="utf-8")

    # Existing legacy CSV should still load safely with sensible defaults.
    legacy_loaded = TimingRecorder.load_csv(csv_path)
    assert len(legacy_loaded) == 1
    assert legacy_loaded[0].card_shown_ms == 185.0
    assert legacy_loaded[0].refined_shown_ms == 185.0
    assert legacy_loaded[0].llm_skipped is False
    assert legacy_loaded[0].cache_hit is False

    recorder = TimingRecorder(csv_path)
    rec = TimingRecord.from_timestamps(
        utterance_id="new-1",
        eot_detected_s=1.0,
        asr_final_s=1.02,
        retrieval_done_s=1.03,
        llm_first_token_s=None,
        llm_complete_s=1.04,
        ui_shown_s=1.05,
        used_cards_only=False,
        card_shown_s=1.04,
        llm_skipped=True,
    )
    recorder.record(rec)

    archived = list(tmp_path.glob("timings_legacy_*.csv"))
    assert len(archived) == 1
    loaded = TimingRecorder.load_csv(csv_path)
    assert len(loaded) == 1
    assert loaded[0].utterance_id == "new-1"
    assert loaded[0].llm_skipped is True
    assert loaded[0].refined_shown_ms == 0.0


def test_eval_50_fixture_structure() -> None:
    """The P0 50-case evaluation fixture contains valid packs, intents, and 10+ multi-turn dialogues."""
    from occi.packs.loader import load_all_packs

    root = Path(__file__).resolve().parent.parent
    packs = load_all_packs(root / "packs").packs
    cases = json.loads(
        (root / "tests" / "fixtures" / "llm_snippets_50.json").read_text(
            encoding="utf-8"
        )
    )
    assert len(cases) >= 50
    ids = [c["id"] for c in cases]
    assert len(set(ids)) == len(cases)

    multi_turn = [c for c in cases if len(c["turns"]) > 1]
    assert len(multi_turn) >= 10
    for c in cases:
        assert c["pack"] in packs
        assert c["turns"][-1]["speaker"] == "other"
        for intent in c["expected_intents"]:
            assert intent in packs[c["pack"]].manifest.intents
    for c in multi_turn:
        assert 4 <= len(c["turns"]) <= 8
        assert len(c.get("context_must_reflect_any", [])) >= 1


def test_regression_gate_checks_and_table() -> None:
    """Regression gate catches threshold violations and prints comparison deltas cleanly."""
    from tools.regression_gate import evaluate_gate_checks, format_comparison_table

    baseline = {
        "pytest": {"passed": True, "summary": "77 passed"},
        "offline_scan": {"passed": True, "violations": 0},
        "profiles": {
            "normal": {
                "valid_when_llm_called_pct": 100.0,
                "fallback_count": 0,
                "llm_called_count": 50,
                "llm_skipped_count": 0,
                "cache_hit_count": 0,
                "intent_correct_pct": 94.0,
                "unflagged_invented_numbers_count": 0,
                "multi_turn_total_count": 10,
                "multi_turn_context_passed_count": 8,
                "multi_turn_context_pct": 80.0,
                "ttft_p50_ms": 4000.0,
                "gen_p50_ms": 15000.0,
                "gen_p95_ms": 20000.0,
                "card_shown_p50_ms": 15000.0,
                "refined_shown_p50_ms": 15000.0,
                "peak_private_mb_llm": 1950.0,
                "peak_private_mb_all": 2250.0,
                "peak_uss_mb_all": 1170.0,
            }
        },
    }
    improved = {
        "pytest": {"passed": True, "summary": "77 passed"},
        "offline_scan": {"passed": True, "violations": 0},
        "profiles": {
            "normal": {
                **baseline["profiles"]["normal"],
                "intent_correct_pct": 96.0,
                "multi_turn_context_passed_count": 9,
                "multi_turn_context_pct": 90.0,
                "gen_p50_ms": 6000.0,
                "gen_p95_ms": 8000.0,
                "card_shown_p50_ms": 120.0,
            }
        },
    }
    ok, _ = evaluate_gate_checks(improved, baseline_report=baseline)
    assert ok is True
    table = format_comparison_table(improved, baseline_report=baseline)
    assert "normal" in table and "-9000.0 ms" in table

    regressed = {
        **improved,
        "profiles": {
            "normal": {
                **improved["profiles"]["normal"],
                "gen_p50_ms": 19000.0,
            }
        },
    }
    ok_bad, checks_bad = evaluate_gate_checks(regressed, baseline_report=baseline)
    assert ok_bad is False
    assert any(
        not c["passed"] and "gen_p50_non_regression" in c["name"] for c in checks_bad
    )


def test_fix3_soak_writes_final_row_and_ended_reason_on_ctrl_c(
    tmp_path: Path,
    monkeypatch,
) -> None:
    """Fix 3: soak tool writes final row with fallback reason counts and ended_reason on Ctrl+C."""
    import csv
    import wave

    import tools.soak_60min as soak_mod

    def _fake_synth(_text: str, out_wav: Path) -> None:
        with wave.open(str(out_wav), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(16000)
            wf.writeframes(b"\x00\x00" * 512)

    class _FakeLlm:
        def __init__(self, *args, **kwargs) -> None:
            self.is_loaded = True

        def load(self) -> bool:
            return True

        def unload(self) -> None:
            pass

        def resolve_model_path(self) -> Path:
            return Path("fake.gguf")

    class _FakeAsr:
        def __init__(self, *args, **kwargs) -> None:
            pass

        def start(self, **kwargs) -> None:
            pass

        def stop(self) -> None:
            pass

        def unload_models(self) -> None:
            pass

    monkeypatch.setattr(soak_mod, "_synthesize_wav_via_sapi", _fake_synth)
    monkeypatch.setattr(soak_mod, "LocalLlmEngine", _FakeLlm)
    monkeypatch.setattr(soak_mod, "AsrPipelineManager", _FakeAsr)
    monkeypatch.setattr(soak_mod, "install_offline_guard", lambda **_kw: None)

    call_count = {"n": 0}

    def _abort_sleep(_s: float) -> None:
        call_count["n"] += 1
        if call_count["n"] >= 3:
            raise KeyboardInterrupt()

    monkeypatch.setattr(soak_mod.time, "sleep", _abort_sleep)

    csv_out = tmp_path / "soak_ctrlc.csv"
    rc = soak_mod.run_soak(
        minutes=5.0,
        low_memory=False,
        output_csv=csv_out,
        sample_interval_s=999.0,
        reset_on_loop=True,
    )
    assert rc == 130
    assert csv_out.is_file()
    with csv_out.open("r", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    assert len(rows) >= 2
    assert rows[-1]["ended_reason"] == "ctrl_c"
    for col in (
        "fallback_timeout",
        "fallback_invalid_json",
        "fallback_repetition",
        "fallback_banned_phrase",
        "fallback_unverified_number",
        "fallback_no_llm",
        "fallback_cancelled",
    ):
        assert col in rows[-1]

    dated = soak_mod.default_soak_output_path(60.0, app_dir=tmp_path)
    assert dated.parent == tmp_path / "reports"
    assert dated.name.startswith("soak_60min_")
    assert dated.suffix == ".csv"
