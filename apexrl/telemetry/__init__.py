"""Telemetry ingestion: UDP transport, buffering, and the F1 2021 adapter.

The telemetry layer is the boundary between "the game" and "the reinforcement
learning agent". It exposes one interface - :class:`TelemetrySource` - so the
environment is identical whether the data comes from a real F1 2021 UDP stream, a
recorded session, or the mock simulator.
"""

from __future__ import annotations

from apexrl.telemetry.base import TelemetryFrame, TelemetrySource
from apexrl.telemetry.telemetry_buffer import TelemetryBuffer
from apexrl.telemetry.udp_receiver import UdpTelemetryReceiver, UdpReceiverStats

__all__ = [
    "TelemetryFrame",
    "TelemetrySource",
    "TelemetryBuffer",
    "UdpTelemetryReceiver",
    "UdpReceiverStats",
]
