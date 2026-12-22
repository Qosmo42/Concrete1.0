"""Tests for the InfiniTime client class."""

import asyncio

import pytest

from pyinfinitime import (
    AlertCategory,
    InfiniTime,
    InfiniTimeNotConnectedError,
)
from pyinfinitime.constants import (
    CURRENT_TIME_UUID,
    HEART_RATE_MEASUREMENT_UUID,
    NEW_ALERT_UUID,
    STEP_COUNT_UUID,
)


class FakeClient:
    """Minimal stand-in for a connected BleakClient."""

    def __init__(self) -> None:
        self.is_connected = True
        self.writes: list[tuple[str, bytes, bool]] = []
        self.started: list[tuple[str, object]] = []
        self.stopped: list[str] = []

    async def write_gatt_char(
        self, uuid: str, data: bytes, response: bool = False
    ) -> None:
        self.writes.append((uuid, bytes(data), response))

    async def read_gatt_char(self, uuid: str) -> bytearray:
        if uuid == HEART_RATE_MEASUREMENT_UUID:
            return bytearray(b"\x00\x48")
        assert uuid == STEP_COUNT_UUID
        return bytearray(b"\x88\x10\x00\x00")

    async def start_notify(self, uuid: str, callback: object) -> None:
        self.started.append((uuid, callback))

    async def stop_notify(self, uuid: str) -> None:
        self.stopped.append(uuid)


def test_not_connected() -> None:
    watch = InfiniTime("AA:BB:CC:DD:EE:FF")
    with pytest.raises(InfiniTimeNotConnectedError):
        asyncio.run(watch.async_read_heart_rate())


def test_read_heart_rate() -> None:
    watch = InfiniTime("AA:BB:CC:DD:EE:FF")
    watch._client = FakeClient()
    assert asyncio.run(watch.async_read_heart_rate()) == 72


def test_read_steps() -> None:
    watch = InfiniTime("AA:BB:CC:DD:EE:FF")
    watch._client = FakeClient()
    assert asyncio.run(watch.async_read_steps()) == 4232


def test_set_time_and_notification() -> None:
    watch = InfiniTime("AA:BB:CC:DD:EE:FF")
    fake = FakeClient()
    watch._client = fake

    asyncio.run(watch.async_set_time())
    asyncio.run(
        watch.async_send_notification(
            "Home Assistant", "Test", AlertCategory.SIMPLE_ALERT
        )
    )

    assert fake.writes[0][0] == CURRENT_TIME_UUID
    assert len(fake.writes[0][1]) == 10
    assert fake.writes[0][2] is True
    assert fake.writes[1] == (
        NEW_ALERT_UUID,
        b"\x00\x01\x00Home Assistant\x00Test",
        True,
    )


def test_heart_rate_notifications() -> None:
    watch = InfiniTime("AA:BB:CC:DD:EE:FF")
    fake = FakeClient()
    watch._client = fake
    values: list[int] = []

    async def run() -> None:
        await watch.async_start_heart_rate(values.append)
        assert fake.started[0][0] == HEART_RATE_MEASUREMENT_UUID
        callback = fake.started[0][1]
        callback(None, bytearray(b"\x00\x48"))
        callback(None, bytearray(b"\x00\x4a"))
        await watch.async_stop_heart_rate()
        assert fake.stopped == [HEART_RATE_MEASUREMENT_UUID]

    asyncio.run(run())
    assert values == [72, 74]


def test_disconnected_callback() -> None:
    calls: list[bool] = []
    watch = InfiniTime(
        "AA:BB:CC:DD:EE:FF", disconnected_callback=lambda: calls.append(True)
    )
    fake = FakeClient()
    watch._client = fake

    watch._on_disconnect(fake)

    assert calls == [True]
    assert not watch.is_connected
