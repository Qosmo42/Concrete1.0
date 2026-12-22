"""Append-only JSONL recording of a telemetry session.

The format is one JSON object per line. The first line is a metadata header describing
the session; every later line is one frame. JSONL was chosen over a single JSON array or
a binary format for three practical reasons:

* A crash or a hard kill truncates at most the final line. A half-written array loses
  the entire session.
* A recording can be tailed, inspected and streamed with ordinary text tools, so a
  session can be checked while the game is still running.
* It is append-only, which is exactly the access pattern here.

Every line is flushed as it is written. That costs a filesystem round trip per frame,
which is irrelevant next to the cost of decoding a UDP packet, and it is what makes a
recording survive the process being killed rather than only surviving a clean exit.
"""

from __future__ import annotations

import json
import os
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, TextIO

from apexrl.recording.codec import SCHEMA_VERSION, frame_to_dict
from apexrl.telemetry.base import TelemetryFrame
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

#: Written as the first line of every recording.
METADATA_RECORD = "metadata"
#: Written for each subsequent frame line.
FRAME_RECORD = "frame"


@dataclass
class RecordingMetadata:
    """What is known about a session at the moment recording starts.

    Everything here is optional except the timestamps, because a recording is often
    started before the session packet has been seen. Unknown values stay ``None`` and
    are filled in later by :meth:`TelemetryRecorder.update_metadata` rather than being
    invented, so a recording never claims a track or a model it cannot prove.
    """

    schema_version: int = SCHEMA_VERSION
    started_unix_s: float = 0.0
    started_monotonic_s: float = 0.0
    game: str | None = None
    track_id: int | None = None
    track_name: str | None = None
    session_uid: int | None = None
    session_type: str | None = None
    model: str | None = None
    experiment_id: str | None = None
    mode: str | None = None
    source: str | None = None
    notes: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class TelemetryRecorder:
    """Writes frames to a JSONL file as they arrive.

    Usable directly or as a context manager::

        with TelemetryRecorder(path, model="ppo-v3", experiment_id="exp-014") as rec:
            rec.write(frame)

    Args:
        path: Destination file. Parent directories are created.
        metadata: Session description. Populated with timestamps and frame provenance
            when those are not supplied.
        mode: Operating mode recorded in the header, e.g. ``"LIVE"`` or ``"MOCK"``.
        game: Game label, e.g. ``"f1_2021"``.
        track_id: Track id, when known at start.
        track_name: Human-readable track name, when known.
        session_uid: Game session UID, when known.
        session_type: Session label, when known.
        model: Name of the model or policy that produced or consumed the session.
        experiment_id: Experiment the session belongs to.
        notes: Free-form note about the run.
        overwrite: Replace an existing file. When false, a numeric suffix is added, so
            a run never silently destroys the previous recording.
        flush_every: Flush after this many frames. ``1`` flushes every frame, which is
            the default because a truncated recording is the failure this guards
            against; raise it for bulk re-recording where throughput matters more.

    Frames are written sparsely: a field equal to its declared default is omitted, which
    is lossless because the reader restores a missing field to that same default. Expect
    only a single-digit percent saving on real telemetry, where most fields hold genuine
    non-default values, so this is a free win rather than a fix for storage pressure.

    The session keywords are conveniences over ``metadata``; passing both merges them,
    with the explicit keyword winning.
    """

    def __init__(
        self,
        path: Path | str,
        *,
        metadata: RecordingMetadata | None = None,
        mode: str | None = None,
        game: str | None = None,
        track_id: int | None = None,
        track_name: str | None = None,
        session_uid: int | None = None,
        session_type: str | None = None,
        model: str | None = None,
        experiment_id: str | None = None,
        notes: str | None = None,
        overwrite: bool = False,
        flush_every: int = 1,
    ):
        if flush_every < 1:
            raise ValueError("flush_every must be >= 1")
        self._requested_path = Path(path)
        self.path = self._resolve_path(overwrite)
        self.metadata = metadata or RecordingMetadata()
        for key, value in (
            ("mode", mode),
            ("game", game),
            ("track_id", track_id),
            ("track_name", track_name),
            ("session_uid", session_uid),
            ("session_type", session_type),
            ("model", model),
            ("experiment_id", experiment_id),
            ("notes", notes),
        ):
            # Only fill gaps: an explicit metadata object is the caller's decision and
            # must not be silently overwritten by a default-valued keyword.
            if value is not None and getattr(self.metadata, key, None) is None:
                setattr(self.metadata, key, value)
        if not self.metadata.started_unix_s:
            self.metadata.started_unix_s = time.time()
        if not self.metadata.started_monotonic_s:
            self.metadata.started_monotonic_s = time.monotonic()

        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._handle: TextIO = self.path.open("w", encoding="utf-8")
        self._flush_every = flush_every
        self._frames_written = 0
        self._since_flush = 0
        self._closed = False
        self._header_written = False

    # ------------------------------------------------------------------ header
    def _ensure_header(self, frame: TelemetryFrame | None = None) -> None:
        """Write the metadata line, once, before any frame line.

        The header is deliberately *not* written in ``__init__``. Its ``mode`` and
        ``source`` are the provenance of the session, and the only authority on that is
        the frames themselves. Writing it eagerly would let the header claim ``LIVE``
        while every frame in the file said ``MOCK``, which is exactly the kind of
        contradiction a dataset must not contain. Deferring to the first frame lets the
        header adopt the real provenance, and a recording that never receives a frame
        still gets a header on close.
        """
        if self._header_written:
            return
        if frame is not None:
            if self.metadata.mode is None:
                self.metadata.mode = frame.mode
            if self.metadata.source is None:
                self.metadata.source = frame.source
        self._write_line({METADATA_RECORD: self.metadata.to_dict()})
        self._header_written = True
        self._since_flush += 1

    # ------------------------------------------------------------------ naming
    def _resolve_path(self, overwrite: bool) -> Path:
        """Pick a writable path, never clobbering an existing recording by default."""
        if overwrite or not self._requested_path.exists():
            return self._requested_path
        stem, suffix, parent = (
            self._requested_path.stem,
            self._requested_path.suffix,
            self._requested_path.parent,
        )
        for index in range(1, 10_000):
            candidate = parent / f"{stem}-{index}{suffix}"
            if not candidate.exists():
                _log.warning(
                    "Recording %s already exists; writing to %s instead.",
                    self._requested_path,
                    candidate.name,
                )
                return candidate
        raise FileExistsError(
            f"Could not find a free filename next to {self._requested_path}"
        )

    # ------------------------------------------------------------------ writing
    def _write_line(self, payload: dict[str, Any]) -> None:
        self._handle.write(json.dumps(payload, separators=(",", ":"), default=str))
        self._handle.write("\n")

    def _flush(self) -> None:
        self._handle.flush()
        self._since_flush = 0

    def update_metadata(self, **fields: Any) -> None:
        """Merge late-arriving facts into the in-memory metadata.

        Only affects the header returned by :meth:`metadata_dict` and
        :attr:`frames_written` reporting, not the already-written line. It exists so a
        caller that learns the track or session from the first frames can keep a single
        metadata object accurate for the rest of the run.
        """
        for key, value in fields.items():
            if hasattr(self.metadata, key):
                setattr(self.metadata, key, value)
            else:
                self.metadata.extra[key] = value

    def write(self, frame: TelemetryFrame) -> int:
        """Append one frame and return its sequence number.

        The frame is copied first. A frame handed in here is usually the live object
        that the receiver also holds, and it is mutated in place on the next update, so
        writing the object itself would record whatever the values happen to be at
        flush time rather than at capture time.
        """
        if self._closed:
            raise RuntimeError("recorder is closed")
        payload = frame_to_dict(frame.copy(), sparse=True)
        self._ensure_header(frame)
        self._frames_written += 1
        self._write_line(
            {
                FRAME_RECORD: payload,
                "seq": self._frames_written - 1,
                "host_unix_s": frame.host_unix_s or None,
                "host_monotonic_s": frame.host_monotonic_s or None,
            }
        )
        self._since_flush += 1
        if self._since_flush >= self._flush_every:
            self._flush()
        return self._frames_written - 1

    #: Alias so the recorder can stand in for anything with a ``record`` verb.
    record = write

    # ------------------------------------------------------------------ closing
    def close(self) -> None:
        """Flush and close. Idempotent, so ``__exit__`` after ``close()`` is safe."""
        if self._closed:
            return
        self._ensure_header()
        self._closed = True
        try:
            self._handle.flush()
            os.fsync(self._handle.fileno())
        except (OSError, ValueError):
            # fsync is a durability best effort; a closed or non-fsyncable handle must
            # not turn a successful recording into a raised error during cleanup.
            pass
        self._handle.close()

    def __enter__(self) -> "TelemetryRecorder":
        return self

    def __exit__(self, *exc_info: object) -> None:
        self.close()

    # ------------------------------------------------------------------ reporting
    @property
    def frames_written(self) -> int:
        """Frames appended so far, excluding the metadata header."""
        return self._frames_written

    @property
    def closed(self) -> bool:
        return self._closed

    def metadata_dict(self) -> dict[str, Any]:
        return self.metadata.to_dict()

    def stats(self) -> dict[str, Any]:
        return {
            "path": str(self.path),
            "frames_written": self._frames_written,
            "schema_version": SCHEMA_VERSION,
            "closed": self._closed,
        }

    def describe(self) -> str:
        size_kb = self.path.stat().st_size / 1024 if self.path.exists() else 0.0
        return (
            f"TelemetryRecorder({self.path.name}, frames={self._frames_written}, "
            f"size={size_kb:.1f}KiB)"
        )
