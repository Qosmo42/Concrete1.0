"""Offline telemetry: a car that drives a reference line, and sources that replay it.

The mock layer exists so the parts of APEXRL that are about *rules* rather than about the
game can be tested without the game: lap detection, sector timing, checkpoint crediting,
off-track attribution, the observation builder, and eventually the reward and the whole
environment. It is a test double, not a simulator, and the difference is worth being
precise about - it has no tyre model, no slip and no opponents, because what is being
validated is bookkeeping, not driving.

The two rules that make it safe to build on:

**Determinism.** No random numbers anywhere. A frame is a function of the constructor
arguments and the two test handles the driver exposes, so a failing test reproduces
exactly and a lap time is a fact rather than a sample.

**Unmistakable provenance.** Every frame is stamped
:data:`~apexrl.telemetry.base.MOCK_MODE` with ``source="mock"`` and
``extra["is_f1_2021_data"] = False``. A real frame replayed through a mock source keeps its
``LIVE`` label rather than being relabelled, because a run over recorded real telemetry that
reported itself as mock-validated would be the worst bug this layer could have.

Usage:
    from apexrl.mock import MockDriver, MockSimulatorSource
    from apexrl.tracks.geometry import TrackGeometry

    driver = MockDriver(TrackGeometry.stadium_loop())
    with MockSimulatorSource(driver, realtime=True) as source:
        while source.connected:
            frame = source.read(timeout_s=0.05)
"""

from __future__ import annotations

from apexrl.mock.simulator import MockDriver, MockDriverState
from apexrl.mock.source import MockSimulatorSource, MockTelemetrySource

__all__ = [
    "MockDriver",
    "MockDriverState",
    "MockSimulatorSource",
    "MockTelemetrySource",
]
