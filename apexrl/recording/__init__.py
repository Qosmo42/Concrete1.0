"""Telemetry session recording and offline replay.

Records a live or mock telemetry session to JSONL and replays it as an ordinary
:class:`~apexrl.telemetry.base.TelemetrySource`, so recorded data exercises exactly the
same code path as a game would.
"""

from __future__ import annotations

from apexrl.recording.codec import (
    SCHEMA_VERSION,
    frame_from_dict,
    frame_to_dict,
)
from apexrl.recording.recorder import (
    RecordingMetadata,
    TelemetryRecorder,
)
from apexrl.recording.replay import (
    RecordedSession,
    RecordedTelemetrySource,
    RecordingFormatError,
    read_header,
    read_metadata,
)

__all__ = [
    "SCHEMA_VERSION",
    "RecordedSession",
    "RecordedTelemetrySource",
    "RecordingFormatError",
    "RecordingMetadata",
    "TelemetryRecorder",
    "frame_from_dict",
    "frame_to_dict",
    "read_header",
    "read_metadata",
]
