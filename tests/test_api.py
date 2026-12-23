"""Tests for the v1 protocol client, using replies captured from real units."""
import asyncio
import importlib.util
import pathlib
import sys

import pytest

_spec = importlib.util.spec_from_file_location(
    "vento_api",
    pathlib.Path(__file__).parents[1] / "custom_components" / "vento_v1" / "api.py",
)
api = importlib.util.module_from_spec(_spec)
sys.modules["vento_api"] = api  # dataclasses need the module registered
_spec.loader.exec_module(api)

# Captured 2026-12-20 from Stue (.72), Sov2 (.71), Sov3 (.70).
STUE = bytes.fromhex(
    "6d 61 73 74 65 72 03 01 09 00 0c 00 13 00 0d 00 1a 00 04 02 05 00 06 01 08 2b 0e 00 00 00 12 00 14 00 25 00")
SOV2 = bytes.fromhex(
    "6d 61 73 74 65 72 03 01 09 00 0c 00 13 00 0d 00 1a 00 04 01 05 00 06 01 08 2f 0e 00 00 00 12 00 14 00 25 00")
SOV3 = bytes.fromhex(
    "6d 61 73 74 65 72 03 01 09 00 0c 00 13 00 0d 00 1a 00 04 01 05 00 06 01 08 29 0e 00 00 00 12 00 14 00 25 00")


@pytest.mark.parametrize(
    "raw,speed,humidity", [(STUE, 2, 43), (SOV2, 1, 47), (SOV3, 1, 41)]
)
def test_parse_real_replies(raw, speed, humidity):
    s = api.parse_status(raw)
    assert s.is_on is True
    assert s.speed == speed
    assert s.airflow == api.AIRFLOW_HEAT_RECOVERY
    assert s.humidity == humidity
    assert s.operation_mode == 0
    assert s.boost is False
    assert s.alarm == 0 and s.filter_eol == 0
    assert s.countdown == b"\x00\x00\x00"
    assert len(s.raw) == 14


def test_reject_non_v1():
    with pytest.raises(api.VentoError):
        api.parse_status(b"\xfd\xfd\x02\x10")


def test_humidity_out_of_range_is_none():
    s = api.parse_status(b"master\x03\x01\x08\x00")
    assert s.humidity is None


class FakeUnit(asyncio.DatagramProtocol):
    """Answers status requests with STUE, records commands, can drop replies."""

    def __init__(self, drop_first: int = 0):
        self.received: list[bytes] = []
        self.drop_first = drop_first

    def connection_made(self, transport):
        self.transport = transport

    def datagram_received(self, data, addr):
        self.received.append(data)
        if data == b"mobile\x01\x00\r\n":
            if self.drop_first:
                self.drop_first -= 1
                return
            self.transport.sendto(STUE, addr)


async def _start(drop_first=0):
    loop = asyncio.get_running_loop()
    transport, proto = await loop.create_datagram_endpoint(
        lambda: FakeUnit(drop_first), local_addr=("127.0.0.1", 0)
    )
    return transport, proto, transport.get_extra_info("sockname")[1]


@pytest.mark.enable_socket
async def test_status_with_retry_after_lost_reply():
    transport, proto, port = await _start(drop_first=1)
    try:
        client = api.VentoClient("127.0.0.1", port, timeout=0.3, retries=2)
        s = await client.get_status()
        assert s.speed == 2
        assert proto.received.count(b"mobile\x01\x00\r\n") == 2
    finally:
        transport.close()


@pytest.mark.enable_socket
async def test_status_gives_up():
    transport, _, port = await _start(drop_first=10)
    try:
        client = api.VentoClient("127.0.0.1", port, timeout=0.1, retries=1)
        with pytest.raises(api.VentoError):
            await client.get_status()
    finally:
        transport.close()


@pytest.mark.enable_socket
async def test_speed_and_airflow_bytes():
    transport, proto, port = await _start()
    try:
        client = api.VentoClient("127.0.0.1", port, command_delay=0.05)
        await client.set_speed_and_airflow(3, api.AIRFLOW_AIR_SUPPLY)
        await asyncio.sleep(0.05)
        assert proto.received == [b"mobile\x06\x02\r\n", b"mobile\x04\x03\r\n"]
    finally:
        transport.close()


@pytest.mark.enable_socket
async def test_power_does_not_toggle_when_already_on():
    transport, proto, port = await _start()
    try:
        client = api.VentoClient("127.0.0.1", port, command_delay=0.05)
        await client.set_power(True)  # STUE reports on
        await asyncio.sleep(0.05)
        assert b"mobile\x03\x00\r\n" not in proto.received
    finally:
        transport.close()


async def test_invalid_values():
    client = api.VentoClient("127.0.0.1")
    with pytest.raises(ValueError):
        await client.set_speed(4)
    with pytest.raises(ValueError):
        await client.set_airflow(3)
