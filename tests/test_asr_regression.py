"""Tests for Phase 1.3 CI regression manifest, 16 kHz WAV fixtures, and regression runner."""

from __future__ import annotations

import json
import wave
from pathlib import Path
from typing import Any

import pytest

from tools.asr_eval import REGRESSION_DIR, run_regression


def test_regression_manifest_has_12_clips_and_valid_16khz_english_wavs() -> None:
    """tests/asr_regression/ defines 12 clips across 3 language groups x 2 conditions."""
    manifest_path = REGRESSION_DIR / "manifest.json"
    assert manifest_path.is_file()
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    clips = data["clips"]
    assert len(clips) == 12

    by_pair: dict[tuple[str, str], int] = {}
    for item in clips:
        key = (item["language_group"], item["condition"])
        by_pair[key] = by_pair.get(key, 0) + 1
        txt_path = REGRESSION_DIR / item["txt"]
        assert txt_path.is_file()
        assert txt_path.read_text(encoding="utf-8").strip() == item["text"]

        wav_path = REGRESSION_DIR / item["wav"]
        if item["language_group"] == "english":
            assert wav_path.is_file(), f"Missing generated English WAV: {wav_path}"
            with wave.open(str(wav_path), "rb") as wf:
                assert wf.getnchannels() == 1
                assert wf.getsampwidth() == 2
                assert wf.getframerate() == 16000
                assert wf.getnframes() >= 16000

    for lg in ("english", "hindi", "hinglish"):
        for cond in ("clean", "noisy"):
            assert by_pair[(lg, cond)] == 2


def test_run_regression_stubbed_outputs_structured_metrics(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """run_regression writes valid aggregate metrics cleanly even with a mocked runner."""

    def _fake_replay(**kwargs: Any) -> dict[str, Any]:
        return {
            "asr_metrics": {
                "other": {"audio_seconds": 2.0, "processing_seconds": 0.1, "rtf": 0.05}
            },
            "asr_latency": {
                "pass_1": {
                    "ttfp_audio_ms": [200.0],
                    "ttfp_proc_ms": [5.0],
                    "eot_to_final_ms": [2.0],
                },
                "pass_2": {
                    "ttfp_audio_ms": [],
                    "ttfp_proc_ms": [],
                    "eot_to_final_ms": [],
                },
            },
            "dropped_audio_count": 0,
            "memory": {
                "peak_private_mb": 50.0,
                "peak_uss_mb": 30.0,
                "peak_rss_mb": 48.0,
            },
            "transcript": [
                {
                    "raw_text": "hello i already have an hdfc credit card",
                    "text": "hello i already have an hdfc credit card",
                }
            ],
        }

    monkeypatch.setattr("tools.asr_eval.run_replay", _fake_replay)
    out_path = tmp_path / "asr_regression_latest.json"
    res = run_regression(output_path=out_path)
    assert out_path.is_file()
    assert res["total_defined_clips"] == 12
    assert res["evaluated_clips"] >= 4
    assert res["overall"]["wer_normalized_ci95"]["point"] is not None
    assert res["overall"]["entity_metrics"]["recall"] is not None


@pytest.mark.needs_model
def test_run_regression_real_vosk_smoke(tmp_path: Path) -> None:
    """Real Silero VAD + Vosk smoke test over committed regression WAVs."""
    model_dir = Path("models/vosk-model-small-en-in-0.4")
    if not model_dir.is_dir():
        pytest.skip("Vosk model not downloaded locally")

    out_path = tmp_path / "reg_real.json"
    res = run_regression(output_path=out_path)
    assert res["evaluated_clips"] >= 4
    assert res["overall"]["rtf"] is not None and res["overall"]["rtf"] < 0.5
    assert res["overall"]["dropped_audio_count"] == 0
