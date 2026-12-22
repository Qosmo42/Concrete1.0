"""Where the car is around the circuit, measured once and shared.

Every lap, sector and checkpoint question is the same question asked of the same number:
where is the car along the circuit. Answering it independently in each manager would
mean projecting the car's position onto the reference line three times per frame, and -
worse - it would let the three answers disagree. A car that a lap manager believes is at
99% of the lap while a sector manager believes is at 2% produces a lap that completes
with two sectors unaccounted for, and nothing downstream can tell that apart from a bug
elsewhere.

So the reading happens once, in :func:`read_progress`, and the result says which source
it came from. That provenance is not decoration: the geometry source and the telemetry
source have different failure modes and different accuracy, and a lap time measured
against a stale reference line must be distinguishable from one measured against
``m_lapDistance`` by whoever reads the results later.

Two sources, in order of preference:

* **geometry** - the car is projected onto a recorded reference line. This is the good
  one. It is continuous, it is unambiguous at the line, and it is measured in the same
  arc length the circuit was recorded in.
* **telemetry** - ``m_lapDistance`` from the game itself. Used when no circuit has been
  recorded, so that lap detection still works on a circuit ApexRL has never seen. The
  field is documented as negative until the start line is first crossed, which is
  normalised into ``[0, length)`` here rather than at each call site.

When neither is available the reading is ``unavailable``, and callers must degrade
rather than assume a position. An unmeasurable car is not the same as a car at the start
line, and treating it as one would fabricate laps.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from apexrl.telemetry.base import TelemetryFrame
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

__all__ = ["PROGRESS_SOURCE_GEOMETRY", "PROGRESS_SOURCE_NONE", "PROGRESS_SOURCE_TELEMETRY", "ProgressReading", "read_progress"]

#: Position came from a projected reference line.
PROGRESS_SOURCE_GEOMETRY = "geometry"
#: Position came from ``m_lapDistance`` in the game's own Lap Data packet.
PROGRESS_SOURCE_TELEMETRY = "telemetry"
#: No position could be measured at all.
PROGRESS_SOURCE_NONE = "none"


@dataclass(frozen=True)
class ProgressReading:
    """One measurement of where the car is around the circuit.

    Attributes:
        available: Whether any position could be measured. Every other field is ``None``
            when this is false, and callers must check it rather than testing a number
            for ``None`` individually.
        source: Which of :data:`PROGRESS_SOURCE_GEOMETRY`,
            :data:`PROGRESS_SOURCE_TELEMETRY` or :data:`PROGRESS_SOURCE_NONE` was used.
        s_m: Arc length along the lap, wrapped to ``[0, length_m)``.
        fraction: ``s_m / length_m``, the same progress as a 0..1 proportion.
        length_m: Length of the circuit, from the reference line or the game.
        distance_to_line_m: Distance from the reference line. ``None`` when no geometry is
            attached, which is not the same as a distance of zero.
        lateral_offset_m: Signed offset from the line, positive to the left.
        heading_error_rad: Car heading minus line heading, or ``None`` if no yaw is known.
    """

    available: bool
    source: str = PROGRESS_SOURCE_NONE
    s_m: float | None = None
    fraction: float | None = None
    length_m: float | None = None
    distance_to_line_m: float | None = None
    lateral_offset_m: float | None = None
    heading_error_rad: float | None = None

    def offset_by(self, delta_m: float) -> float | None:
        """``s_m`` shifted by ``delta_m``, wrapped into ``[0, length_m)``.

        Used for the look-ahead reads - "where will the car be in half a second" - which
        is how a checkpoint or a sector line is approached rather than overshot. Wrapping
        is explicit because almost every interesting look-ahead is near the start line,
        which is exactly where a naive addition would produce a negative arc length.
        """
        if self.s_m is None or self.length_m is None or self.length_m <= 0.0:
            return None
        return (self.s_m + delta_m) % self.length_m


def unavailable(source: str = PROGRESS_SOURCE_NONE) -> ProgressReading:
    """A reading that carries no position, tagged with why it is missing."""
    return ProgressReading(available=False, source=source)


def read_progress(frame: TelemetryFrame, provider: Any = None) -> ProgressReading:
    """Measure where ``frame`` is around the circuit.

    Args:
        frame: The telemetry frame to measure.
        provider: Optional :class:`~apexrl.tracks.provider.CurvatureProvider`. One is
            built from the loaded circuit by the caller, so that this function has no
            opinion about where circuits come from.

    Returns:
        A :class:`ProgressReading`. Never raises: a frame too broken to place is a
        reading that is unavailable, not an exception in the middle of a control loop.
    """
    if provider is not None and getattr(frame, "valid", False):
        reading = _from_geometry(frame, provider)
        if reading is not None:
            return reading
    return _from_telemetry(frame)


def _from_geometry(frame: TelemetryFrame, provider: Any) -> ProgressReading | None:
    """Project the car onto the reference line, or ``None`` if that is not possible."""
    geometry = getattr(provider, "geometry", None)
    length_m = getattr(geometry, "length_m", None)
    if not length_m or length_m <= 0.0:
        return None
    try:
        projection = provider.projection_for(frame)
    except Exception:  # noqa: BLE001 - a measurement must not break the control loop
        _log.debug("Projection failed; falling back to m_lapDistance", exc_info=True)
        return None
    if projection is None:
        return None
    s_m = float(projection.s_m) % float(length_m)
    return ProgressReading(
        available=True,
        source=PROGRESS_SOURCE_GEOMETRY,
        s_m=s_m,
        fraction=s_m / float(length_m),
        length_m=float(length_m),
        distance_to_line_m=_finite(projection.distance_to_line_m),
        lateral_offset_m=_finite(projection.lateral_offset_m),
        heading_error_rad=_finite(projection.heading_error_rad),
    )


def _from_telemetry(frame: TelemetryFrame) -> ProgressReading:
    """Use ``m_lapDistance``, the field the game maintains, with no geometry required."""
    length_m = _finite(getattr(frame, "track_length_m", 0.0)) or 0.0
    if length_m <= 0.0:
        # No track length means no scale, and an unbounded fraction cannot be compared
        # against a sector boundary or a checkpoint. Reporting "unavailable" keeps the
        # caller from dividing by zero and pretending the answer was 0%.
        return unavailable()
    s_m = _finite(getattr(frame, "lap_distance_m", 0.0))
    # Documented as negative until the start line is first crossed, i.e. the formation
    # and out-lap, so the same wrap the geometry path uses makes the two comparable.
    s_m = s_m % length_m
    return ProgressReading(
        available=True,
        source=PROGRESS_SOURCE_TELEMETRY,
        s_m=s_m,
        fraction=s_m / length_m,
        length_m=length_m,
        distance_to_line_m=None,
        lateral_offset_m=None,
        heading_error_rad=None,
    )


def _finite(value: Any) -> float | None:
    """Coerce a possibly-missing measurement to a finite float, or ``None``."""
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number == number and number not in (float("inf"), float("-inf")) else None
