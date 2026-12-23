"""Unit tests for Phase 1.2 ASR evaluation metrics, bootstrap CIs, entities, and latency."""

from __future__ import annotations

import json
import wave
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from tools.asr_eval import ensure_scripts, evaluate_dataset
from tools.asr_metrics import (
    bootstrap_ratio_ci,
    compute_char_edits,
    compute_latency_summary,
    compute_word_edits,
    extract_entities,
    load_pack_entity_vocab,
    score_clip_entities,
    summarize_entity_metrics,
)
from tools.replay import run_replay


def test_bootstrap_ratio_ci_bounds_and_edge_cases() -> None:
    """bootstrap_ratio_ci returns ordered 95% CIs and handles empty or single-clip inputs."""
    ci = bootstrap_ratio_ci([1, 2, 1, 3, 2], [10, 10, 10, 10, 10], n_resamples=500)
    assert ci["point"] == pytest.approx(0.18, abs=1e-4)
    assert ci["ci95_low"] is not None and ci["ci95_high"] is not None
    assert ci["ci95_low"] <= ci["point"] <= ci["ci95_high"]

    assert bootstrap_ratio_ci([], []) == {
        "point": None,
        "ci95_low": None,
        "ci95_high": None,
    }
    single = bootstrap_ratio_ci([2], [10])
    assert single == {"point": 0.2, "ci95_low": 0.2, "ci95_high": 0.2}


def test_extract_entities_covers_six_categories_and_skips_saath_false_friend() -> None:
    """Entity extractor handles numbers, rupees, percents, durations, cards, and business terms."""
    products, biz = load_pack_entity_vocab(Path("packs"))
    text = (
        "Main aapke saath hoon on HDFC credit card with zero joining fee, "
        "five percent cashback, five hundred rupees fee, order seven four two nine, "
        "and three years validity on EMI and KYC."
    )
    ents = extract_entities(text, products, biz)

    assert "60" not in ents["numbers"]
    assert "0" in ents["numbers"]
    assert "5" in ents["numbers"]
    assert "500" in ents["numbers"]
    assert "7429" in ents["numbers"]
    assert "3" in ents["numbers"]
    assert any("rupees" in k for k in ents["rupee_amounts"])
    assert any("percent" in k for k in ents["percentages"])
    assert any("3 years" in k for k in ents["durations"])
    assert "hdfc" in ents["product_card_names"]
    assert "emi" in ents["business_terms"]
    assert "kyc" in ents["business_terms"]
    assert "cashback" in ents["business_terms"]

    # When 'saath' IS followed by a rupee currency word, it extracts 60 rupees cleanly.
    saath_rupee = extract_entities("fee saath rupees hai", products, biz)
    assert "60" in saath_rupee["numbers"]


def test_wer_cer_and_entity_f1_scoring() -> None:
    """Word edits, char edits, and entity precision/recall/F1 compute accurately."""
    w_edits, w_len = compute_word_edits("hdfc credit card fee", "hdfc debit card fee")
    assert w_edits == 1 and w_len == 4

    c_edits, c_len = compute_char_edits("मेरा कार्ड", "मेरा कार्ड")
    assert c_edits == 0 and c_len > 0

    products, biz = load_pack_entity_vocab(Path("packs"))
    s1 = score_clip_entities(
        "zero annual fee and three years",
        "zero annual fee and five years",
        products,
        biz,
    )
    agg = summarize_entity_metrics([s1], n_resamples=200)
    assert agg["precision"] is not None and agg["recall"] is not None
    assert agg["by_category"]["business_terms"]["tp"] >= 1


def test_compute_latency_summary() -> None:
    """compute_latency_summary handles empty and multi-point latency vectors."""
    assert compute_latency_summary([]) == {"count": 0, "p50_ms": None, "p95_ms": None}
    summary = compute_latency_summary([10.0, 20.0, 30.0, 40.0, 50.0])
    assert summary["count"] == 5
    assert summary["p50_ms"] == 30.0
    assert summary["p95_ms"] is not None and summary["p95_ms"] >= 45.0


def test_run_replay_records_asr_ttfp_and_eot_latency(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """run_replay tracks time_to_first_partial and eot_to_final latency on pass 1."""
    wav_other = tmp_path / "other.wav"
    samples = np.full(16000, 1200, dtype=np.int16)
    with wave.open(str(wav_other), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(samples.tobytes())

    from occi.events import Utterance

    class _FakeRec:
        def __init__(self, spk: Any, sid: str, lang: str, norm: Any) -> None:
            self.spk = spk
            self.sid = sid
            self.lang = lang
            self.count = 0

        def accept_pcm16(self, pcm16: Any, ts: float) -> list[Utterance]:
            self.count += 1
            if self.count == 2:
                return [
                    Utterance(
                        id="u1",
                        session_id=self.sid,
                        speaker=self.spk,
                        start_time=0.0,
                        end_time=ts,
                        text="hello",
                        normalized_text="hello",
                        language=self.lang,
                        is_final=False,
                    )
                ]
            return []

        def finalize(self, ts: float, eot_detected_s: float | None = None) -> Utterance:
            return Utterance(
                id="u1",
                session_id=self.sid,
                speaker=self.spk,
                start_time=0.0,
                end_time=ts,
                text="hello credit card",
                normalized_text="hello credit card",
                language=self.lang,
                is_final=True,
                eot_detected_s=eot_detected_s,
                asr_final_s=eot_detected_s,
            )

    class _NoLlm:
        is_loaded = False

        def count_tokens(self, text: str) -> int:
            return 2

    probs = [0.9] * 25 + [0.05] * 35

    def _vad_factory(_spk: Any) -> Any:
        idx = 0

        def _score(_pcm: Any) -> float:
            nonlocal idx
            val = probs[idx] if idx < len(probs) else 0.05
            idx += 1
            return val

        return _score

    report = run_replay(
        wav_you=None,
        wav_other=wav_other,
        pack_id="sales",
        language="english",
        vad_scorer_factory=_vad_factory,
        recognizer_factory=lambda spk, sid, lang, norm: _FakeRec(spk, sid, lang, norm),
        llm_backend=_NoLlm(),
    )
    p1 = report["asr_latency"]["pass_1"]
    assert len(p1["ttfp_audio_ms"]) >= 1
    assert len(p1["eot_to_final_ms"]) >= 1
    assert report["dropped_audio_count"] == 0


def test_evaluate_dataset_isolates_heldout_errors(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """evaluate_dataset computes dev top-30 errors only and hides heldout text/errors."""
    eval_dir = tmp_path / "asr_eval"
    ensure_scripts(overwrite=True, eval_dir=eval_dir)

    pcm = np.zeros(8000, dtype=np.int16)
    for cid in ("clip_01", "clip_08"):
        wav_path = eval_dir / "english" / f"{cid}.wav"
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(16000)
            wf.writeframes(pcm.tobytes())

    def _fake_replay(**kwargs: Any) -> dict[str, Any]:
        wav = Path(kwargs["wav_other"])
        if wav.stem == "clip_08":
            hyp = "SECRET HELDOUT MISRECOGNITION TOKEN"
        else:
            hyp = "dev mistake token"
        return {
            "asr_metrics": {
                "other": {"audio_seconds": 0.5, "processing_seconds": 0.05, "rtf": 0.1}
            },
            "asr_latency": {
                "pass_1": {
                    "ttfp_audio_ms": [120.0],
                    "ttfp_proc_ms": [4.0],
                    "eot_to_final_ms": [1.5],
                },
                "pass_2": {
                    "ttfp_audio_ms": [],
                    "ttfp_proc_ms": [],
                    "eot_to_final_ms": [],
                },
            },
            "dropped_audio_count": 0,
            "memory": {
                "peak_private_mb": 42.0,
                "peak_uss_mb": 20.0,
                "peak_rss_mb": 40.0,
            },
            "transcript": [{"raw_text": hyp, "text": hyp}],
        }

    monkeypatch.setattr("tools.asr_eval.run_replay", _fake_replay)
    out_json = tmp_path / "report.json"
    rc = evaluate_dataset(out_json, eval_dir=eval_dir, split="all")
    assert rc == 0

    data = json.loads(out_json.read_text(encoding="utf-8"))
    assert data["by_split"]["dev"]["clip_count"] == 1
    assert data["by_split"]["heldout"]["clip_count"] == 1
    err_strings = " ".join(e["error"] for e in data["top_30_errors_dev_only"])
    assert "SECRET HELDOUT MISRECOGNITION TOKEN" not in err_strings
    assert "heldout" not in err_strings
    held_clip = next(c for c in data["clips"] if c["split"] == "heldout")
    assert "raw_hypothesis" not in held_clip
    assert "reference" not in held_clip
