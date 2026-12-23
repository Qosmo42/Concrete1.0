"""Tests for the adopted upstream whisperX + sherpa-onnx compatibility adapter and CLI/router wiring."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from audioflow.cli import main as cli_main
from audioflow.config import AppConfig, load_config
from audioflow.providers import ASRProviderMode, ASRProviderRouter
from audioflow.upstream_pipeline import UpstreamWhisperXSherpaBackend, format_speaker_label


def test_format_speaker_label_rules() -> None:
    spk_map: dict[str, int] = {}
    assert format_speaker_label("SPEAKER_00", "ME", spk_map, multi_speaker=False) == "ME"

    spk_map_multi: dict[str, int] = {}
    assert format_speaker_label("SPEAKER_01", "ME", spk_map_multi, multi_speaker=True) == "ME / Speaker 1"
    assert format_speaker_label("SPEAKER_00", "ME", spk_map_multi, multi_speaker=True) == "ME / Speaker 2"

    sys_map: dict[str, int] = {}
    assert format_speaker_label("SPEAKER_00", "SYSTEM AUDIO", sys_map, multi_speaker=False) == "SYSTEM / Speaker 1"
    assert format_speaker_label("SPEAKER_02", "SYSTEM AUDIO", sys_map, multi_speaker=True) == "SYSTEM / Speaker 2"

    file_map: dict[str, int] = {}
    assert format_speaker_label("SPEAKER_00", "AUDIO", file_map, multi_speaker=True) == "Speaker 1"


def test_upstream_backend_availability_and_router_fallback(tmp_path: Path) -> None:
    cfg = load_config()
    backend = UpstreamWhisperXSherpaBackend(cfg)
    if not backend.is_available():
        pytest.skip("Optional external whisperX/sherpa-onnx environments not installed")

    broken_cfg = AppConfig()
    broken_cfg.transcription.whisperx_python = str(tmp_path / "missing_python.exe")
    broken_backend = UpstreamWhisperXSherpaBackend(broken_cfg)
    assert broken_backend.is_available() is False

    router = ASRProviderRouter(broken_cfg, upstream_backend=broken_backend)
    router.set_provider_mode(ASRProviderMode.WHISPERX_SHERPA)
    eff_id, _, is_cloud = router.resolve_effective_backend()
    assert eff_id == "whisper_local"
    assert is_cloud is False


def test_upstream_skips_digital_silence_without_spawning(tmp_path: Path) -> None:
    silent_wav = tmp_path / "silence.wav"
    sf.write(str(silent_wav), np.zeros(16000, dtype=np.float32), 16000)

    called = False

    def _fail_runner(cmd: list[str], env: dict[str, str]) -> None:
        nonlocal called
        called = True
        raise AssertionError("Subprocess must not run on silent track")

    cfg = load_config()
    backend = UpstreamWhisperXSherpaBackend(cfg, runner_fn=_fail_runner)
    segs, info = backend.transcribe_track(silent_wav, "SYSTEM AUDIO")
    assert called is False
    assert segs == []
    assert info["skipped_silence"] is True


def test_upstream_session_and_cli_transcribe_with_mocked_runner(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    mic_wav = tmp_path / "mic.wav"
    sys_wav = tmp_path / "sys.wav"
    sf.write(str(mic_wav), np.full(16000 * 2, 0.05, dtype=np.float32), 16000)
    sf.write(str(sys_wav), np.full(16000 * 2, 0.04, dtype=np.float32), 16000)

    def _fake_runner(cmd: list[str], env: dict[str, str]) -> None:
        assert env.get("HF_HUB_OFFLINE") == "1"
        out_idx = cmd.index("--out-json") + 1
        out_path = Path(cmd[out_idx])
        audio_arg = Path(cmd[cmd.index("--audio") + 1])
        if audio_arg == mic_wav:
            payload = {
                "language": "it",
                "diarization": [
                    {"start": 0.1, "end": 0.9, "speaker": "SPEAKER_00"},
                    {"start": 1.0, "end": 1.8, "speaker": "SPEAKER_01"},
                ],
                "segments": [
                    {"start": 0.1, "end": 0.9, "speaker": "SPEAKER_00", "text": "Buongiorno a tutti."},
                    {"start": 1.0, "end": 1.8, "speaker": "SPEAKER_01", "text": "Ciao Marco."},
                ],
            }
        else:
            payload = {
                "language": "it",
                "diarization": [{"start": 0.5, "end": 1.5, "speaker": "SPEAKER_00"}],
                "segments": [{"start": 0.5, "end": 1.5, "speaker": "SPEAKER_00", "text": "Iniziamo pure."}],
            }
        out_path.write_text(json.dumps(payload), encoding="utf-8")

    cfg = load_config()
    out_dir = tmp_path / "session_out"
    backend = UpstreamWhisperXSherpaBackend(cfg, runner_fn=_fake_runner)
    if not backend.is_available():
        pytest.skip("Optional external whisperX/sherpa-onnx environments not installed")
    res = backend.transcribe_session(
        out_dir,
        mic_wav,
        sys_wav,
        {"session_id": "test_upstream", "duration_seconds": 2.0},
    )
    assert res.provider == "whisperx_sherpa"
    assert res.is_cloud is False
    assert len(res.segments) == 3
    labels = [s.source for s in res.segments]
    assert "ME / Speaker 1" in labels
    assert "ME / Speaker 2" in labels
    assert "SYSTEM / Speaker 1" in labels
    assert (out_dir / "transcript.txt").is_file()
    assert (out_dir / "transcript.json").is_file()

    # Verify CLI --transcribe calls transcribe_file cleanly
    cli_out = tmp_path / "cli_out"
    monkeypatch.setattr(
        "audioflow.cli.UpstreamWhisperXSherpaBackend",
        lambda c: UpstreamWhisperXSherpaBackend(c, runner_fn=_fake_runner),
    )
    rc = cli_main(["--transcribe", str(mic_wav), "--output-dir", str(cli_out), "--language", "it"])
    assert rc == 0
    assert (cli_out / "transcript.txt").is_file()
