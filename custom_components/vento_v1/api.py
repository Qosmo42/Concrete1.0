"""Async UDP client for Blauberg/Vents Vento Expert units on the EcoVent v1 protocol.

Request:  b"mobile" + command + value + b"\\r\\n" to UDP port 4000.
Status:   command 0x01 0x00, answered with b"master" + (parameter, value...) pairs.

Based on ha-flexit-roomie by Kristoffer Halvarp (MIT) and pyEcovent v1.
This module has no Home Assistant imports so it can be tested on its own.
"""
from __future__ import annotations

import asyncio
from dataclasses import dataclass

HEADER = b"mobile"
FOOTER = b"\r\n"
REPLY_HEADER = b"master"
DEFAULT_PORT = 4000

CMD_STATUS = bytes([0x01, 0x00])
CMD_TOGGLE_POWER = bytes([0x03, 0x00])
CMD_SPEED = 0x04  # 1-3
CMD_MANUAL_SPEED = 0x05  # 22-255
CMD_AIRFLOW = 0x06  # 0 ventilation (extract), 1 heat recovery, 2 air supply
CMD_BOOST = 0x14  # 0 off, 1 on (inferred, see set_boost)

AIRFLOW_VENTILATION = 0
AIRFLOW_HEAT_RECOVERY = 1
AIRFLOW_AIR_SUPPLY = 2

# Parameter id -> number of value bytes (pyEcovent v1 table).
PARAM_LENGTHS: dict[int, int] = {
    0x03: 1, 0x04: 1, 0x05: 1, 0x06: 1, 0x08: 1, 0x09: 1, 0x0B: 1, 0x0C: 1,
    0x0D: 1, 0x0E: 3, 0x0F: 3, 0x10: 3, 0x11: 3, 0x12: 1, 0x13: 1, 0x14: 1,
    0x15: 1, 0x16: 1, 0x17: 1, 0x19: 1, 0x1A: 1, 0x1B: 32, 0x1C: 4, 0x1F: 1,
    0x25: 1,
}


class VentoError(Exception):
    """The unit did not answer, or answered something that is not a v1 status."""


@dataclass(frozen=True)
class VentoStatus:
    is_on: bool
    speed: int  # 1-3, 4 = manual
    manual_speed: int  # 0-255
    airflow: int  # see AIRFLOW_*
    humidity: int | None
    operation_mode: int | None
    boost: bool | None
    alarm: int | None
    filter_eol: int | None
    countdown: bytes | None
    humidity_sensor_status: int | None
    relay_sensor_status: int | None
    analog_sensor_status: int | None
    raw: dict[int, bytes]


def parse_status(data: bytes) -> VentoStatus:
    """Parse a status reply. Unknown ids are skipped one byte at a time."""
    if not data.startswith(REPLY_HEADER):
        raise VentoError(f"Unexpected reply: {data.hex()}")
    body = data[len(REPLY_HEADER):]
    if body.endswith(FOOTER):
        body = body[: -len(FOOTER)]

    values: dict[int, bytes] = {}
    i = 0
    while i < len(body):
        param = body[i]
        length = PARAM_LENGTHS.get(param)
        if length is None or i + 1 + length > len(body):
            i += 1
            continue
        values[param] = body[i + 1 : i + 1 + length]
        i += 1 + length

    if 0x03 not in values:
        raise VentoError(f"Reply without power state: {data.hex()}")

    def one(param: int) -> int | None:
        return values[param][0] if param in values else None

    humidity = one(0x08)
    return VentoStatus(
        is_on=one(0x03) == 1,
        speed=one(0x04) or 1,
        manual_speed=one(0x05) or 0,
        airflow=one(0x06) or 0,
        humidity=humidity if humidity is not None and 1 <= humidity <= 100 else None,
        operation_mode=one(0x09),
        boost=bool(one(0x14)) if 0x14 in values else None,
        alarm=one(0x0C),
        filter_eol=one(0x12),
        countdown=values.get(0x0E),
        humidity_sensor_status=one(0x13),
        relay_sensor_status=one(0x0D),
        analog_sensor_status=one(0x1A),
        raw=values,
    )


class _Protocol(asyncio.DatagramProtocol):
    def __init__(self) -> None:
        self.reply: asyncio.Future[bytes] = asyncio.get_running_loop().create_future()

    def datagram_received(self, data: bytes, addr) -> None:
        if not self.reply.done():
            self.reply.set_result(data)

    def error_received(self, exc: Exception) -> None:
        if not self.reply.done():
            self.reply.set_exception(exc)


class VentoClient:
    """One request at a time per unit, fresh socket per request."""

    def __init__(
        self,
        host: str,
        port: int = DEFAULT_PORT,
        timeout: float = 5.0,
        retries: int = 2,
        command_delay: float = 0.3,
    ) -> None:
        self.host = host
        self.port = port
        self._timeout = timeout
        self._retries = retries
        self._command_delay = command_delay
        self._lock = asyncio.Lock()

    async def _send(self, command: bytes, expect_reply: bool) -> bytes | None:
        loop = asyncio.get_running_loop()
        last_err: Exception | None = None
        for _ in range(self._retries + 1):
            transport, protocol = await loop.create_datagram_endpoint(
                _Protocol, remote_addr=(self.host, self.port)
            )
            try:
                transport.sendto(HEADER + command + FOOTER)
                if not expect_reply:
                    return None
                return await asyncio.wait_for(protocol.reply, self._timeout)
            except (asyncio.TimeoutError, OSError) as err:
                last_err = err
            finally:
                transport.close()
        raise VentoError(f"No reply from {self.host}:{self.port}") from last_err

    async def get_status(self) -> VentoStatus:
        async with self._lock:
            return parse_status(await self._send(CMD_STATUS, expect_reply=True))

    async def _commands(self, *commands: bytes) -> None:
        """Send fire-and-forget commands. The unit sends no acknowledgement."""
        async with self._lock:
            for command in commands:
                await self._send(command, expect_reply=False)
                await asyncio.sleep(self._command_delay)

    async def set_power(self, on: bool) -> None:
        # Only a toggle exists, so read first. Never toggle on an unknown state.
        if (await self.get_status()).is_on != on:
            await self._commands(CMD_TOGGLE_POWER)

    async def set_speed(self, speed: int) -> None:
        if not 1 <= speed <= 3:
            raise ValueError("speed must be 1-3")
        await self._commands(bytes([CMD_SPEED, speed]))

    async def set_airflow(self, airflow: int) -> None:
        if not 0 <= airflow <= 2:
            raise ValueError("airflow must be 0-2")
        await self._commands(bytes([CMD_AIRFLOW, airflow]))

    async def set_speed_and_airflow(self, speed: int, airflow: int) -> None:
        if not 1 <= speed <= 3 or not 0 <= airflow <= 2:
            raise ValueError("speed 1-3, airflow 0-2")
        await self._commands(bytes([CMD_AIRFLOW, airflow]), bytes([CMD_SPEED, speed]))

    async def set_boost(self, on: bool) -> None:
        """Boost on/off. The value encoding is inferred from the other commands;
        the state is read back afterwards, so a unit that disagrees shows it."""
        await self._commands(bytes([CMD_BOOST, 1 if on else 0]))
