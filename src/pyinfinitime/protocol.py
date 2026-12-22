"""Encoding and decoding of InfiniTime BLE payloads."""

from __future__ import annotations

import struct
from datetime import datetime

from .constants import AlertCategory

# Year, month, day, hour, minute, second, weekday, fractions256, adjust reason.
_CURRENT_TIME_FORMAT = "<HBBBBBBBB"


def encode_current_time(when: datetime) -> bytes:
    """Encode a datetime for the Current Time characteristic (0x2A2B)."""
    fractions_256 = when.microsecond * 256 // 1_000_000
    return struct.pack(
        _CURRENT_TIME_FORMAT,
        when.year,
        when.month,
        when.day,
        when.hour,
        when.minute,
        when.second,
        when.isoweekday(),
        fractions_256,
        0x01,  # Manual time update.
    )


def encode_notification(
    title: str,
    message: str = "",
    category: AlertCategory = AlertCategory.SIMPLE_ALERT,
) -> bytes:
    """Encode a New Alert payload for InfiniTime.

    InfiniTime displays the title and message separated by a NUL byte and
    ignores alerts without any text.
    """
    if not title and not message:
        raise ValueError("A notification needs a title or a message")

    return (
        bytes((int(category), 1, 0x00))
        + title.encode("utf-8")
        + b"\x00"
        + message.encode("utf-8")
    )


def decode_step_count(data: bytes) -> int:
    """Decode a Motion Service step count payload (uint32, little-endian)."""
    if len(data) != 4:
        raise ValueError("Invalid step count measurement")
    return int.from_bytes(data, "little")


def decode_heart_rate(data: bytes) -> int:
    """Decode a Heart Rate Measurement payload (0x2A37)."""
    if not data:
        raise ValueError("Empty heart rate measurement")

    flags = data[0]
    if flags & 0x01:
        if len(data) < 3:
            raise ValueError("Truncated 16-bit heart rate measurement")
        return int.from_bytes(data[1:3], "little")

    if len(data) < 2:
        raise ValueError("Truncated 8-bit heart rate measurement")
    return data[1]
