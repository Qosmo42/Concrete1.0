"""F1 2021 UDP telemetry decoding.

This subpackage is the *only* place in APEXRL that knows the byte layout of an F1
game packet. Everything above it - observations, rewards, lap timing, the RL agent -
works with plain Python structures, so the RL layer stays completely independent of
the game.
"""

from __future__ import annotations

from apexrl.telemetry.f1_2021.adapter import F1_2021Adapter, F1TelemetrySnapshot
from apexrl.telemetry.f1_2021.packets import PacketId, PACKET_NAMES
from apexrl.telemetry.f1_2021.parser import (
    F1PacketParser,
    PacketParseError,
    decode_packet,
    parse_header,
)

__all__ = [
    "F1_2021Adapter",
    "F1TelemetrySnapshot",
    "F1PacketParser",
    "PacketParseError",
    "decode_packet",
    "parse_header",
    "PacketId",
    "PACKET_NAMES",
]
