"""Audio device discovery and selection using PyAudioWPatch (WASAPI loopback).

Lists available microphones (input devices) and output speakers/headphones
(as WASAPI loopback sources) and resolves user-selected or Windows default
devices without crashing if a device is missing.
"""

from __future__ import annotations

import contextlib
import logging
from dataclasses import dataclass
from typing import Any

import pyaudiowpatch as pyaudio

_LOGGER = logging.getLogger("occi.audio.devices")


@dataclass(frozen=True)
class AudioDeviceInfo:
    """Metadata describing a Windows audio input or WASAPI loopback device."""

    index: int
    name: str
    host_api_name: str
    max_input_channels: int
    max_output_channels: int
    default_sample_rate: int
    is_loopback: bool
    is_default: bool = False

    @property
    def display_name(self) -> str:
        """Human-friendly label shown in UI dropdowns."""
        suffix = " (Default)" if self.is_default else ""
        return f"{self.name} [{self.host_api_name}]{suffix}"


def _host_api_names(pa: pyaudio.PyAudio) -> dict[int, str]:
    """Build a mapping from PortAudio host API index to human-readable name."""
    names: dict[int, str] = {}
    try:
        count = pa.get_host_api_count()
    except OSError:
        return names
    for idx in range(count):
        try:
            info = pa.get_host_api_info_by_index(idx)
            names[idx] = str(info.get("name", f"API {idx}"))
        except OSError:
            continue
    return names


def _to_device_info(
    raw: dict[str, Any],
    host_apis: dict[int, str],
    default_index: int | None,
) -> AudioDeviceInfo:
    """Convert a raw PyAudio device dictionary into an ``AudioDeviceInfo``."""
    idx = int(raw["index"])
    host_idx = int(raw.get("hostApi", -1))
    return AudioDeviceInfo(
        index=idx,
        name=str(raw.get("name", f"Device {idx}")),
        host_api_name=host_apis.get(host_idx, "Unknown"),
        max_input_channels=int(raw.get("maxInputChannels", 0)),
        max_output_channels=int(raw.get("maxOutputChannels", 0)),
        default_sample_rate=int(round(float(raw.get("defaultSampleRate", 16000)))),
        is_loopback=bool(raw.get("isLoopbackDevice", False)),
        is_default=(default_index is not None and idx == default_index),
    )


def list_input_devices(pa: pyaudio.PyAudio | None = None) -> list[AudioDeviceInfo]:
    """Return all non-loopback microphone input devices currently available."""
    owns_pa = pa is None
    client: pyaudio.PyAudio | None = pa
    try:
        if client is None:
            client = pyaudio.PyAudio()
        host_apis = _host_api_names(client)
        default_index: int | None = None
        # Prefer Windows WASAPI default capture endpoint over legacy MME default.
        try:
            wasapi_info = client.get_host_api_info_by_type(pyaudio.paWASAPI)
            wasapi_def = int(wasapi_info.get("defaultInputDevice", -1))
            if wasapi_def >= 0:
                default_index = wasapi_def
        except (OSError, AttributeError, ValueError):
            default_index = None

        if default_index is None:
            try:
                default_raw = client.get_default_input_device_info()
                default_index = int(default_raw["index"])
            except OSError:
                default_index = None

        devices: list[AudioDeviceInfo] = []
        for raw in client.get_device_info_generator():
            if bool(raw.get("isLoopbackDevice", False)):
                continue
            if int(raw.get("maxInputChannels", 0)) <= 0:
                continue
            devices.append(_to_device_info(raw, host_apis, default_index))

        # Prefer WASAPI devices and keep the Windows default first.
        devices.sort(
            key=lambda d: (
                "wasapi" not in d.host_api_name.lower(),
                not d.is_default,
                d.name.lower(),
            )
        )
        return devices
    except (OSError, RuntimeError) as exc:
        _LOGGER.error("Failed to list input audio devices (PortAudio error): %s", exc)
        return []
    finally:
        if owns_pa and client is not None:
            with contextlib.suppress(OSError, RuntimeError):
                client.terminate()


def list_loopback_devices(pa: pyaudio.PyAudio | None = None) -> list[AudioDeviceInfo]:
    """Return all WASAPI loopback devices for capturing system/speaker audio."""
    owns_pa = pa is None
    client: pyaudio.PyAudio | None = pa
    try:
        if client is None:
            client = pyaudio.PyAudio()
        host_apis = _host_api_names(client)
        default_index: int | None = None
        try:
            default_raw = client.get_default_wasapi_loopback()
            default_index = int(default_raw["index"])
        except OSError:
            default_index = None

        devices: list[AudioDeviceInfo] = []
        for raw in client.get_loopback_device_info_generator():
            if int(raw.get("maxInputChannels", 0)) <= 0:
                continue
            devices.append(_to_device_info(raw, host_apis, default_index))

        devices.sort(key=lambda d: (not d.is_default, d.name.lower()))
        return devices
    except (OSError, RuntimeError) as exc:
        _LOGGER.error(
            "Failed to list loopback audio devices (PortAudio error): %s", exc
        )
        return []
    finally:
        if owns_pa and client is not None:
            with contextlib.suppress(OSError, RuntimeError):
                client.terminate()


def _match_device(
    devices: list[AudioDeviceInfo],
    preferred_name: str | None,
) -> AudioDeviceInfo | None:
    """Match a device by exact name, substring, or fall back to the default device."""
    if not devices:
        return None

    if preferred_name:
        needle = preferred_name.strip().lower()
        for dev in devices:
            if dev.name.lower() == needle or dev.display_name.lower() == needle:
                return dev
        for dev in devices:
            if needle in dev.name.lower():
                return dev
        _LOGGER.warning(
            "Preferred audio device '%s' not found; falling back to default.",
            preferred_name,
        )

    for dev in devices:
        if dev.is_default:
            return dev
    return devices[0]


def resolve_input_device(
    preferred_name: str | None = None,
    pa: pyaudio.PyAudio | None = None,
) -> AudioDeviceInfo | None:
    """Find the best matching microphone device, or None if no mic is connected."""
    return _match_device(list_input_devices(pa=pa), preferred_name)


def resolve_loopback_device(
    preferred_name: str | None = None,
    pa: pyaudio.PyAudio | None = None,
) -> AudioDeviceInfo | None:
    """Find the best matching WASAPI loopback device, or None if unavailable."""
    return _match_device(list_loopback_devices(pa=pa), preferred_name)
