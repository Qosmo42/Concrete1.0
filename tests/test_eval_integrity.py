"""Tests for P2.6 frozen held-out hashes, dev/held-out disjointness, and SNR noise mixing."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import numpy as np
import pytest

from tools.asr_eval import (
    ensure_scripts,
    mix_pcm16_with_noise_snr,
    verify_asr_heldout_lock,
)
from tools.asr_make_noisy import build_noisy_dataset
from tools.llm_check import verify_heldout_hashes

DEV_PATH = Path("tests/fixtures/eval_dev/dev_cases.json")
HELDOUT_DIR = Path("tests/fixtures/eval_heldout")
HELDOUT_PATH = HELDOUT_DIR / "heldout_cases.json"
ASR_EVAL_DIR = Path("data/asr_eval")


def test_heldout_hashes_verify_cleanly_and_detect_tampering(tmp_path: Path) -> None:
    """verify_heldout_hashes passes on frozen heldout dir and rejects modified/extra files."""
    verified = verify_heldout_hashes(HELDOUT_DIR)
    assert "heldout_cases.json" in verified

    copied_dir = tmp_path / "eval_heldout"
    shutil.copytree(HELDOUT_DIR, copied_dir)
    verify_heldout_hashes(copied_dir)

    # Extra unhashed file must fail loudly.
    (copied_dir / "extra.json").write_text("[]", encoding="utf-8")
    with pytest.raises(RuntimeError, match="mismatch"):
        verify_heldout_hashes(copied_dir)
    (copied_dir / "extra.json").unlink()

    # Tampered heldout file must fail loudly.
    target = copied_dir / "heldout_cases.json"
    target.write_text(target.read_text(encoding="utf-8") + " ", encoding="utf-8")
    with pytest.raises(RuntimeError, match="checksum mismatch"):
        verify_heldout_hashes(copied_dir)


def test_eval_dev_and_heldout_are_disjoint_with_20_plus_multiturn() -> None:
    """dev and heldout suites share zero IDs/prompts and together have >= 20 multi-turn cases."""
    dev_cases = json.loads(DEV_PATH.read_text(encoding="utf-8"))
    heldout_cases = json.loads(HELDOUT_PATH.read_text(encoding="utf-8"))

    dev_ids = {c["id"] for c in dev_cases}
    held_ids = {c["id"] for c in heldout_cases}
    assert dev_ids.isdisjoint(held_ids)

    multi_total = sum(1 for c in dev_cases + heldout_cases if len(c["turns"]) >= 3)
    assert multi_total >= 20

    noisy_dev = [c for c in dev_cases if c.get("category") == "noisy"]
    noisy_held = [c for c in heldout_cases if c.get("category") == "noisy"]
    assert len(noisy_dev) >= 8
    assert len(noisy_held) >= 8


def test_mix_pcm16_with_noise_snr_hits_target_db() -> None:
    """Noise mixer adds Gaussian noise matching 10 dB and 5 dB SNR accurately."""
    t = np.arange(16000, dtype=np.float64) / 16000.0
    clean = np.round(0.4 * 32767.0 * np.sin(2.0 * np.pi * 440.0 * t)).astype(np.int16)

    for target_snr in (10.0, 5.0):
        noisy = mix_pcm16_with_noise_snr(clean, snr_db=target_snr, seed=7)
        diff = noisy.astype(np.float64) - clean.astype(np.float64)
        sig_rms = float(np.sqrt(np.mean(clean.astype(np.float64) ** 2)))
        noise_rms = float(np.sqrt(np.mean(diff**2)))
        measured_snr = 20.0 * np.log10(sig_rms / noise_rms)
        assert abs(measured_snr - target_snr) < 0.5


def test_asr_heldout_lock_verifies_and_detects_tampering(tmp_path: Path) -> None:
    """data/asr_eval/heldout.lock passes cleanly and detects modified held-out text."""
    verified = verify_asr_heldout_lock(ASR_EVAL_DIR)
    assert "english/clip_08.txt" in verified
    assert "call_other/hinglish/clip_10.txt" in verified

    sandbox = tmp_path / "asr_eval"
    ensure_scripts(overwrite=True, eval_dir=sandbox)
    verify_asr_heldout_lock(sandbox)

    tamper = sandbox / "english" / "clip_09.txt"
    tamper.write_text(tamper.read_text(encoding="utf-8") + " extra\n", encoding="utf-8")
    with pytest.raises(RuntimeError, match="checksum mismatch"):
        verify_asr_heldout_lock(sandbox)


def test_asr_make_noisy_mixes_dev_only_at_20_10_5_db(tmp_path: Path) -> None:
    """tools/asr_make_noisy.py mixes dev clips 01..07 with recorded noise at 20/10/5 dB."""
    import wave

    eval_dir = tmp_path / "asr_eval"
    ensure_scripts(overwrite=True, eval_dir=eval_dir)

    t = np.arange(16000, dtype=np.float64) / 16000.0
    speech = np.round(0.4 * 32767.0 * np.sin(2.0 * np.pi * 300.0 * t)).astype(np.int16)
    noise = np.round(0.05 * 32767.0 * np.sin(2.0 * np.pi * 120.0 * t)).astype(np.int16)

    for cid in ("clip_01", "clip_08"):
        wav_path = eval_dir / "english" / f"{cid}.wav"
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(16000)
            wf.writeframes(speech.tobytes())

    noise_dir = eval_dir / "_noise"
    noise_dir.mkdir(parents=True, exist_ok=True)
    for nname in ("fan",):
        with wave.open(str(noise_dir / f"{nname}.wav"), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(16000)
            wf.writeframes(noise.tobytes())

    out = build_noisy_dataset(eval_dir=eval_dir, noise_dir=noise_dir)
    assert out["generated_count"] == 3  # clip_01 only (clip_08 is heldout -> skipped!)
    assert {c["snr_db"] for c in out["clips"]} == {20.0, 10.0, 5.0}
    assert all(c["split"] == "dev" for c in out["clips"])
    assert (eval_dir / "noisy" / "clip_01_fan_10db.wav").is_file()
    assert (eval_dir / "noisy" / "clip_01_fan_10db.txt").is_file()
    assert (eval_dir / "noisy" / "clip_01_fan_10db.json").is_file()
    assert not (eval_dir / "noisy" / "clip_08_fan_10db.wav").exists()
