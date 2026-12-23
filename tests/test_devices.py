"""Tests for dynamic Windows WASAPI microphone and loopback discovery."""

from __future__ import annotations

from audioflow.devices import AudioDeviceInfo, discover_wasapi_devices, select_device


def test_real_wasapi_mic_and_loopback_discovery() -> None:
    result = discover_wasapi_devices()
    assert result.wasapi_available is True
    assert result.error is None
    assert len(result.microphones) >= 1
    assert len(result.loopbacks) >= 1
    assert result.default_mic is not None
    assert result.default_mic.is_loopback is False
    assert result.default_loopback is not None
    assert result.default_loopback.is_loopback is True


def test_select_device_by_substring_and_default_fallback() -> None:
    mic_amd = AudioDeviceInfo(
        index=9, name="Microphone Array (AMD Audio Device)", channels=2, sample_rate=48000, is_loopback=False, is_default=True
    )
    mic_jabra = AudioDeviceInfo(
        index=14, name="Headset Microphone (Jabra Evolve2 65)", channels=1, sample_rate=16000, is_loopback=False, is_default=False
    )
    devices = [mic_amd, mic_jabra]

    assert select_device(devices, "jabra", mic_amd) == mic_jabra
    assert select_device(devices, "nonexistent", mic_amd) == mic_amd
    assert select_device(devices, None, mic_amd) == mic_amd
    assert select_device(devices, "System Default", mic_amd) == mic_amd
