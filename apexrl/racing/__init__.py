"""Race bookkeeping: laps, sectors, checkpoints, off-track state and session records.

This package answers the questions a lap time cannot: not "how fast was that lap" but
"was that a lap at all", "how much of the circuit was actually driven", and "how far off
the racing line was the car when it set the time". Those are decision rules, and they are
deliberately kept out of both the reward function and the environment:

* the **reward** decides what an event is worth, and must be able to change its weights
  without changing which laps count;
* the **environment** steps at telemetry rate, and must not have to reason about the line
  tolerance or the formation lap to do that.

So the rules live here as plain, testable state machines over
:class:`~apexrl.telemetry.base.TelemetryFrame`, and both consume their output rather than
reproducing it.

The package has one hard dependency, on
:mod:`apexrl.racing.progress`, and it is the reason the four managers cannot disagree: the
position along the circuit is measured once per frame and handed to all of them. Where that
measurement comes from - a recorded reference line, or ``m_lapDistance`` from the game -
is reported on the reading, so a lap time measured against a stale reference line is
distinguishable from one measured against the game's own counter.
"""

from __future__ import annotations

from apexrl.racing.checkpoints import CheckpointCrossing, CheckpointManager, CheckpointState
from apexrl.racing.config import (
    CheckpointSettings,
    LapSettings,
    OffTrackSettings,
    RacingConfig,
    RacingConfigError,
    SectorSettings,
    load_racing_config,
)
from apexrl.racing.laps import LapCompletion, LapManager, LapStart
from apexrl.racing.offtrack import OffTrackEvent, OffTrackManager, OffTrackState
from apexrl.racing.progress import ProgressReading, read_progress
from apexrl.racing.records import BestRecords, BestUpdate
from apexrl.racing.sectors import SectorCrossing, SectorManager, SectorTimes
from apexrl.racing.state import RacingState, RacingUpdate

__all__ = [
    "BestRecords",
    "BestUpdate",
    "CheckpointCrossing",
    "CheckpointManager",
    "CheckpointSettings",
    "CheckpointState",
    "LapCompletion",
    "LapManager",
    "LapSettings",
    "LapStart",
    "OffTrackEvent",
    "OffTrackManager",
    "OffTrackSettings",
    "OffTrackState",
    "ProgressReading",
    "RacingConfig",
    "RacingConfigError",
    "RacingState",
    "RacingUpdate",
    "SectorCrossing",
    "SectorManager",
    "SectorSettings",
    "SectorTimes",
    "load_racing_config",
    "read_progress",
]
