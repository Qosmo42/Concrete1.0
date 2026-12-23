"""Tests for first-run Voice Setup calibration and device ranking (asr-2.6)."""

from __future__ import annotations

import os

import numpy as np
import pytest
from PySide6.QtWidgets import QApplication

from occi.audio.devices import AudioDeviceInfo
from occi.audio.voice_setup import (
    analyze_voice_setup,
    pick_best_input_device,
    rank_input_devices,
)
from occi.config import AudioConfig
from occi.ui.voice_setup_dialog import VoiceSetupDialog

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")


def _make_tone(amp: float, seconds: float = 3.5, freq: float = 220.0) -> np.ndarray:
    t = np.arange(int(seconds * 16000), dtype=np.float64) / 16000.0
    sig = amp * np.sin(2.0 * np.pi * freq * t)
    return np.clip(np.round(sig * 32767.0), -32768.0, 32767.0).astype(np.int16)


def test_voice_setup_flags_too_quiet_below_005() -> None:
    quiet = _make_tone(0.02, seconds=2.0)
    metrics = analyze_voice_setup(quiet)
    assert metrics.too_quiet is True
    assert metrics.clipping is False
    assert metrics.summary_status == "warning"
    assert any("too quiet" in r.lower() for r in metrics.recommendations)


def test_voice_setup_flags_clipping_over_2_percent_and_mentions_enhancements() -> None:
    # A square wave at full scale keeps ~100% of samples >= 0.98.
    t = np.arange(16000 * 2, dtype=np.float64) / 16000.0
    clipped = np.where(np.sin(2.0 * np.pi * 150.0 * t) >= 0, 32700, -32700).astype(
        np.int16
    )
    metrics = analyze_voice_setup(clipped)
    assert metrics.clipping is True
    assert metrics.clipping_fraction > 0.02
    assert any("audio enhancements" in r.lower() for r in metrics.recommendations)
    # Must never ask the user to change Windows sample rates.
    assert not any("sample rate" in r.lower() for r in metrics.recommendations)


def test_voice_setup_detects_echo_and_recommends_wired_headset() -> None:
    # Pulsed correlated loopback and mic speech over 3.5 s triggers EchoDetector.
    t = np.arange(int(3.5 * 16000), dtype=np.float64) / 16000.0
    envelope = 0.5 + 0.5 * np.sin(2.0 * np.pi * 2.0 * t)
    loopback = np.round(
        0.35 * envelope * np.sin(2.0 * np.pi * 300.0 * t) * 32767.0
    ).astype(np.int16)
    mic = np.round(0.20 * envelope * np.sin(2.0 * np.pi * 300.0 * t) * 32767.0).astype(
        np.int16
    )
    metrics = analyze_voice_setup(mic, loopback_pcm16=loopback)
    assert metrics.echo_detected is True
    assert any("wired headset" in r.lower() for r in metrics.recommendations)


def test_voice_setup_healthy_speech_and_device_ranking() -> None:
    healthy = _make_tone(0.25, seconds=2.0)
    # Prepend 0.5 s near-silence so 10th percentile noise floor stays quiet.
    silence = np.zeros(8000, dtype=np.int16)
    mic = np.concatenate((silence, healthy))
    devices = [
        AudioDeviceInfo(0, "Stereo Mix", "MME", 2, 0, 44100, False, False),
        AudioDeviceInfo(1, "Laptop Array Mic", "MME", 2, 0, 48000, False, False),
        AudioDeviceInfo(
            2, "Jabra USB Headset Mic", "Windows WASAPI", 1, 0, 48000, False, True
        ),
    ]
    ranked = rank_input_devices(devices)
    assert ranked[0].name == "Jabra USB Headset Mic"
    assert pick_best_input_device(devices) == "Jabra USB Headset Mic"

    metrics = analyze_voice_setup(mic, devices=devices)
    assert metrics.too_quiet is False
    assert metrics.clipping is False
    assert metrics.echo_detected is False
    assert metrics.recommended_input_device == "Jabra USB Headset Mic"
    assert metrics.summary_status == "ok"


def test_voice_setup_dialog_renders_and_applies_recommended_device(
    qapp: QApplication | None = None,
) -> None:
    app = QApplication.instance() or QApplication([])
    assert app is not None
    applied: list[str | None] = []
    devs = [
        AudioDeviceInfo(1, "Builtin Mic", "Windows WASAPI", 2, 0, 48000, False, False),
        AudioDeviceInfo(2, "USB Headset", "Windows WASAPI", 1, 0, 48000, False, True),
    ]
    dlg = VoiceSetupDialog(
        AudioConfig(),
        devices=devs,
        on_apply_device=lambda d: applied.append(d),
    )
    metrics = analyze_voice_setup(_make_tone(0.2, seconds=2.0), devices=devs)
    dlg.apply_metrics_for_test(metrics)
    assert "USB Headset" in dlg._results_box.toPlainText()
    dlg._apply_recommended()
    assert applied == ["USB Headset"]
    dlg.close()


@pytest.fixture
def qapp() -> QApplication:
    inst = QApplication.instance()
    if isinstance(inst, QApplication):
        return inst
    return QApplication([])
