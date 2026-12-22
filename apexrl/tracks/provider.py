"""Turning a reference line into the curvature signal the rest of the project consumes.

The adapter asks a curvature provider for ``(x, y, z)`` on every motion packet, so the
provider is on the hot path: it is called at telemetry rate for the whole of a session and
its result lands directly in the observation vector. Two properties matter and are easy to
get wrong.

It must not lie off track. A car in the pit lane, in the gravel or airborne is nowhere
near the reference line, and the curvature of the line it is *nearest* says nothing about
the car. Returning a plausible number there would let a reward term or a controller act on
a fiction, so a car beyond a configured distance gets ``None`` instead.

It must not fail. A provider that raises inside the telemetry path would take down frame
fusion, so every failure degrades to ``None`` and is logged rather than propagated.
"""

from __future__ import annotations

import math
from typing import Callable

from apexrl.telemetry.base import TelemetryFrame
from apexrl.tracks.geometry import TrackGeometry
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

#: Beyond this distance from the reference line a position is not considered to be on the
#: circuit at all. F1 2021 track limits are roughly 12-15 m wide, so a car 25 m off the
#: reference line is in the gravel, on a kerb run-off, or somewhere the line says nothing
#: useful about.
DEFAULT_MAX_DISTANCE_M = 25.0


class CurvatureProvider:
    """Callable that answers "how curved is the reference line at this position?".

    Args:
        geometry: The reference line to measure against.
        max_distance_m: Positions further than this from the line return ``None``. Raise it
            if the circuit's run-off genuinely extends that far; lower it to be stricter
            about what counts as on track.
        clamp_to_max_distance: Clamp the reported curvature magnitude at ``1/max_distance``
            instead of returning ``None`` off the line. This keeps the observation vector a
            fixed size, at the cost of reporting a straight whenever the car is off it,
            which is usually the wrong thing to tell a policy. Prefer the default.

    Usage:
        provider = CurvatureProvider(geometry)
        adapter = F1_2021Adapter(curvature_provider=provider)
    """

    def __init__(
        self,
        geometry: TrackGeometry,
        *,
        max_distance_m: float = DEFAULT_MAX_DISTANCE_M,
        clamp_to_max_distance: bool = False,
    ) -> None:
        if max_distance_m <= 0.0:
            raise ValueError(f"max_distance_m must be positive, got {max_distance_m}")
        self.geometry = geometry
        self.max_distance_m = float(max_distance_m)
        self.clamp_to_max_distance = bool(clamp_to_max_distance)
        #: Calls that returned a curvature, and calls that found the car off the line.
        self.on_line_calls = 0
        self.off_line_calls = 0
        self.failures = 0

    def __call__(self, x: float, y: float, z: float = 0.0) -> float | None:
        """Curvature of the reference line at ``(x, y, z)``, or ``None`` if off the line."""
        if not (math.isfinite(x) and math.isfinite(y) and math.isfinite(z)):
            # Checked before projection on purpose. A NaN or infinite position makes every
            # distance comparison false, so the spatial index would return no candidates
            # and the failure would be reported as a missing reference line rather than as
            # the broken input it is. It arrives from a corrupted game state, not from a
            # car, so it is counted as a failure and never as an on- or off-line reading.
            self.failures += 1
            _log.debug("Curvature provider got a non-finite position: (%s, %s, %s)", x, y, z)
            return None
        try:
            projection = self.geometry.project(x, y, z)
        except Exception:  # noqa: BLE001 - never let measurement break telemetry fusion
            self.failures += 1
            _log.debug("Curvature provider failed for (%s, %s, %s)", x, y, z, exc_info=True)
            return None
        if projection.distance_to_line_m > self.max_distance_m:
            self.off_line_calls += 1
            if self.clamp_to_max_distance:
                return 0.0
            return None
        self.on_line_calls += 1
        return projection.curvature

    def curvature_at_s(self, s_m: float) -> float:
        """Curvature at a point on the lap by arc length, for progress-based features."""
        return self.geometry.sample_at_s(s_m).curvature

    def max_curvature_within(
        self, s_m: float, lookahead_m: float, step_m: float = 2.0
    ) -> float:
        """Worst signed curvature in ``[s_m, s_m + lookahead_m]``.

        Sampled on a grid rather than by calling :meth:`TrackGeometry.max_curvature`, so
        that a custom ``step_m`` can trade cost against the risk of missing a short,
        sharp corner between samples.
        """
        if lookahead_m <= 0.0:
            return self.curvature_at_s(s_m)
        if step_m <= 0.0:
            return self.geometry.max_curvature(s_m, lookahead_m=lookahead_m)
        steps = max(1, int(math.ceil(lookahead_m / step_m)))
        worst = 0.0
        for i in range(steps + 1):
            s = s_m + lookahead_m * i / steps
            value = self.geometry.sample_at_s(s).curvature
            # Signed: the most severe corner ahead, preserving which way it turns.
            if abs(value) > abs(worst):
                worst = value
        return worst

    def projection_for(self, frame: TelemetryFrame):
        """Full projection of a telemetry frame, for observation building.

        The frame's yaw is passed through, because heading error is one of the observations
        a policy needs and it is the only thing that can fill it: this class is the only
        place the car's heading and the line's heading meet.
        """
        if not frame.valid or len(frame.world_position) != 3:
            return None
        if not all(math.isfinite(v) for v in frame.world_position):
            self.failures += 1
            return None
        try:
            return self.geometry.project(*frame.world_position, car_yaw=frame.yaw_rad)
        except Exception:  # noqa: BLE001 - same reason as __call__
            self.failures += 1
            return None

    def stats(self) -> dict[str, int]:
        """Call counters, for a log line or a health check."""
        return {
            "on_line": self.on_line_calls,
            "off_line": self.off_line_calls,
            "failures": self.failures,
        }

    def __repr__(self) -> str:  # pragma: no cover - debug helper
        return (
            f"CurvatureProvider(track={self.geometry.name!r}, "
            f"max_distance_m={self.max_distance_m})"
        )


def make_curvature_provider(
    geometry: TrackGeometry,
    *,
    max_distance_m: float = DEFAULT_MAX_DISTANCE_M,
    clamp_to_max_distance: bool = False,
) -> CurvatureProvider:
    """Build a :class:`CurvatureProvider`.

    The return type is the class, not a bare callable. The class *is* callable for
    backward compatibility, but it also exposes :meth:`CurvatureProvider.projection_for`
    and :meth:`CurvatureProvider.curvature_at_s`, which observation building needs and
    which a ``Callable`` annotation would hide from both a type checker and a reader.
    """
    return CurvatureProvider(
        geometry,
        max_distance_m=max_distance_m,
        clamp_to_max_distance=clamp_to_max_distance,
    )
