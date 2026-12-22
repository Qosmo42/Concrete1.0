"""Protocol tests for pyinfinitime."""

from datetime import datetime

import pytest

from pyinfinitime import AlertCategory
from pyinfinitime.protocol import (
    decode_heart_rate,
    decode_step_count,
    encode_current_time,
    encode_notification,
)


def test_encode_current_time() -> None:
    when = datetime(2026, 12, 20, 13, 45, 30, 500_000)
    assert encode_current_time(when) == bytes(
        [0xEA, 0x07, 12, 20, 13, 45, 30, 7, 128, 0x01]
    )


def test_encode_current_time_midnight() -> None:
    when = datetime(2025, 1, 6, 0, 0, 0)
    assert encode_current_time(when) == bytes(
        [0xE9, 0x07, 1, 6, 0, 0, 0, 1, 0, 0x01]
    )


def test_encode_notification() -> None:
    assert encode_notification("Test Title", "Test Body") == (
        b"\x00\x01\x00Test Title\x00Test Body"
    )


def test_encode_notification_category() -> None:
    assert encode_notification("Mary", category=AlertCategory.CALL) == (
        b"\x03\x01\x00Mary\x00"
    )


def test_encode_notification_requires_text() -> None:
    with pytest.raises(ValueError):
        encode_notification("")


def test_decode_heart_rate_8bit() -> None:
    assert decode_heart_rate(b"\x00\x48") == 72


def test_decode_heart_rate_16bit() -> None:
    assert decode_heart_rate(b"\x01\x2c\x01") == 300


def test_decode_step_count() -> None:
    assert decode_step_count(b"\x88\x10\x00\x00") == 4232
    assert decode_step_count(b"\xff\xff\xff\xff") == 0xFFFFFFFF


def test_decode_step_count_invalid() -> None:
    with pytest.raises(ValueError):
        decode_step_count(b"\x00\x01")


def test_decode_heart_rate_invalid() -> None:
    with pytest.raises(ValueError):
        decode_heart_rate(b"")
    with pytest.raises(ValueError):
        decode_heart_rate(b"\x00")
    with pytest.raises(ValueError):
        decode_heart_rate(b"\x01\x00")
