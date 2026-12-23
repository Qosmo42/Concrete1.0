"""Dynamic Windows WASAPI microphone and loopback device discovery."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import pyaudiowpatch as pyaudio


@dataclass(frozen=True, slots=True)
class AudioDeviceInfo:
    """Metadata describing a Windows WASAPI capture or loopback device."""

    index: int
    name: str
    channels: int
    sample_rate: int
    is_loopback: bool
    is_default: bool = False


@dataclass(frozen=True, slots=True)
class DeviceDiscoveryResult:
    """Result of enumerating Windows WASAPI audio devices."""

    microphones: list[AudioDeviceInfo]
    loopbacks: list[AudioDeviceInfo]
    default_mic: AudioDeviceInfo | None
    default_loopback: AudioDeviceInfo | None
    wasapi_available: bool
    error: str | None = None


def _to_device_info(
    raw: dict[str, Any],
    is_loopback: bool,
    is_default: bool,
) -> AudioDeviceInfo:
    return AudioDeviceInfo(
        index=int(raw["index"]),
        name=str(raw["name"]),
        channels=max(1, int(raw.get("maxInputChannels", 1))),
        sample_rate=max(8000, int(round(float(raw.get("defaultSampleRate", 48000.0))))),
        is_loopback=is_loopback,
        is_default=is_default,
    )


def discover_wasapi_devices(pa: Any | None = None) -> DeviceDiscoveryResult:
    """Discover all available Windows WASAPI microphones and loopback devices dynamically."""
    owns_pa = pa is None
    if owns_pa:
        pa = pyaudio.PyAudio()

    try:
        try:
            wasapi_info = pa.get_host_api_info_by_type(pyaudio.paWASAPI)
        except OSError as exc:
            return DeviceDiscoveryResult(
                microphones=[],
                loopbacks=[],
                default_mic=None,
                default_loopback=None,
                wasapi_available=False,
                error=f"Windows WASAPI host API unavailable: {exc}",
            )

        wasapi_index = int(wasapi_info["index"])
        default_in_idx = int(wasapi_info.get("defaultInputDevice", -1))

        default_loopback_idx = -1
        try:
            default_lb_raw = pa.get_default_wasapi_loopback()
            if isinstance(default_lb_raw, dict):
                default_loopback_idx = int(default_lb_raw.get("index", -1))
        except Exception:
            default_loopback_idx = -1

        microphones: list[AudioDeviceInfo] = []
        loopbacks: list[AudioDeviceInfo] = []
        default_mic: AudioDeviceInfo | None = None
        default_loopback: AudioDeviceInfo | None = None

        device_count = int(pa.get_device_count())
        for dev_idx in range(device_count):
            try:
                raw = pa.get_device_info_by_index(dev_idx)
            except Exception:
                continue

            if int(raw.get("hostApi", -1)) != wasapi_index:
                continue
            if int(raw.get("maxInputChannels", 0)) <= 0:
                continue

            is_loopback = bool(raw.get("isLoopbackDevice", False))
            if is_loopback:
                is_default = dev_idx == default_loopback_idx
                info = _to_device_info(raw, is_loopback=True, is_default=is_default)
                loopbacks.append(info)
                if is_default or (default_loopback is None and default_loopback_idx == -1):
                    default_loopback = info
            else:
                is_default = dev_idx == default_in_idx
                info = _to_device_info(raw, is_loopback=False, is_default=is_default)
                microphones.append(info)
                if is_default or (default_mic is None and default_in_idx == -1):
                    default_mic = info

        if default_mic is None and microphones:
            default_mic = microphones[0]
        if default_loopback is None and loopbacks:
            default_loopback = loopbacks[0]

        return DeviceDiscoveryResult(
            microphones=microphones,
            loopbacks=loopbacks,
            default_mic=default_mic,
            default_loopback=default_loopback,
            wasapi_available=True,
            error=None,
        )
    finally:
        if owns_pa:
            try:
                pa.terminate()
            except Exception:
                pass


def select_device(
    devices: list[AudioDeviceInfo],
    preferred_name: str | None,
    default_device: AudioDeviceInfo | None,
) -> AudioDeviceInfo | None:
    """Resolve a device by exact or case-insensitive substring match, else default."""
    if preferred_name:
        needle = preferred_name.strip().lower()
        if needle and needle != "system default":
            for dev in devices:
                if dev.name.lower() == needle:
                    return dev
            for dev in devices:
                if needle in dev.name.lower():
                    return dev
    return default_device


def device_signature(
    discovery: DeviceDiscoveryResult,
) -> tuple[tuple[str, ...], tuple[str, ...], str | None, str | None]:
    """Return a lightweight comparable signature for WASAPI hotplug detection."""
    return (
        tuple(d.name for d in discovery.microphones),
        tuple(d.name for d in discovery.loopbacks),
        discovery.default_mic.name if discovery.default_mic else None,
        discovery.default_loopback.name if discovery.default_loopback else None,
    )
