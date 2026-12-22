"""Offline replay of a recorded telemetry session.

The point of this module is that a recorded session behaves like any other telemetry
source: it satisfies :class:`~apexrl.telemetry.base.TelemetrySource`, so the environment,
the recorder and any analysis code can consume it without knowing whether the frames
came from a game or from a file. No UDP socket, no game and no F1 install are needed to
replay.

A recorded frame keeps the mode and source it was captured with. Replaying a live
session therefore still reports ``LIVE``, because that is the truth about the data; a
test that replays live data is not thereby validating against mock expectations. The
distinction is carried by the metadata header, which states what produced the file.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterator

from apexrl.recording.codec import frame_from_dict
from apexrl.recording.recorder import FRAME_RECORD, METADATA_RECORD
from apexrl.telemetry.base import MOCK_MODE, TelemetryFrame, TelemetrySource
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)


class RecordingFormatError(RuntimeError):
    """The file is not a readable telemetry recording."""


def read_metadata(path: Path | str) -> dict[str, Any]:
    """Read only the metadata header of a recording.

    Lets a caller learn the track, session and model of a session without loading
    every frame, which is what a dataset index needs.
    """
    header = read_header(path)
    if header is None:
        raise RecordingFormatError(f"{path} has no metadata header")
    return header


def read_header(path: Path | str) -> dict[str, Any] | None:
    """Return the first line's metadata dict, or ``None`` if the file is empty."""
    file_path = Path(path)
    if not file_path.exists():
        raise FileNotFoundError(file_path)
    with file_path.open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError as exc:
                raise RecordingFormatError(
                    f"{file_path}: first line is not valid JSON ({exc})"
                ) from exc
            if not isinstance(record, dict) or METADATA_RECORD not in record:
                raise RecordingFormatError(
                    f"{file_path}: first line is not a {METADATA_RECORD!r} record"
                )
            metadata = record[METADATA_RECORD]
            if not isinstance(metadata, dict):
                raise RecordingFormatError(
                    f"{file_path}: metadata must be an object"
                )
            return metadata
    return None


class RecordedSession:
    """Lazy reader over a JSONL recording.

    Frames are decoded on demand rather than all at once, so a multi-gigabyte session
    can be inspected frame by frame without loading it into memory.

    Unreadable lines are counted and skipped instead of aborting the replay: a
    truncated final line is the expected shape of a recording whose writer was killed,
    and losing that one frame is strictly better than losing the session.
    """

    def __init__(self, path: Path | str, *, strict: bool = False):
        self.path = Path(path)
        self.strict = strict
        self.metadata: dict[str, Any] = read_header(self.path) or {}
        self.malformed_lines = 0
        self.skipped_lines = 0

    # ------------------------------------------------------------------ reading
    def frames(self) -> Iterator[TelemetryFrame]:
        """Yield every frame in the recording, in write order.

        Raises:
            RecordingFormatError: when ``strict`` is set and a line cannot be decoded.
        """
        with self.path.open("r", encoding="utf-8") as handle:
            for lineno, line in enumerate(handle, start=1):
                line = line.strip()
                if not line:
                    continue
                try:
                    record = json.loads(line)
                except json.JSONDecodeError as exc:
                    self._reject(lineno, f"invalid JSON: {exc}")
                    continue
                if not isinstance(record, dict) or FRAME_RECORD not in record:
                    # The metadata header is expected here and is not a frame.
                    if METADATA_RECORD in record:
                        continue
                    self._reject(lineno, "line is not a frame record")
                    continue
                try:
                    yield frame_from_dict(record[FRAME_RECORD])
                except (TypeError, ValueError) as exc:
                    self._reject(lineno, f"unusable frame record: {exc}")
                    continue

    def _reject(self, lineno: int, reason: str) -> None:
        if self.strict:
            raise RecordingFormatError(f"{self.path}:{lineno}: {reason}")
        self.malformed_lines += 1
        _log.warning("%s:%d: skipping line (%s)", self.path.name, lineno, reason)

    def __iter__(self) -> Iterator[TelemetryFrame]:
        return self.frames()

    def __len__(self) -> int:
        return sum(1 for _ in self.frames())

    def stats(self) -> dict[str, Any]:
        return {
            "path": str(self.path),
            "frames": len(self),
            "malformed_lines": self.malformed_lines,
            "schema_version": self.metadata.get("schema_version"),
            "mode": self.metadata.get("mode"),
        }


class RecordedTelemetrySource(TelemetrySource):
    """A :class:`TelemetrySource` backed by a recording file.

    Args:
        path: Recording to replay.
        realtime: Pace delivery like a live stream instead of returning frames as fast
            as they are read. Off by default, because analysis and tests want the whole
            session immediately.
        rate_hz: Playback rate when ``realtime`` is set.
        loop: Restart from the beginning at the end, for endless soak tests.
    """

    def __init__(
        self,
        path: Path | str,
        *,
        realtime: bool = False,
        rate_hz: float = 60.0,
        loop: bool = False,
    ):
        if rate_hz <= 0:
            raise ValueError("rate_hz must be > 0")
        self._session = RecordedSession(path)
        self.path = self._session.path
        self._frames: list[TelemetryFrame] = list(self._session.frames())
        if self._session.malformed_lines:
            _log.warning(
                "%s: replaying with %d unreadable line(s) skipped",
                self.path.name,
                self._session.malformed_lines,
            )
        self._index = 0
        self._realtime = realtime
        self._rate_hz = float(rate_hz)
        self._loop = loop
        self._closed = False
        self._next_due = 0.0
        self.frames_read = 0
        self.metadata = self._session.metadata

    # ------------------------------------------------------------ TelemetrySource
    @property
    def mode(self) -> str:  # type: ignore[override]
        """The mode the frames were captured in, not a replay-specific label.

        ``MOCK_MODE`` is only assumed when the recording did not say, which keeps a
        file written before the header existed usable without mislabelling real data.
        """
        return str(self.metadata.get("mode") or MOCK_MODE)

    @property
    def connected(self) -> bool:
        if self._closed:
            return False
        if self._loop:
            return True
        return self._index < len(self._frames)

    def read(self, timeout_s: float | None = None) -> TelemetryFrame | None:
        """Return the next frame, or ``None`` once the recording is exhausted."""
        if self._closed:
            return None
        if self._index >= len(self._frames):
            if not self._loop:
                return None
            self._index = 0
        if self._realtime:
            self._pace()
        frame = self._frames[self._index]
        self._index += 1
        self.frames_read += 1
        return frame

    def close(self) -> None:
        self._closed = True

    # ------------------------------------------------------------------ helpers
    def _pace(self) -> None:
        import time

        now = time.monotonic()
        if self._next_due and now < self._next_due:
            time.sleep(self._next_due - now)
        self._next_due = max(now, self._next_due) + 1.0 / self._rate_hz

    def rewind(self) -> None:
        """Restart from the first frame."""
        self._index = 0

    @property
    def remaining(self) -> int:
        return max(0, len(self._frames) - self._index)

    def all_frames(self) -> list[TelemetryFrame]:
        """Every frame in the recording, without moving the read cursor.

        This is the non-consuming way to get the whole session. Iterating the source
        itself *does* consume it, so the two cannot disagree about what has been read.
        """
        return list(self._frames)

    def __len__(self) -> int:
        return len(self._frames)

    def __iter__(self) -> Iterator[TelemetryFrame]:
        """Consume the source through :meth:`read`, sharing the same cursor."""
        while True:
            frame = self.read()
            if frame is None:
                return
            yield frame

    def describe(self) -> str:
        return (
            f"RecordedTelemetrySource({self.path.name}, mode={self.mode}, "
            f"frames={len(self._frames)}, read={self.frames_read})"
        )
