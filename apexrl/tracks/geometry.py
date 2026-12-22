"""Reference-line geometry for F1 2021 tracks.

Why this module exists
----------------------
Telemetry tells you where the car is and how fast, but not where the track *is*. An
observation space needs distance-along-lap, lateral offset from a reference line, and
the curvature of the corner the car is approaching. None of that is in the UDP stream.

The reference line is built by recording one clean driven lap and treating the driven
path as the reference. That is deliberate: the driven line is the *racing line*, which
is the path a policy is trying to follow, so its curvature is the curvature that
matters. It is not the geometric centre of the track, so "lateral offset" here means
offset from the reference line, not from the centre of the tarmac.

Coordinate conventions
----------------------
F1's world frame is right-handed with ``+X`` forward, ``+Y`` to the driver's left and
``+Z`` up. This module works in the ``X/Y`` plane and follows that frame:

* ``lateral_offset_m`` is **positive to the left** of the direction of travel, which
  matches the game's ``+Y`` axis. A policy therefore sees positive when the car is on
  the left-hand side of the reference line.
* Curvature is **positive for a left-hand turn** and is in ``1/m``.

No NumPy is used here on purpose: the rest of :mod:`apexrl` is dependency-free, a
track is only a few thousand samples, and the arithmetic involved is simple enough that
a pure-Python implementation stays verifiable against an analytically known track.
"""

from __future__ import annotations

import json
import math
import time
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

#: Schema version written into saved geometry so future readers can migrate.
GEOMETRY_FORMAT_VERSION = 1

#: Curvature magnitudes at or above this are treated as a wall or a spin.
MAX_PLAUSIBLE_CURVATURE = 0.05  # 1/m, i.e. a 20 m radius corner

#: Fraction of the total height change tolerated across a candidate closed loop before
#: the samples are assumed to have jumped between track levels (teleport, pit entry).
MAX_ELEVATION_JUMP_M = 5.0

#: A circle fitted to a window spanning a few metres cannot resolve a radius beyond this,
#: so a larger fitted radius is reported as a straight section, not as a tiny curvature.
_MAX_RESOLVABLE_RADIUS_M = 2000.0

#: Default window for the per-sample least-squares circle fit, in samples. Set wide
#: because a symmetric window centred inside an arc still fits that arc exactly, so a
#: wide window buys noise rejection for free. 15 suits 1 m spacing.
_FIT_WINDOW_SAMPLES = 15


class GeometryError(ValueError):
    """Raised when samples cannot form a usable reference line."""


@dataclass(frozen=True)
class TrackProjection:
    """Where a world position sits relative to the reference line.

    Attributes:
        s_m: Arc length along the reference line, wrapped to ``[0, length_m)``.
        lateral_offset_m: Signed distance from the line, positive to the left.
        heading_rad: Heading of the reference line at ``s_m``, radians.
        heading_error_rad: ``car_yaw - heading_rad`` wrapped to ``[-pi, pi]``.
            ``None`` when no car yaw was supplied.
        curvature: Signed curvature of the reference line at ``s_m``, in ``1/m``.
        distance_to_line_m: Unsigned distance to the nearest point on the line. Use this
            rather than ``lateral_offset_m`` to detect being off the track entirely.
        index: Index of the reference sample nearest the query position.
    """

    s_m: float
    lateral_offset_m: float
    heading_rad: float
    heading_error_rad: float | None
    curvature: float
    distance_to_line_m: float
    index: int


def wrap_angle(angle: float) -> float:
    """Wrap an angle to ``[-pi, pi]``."""
    return (angle + math.pi) % (2.0 * math.pi) - math.pi


class _SpatialIndex:
    """Uniform grid over the reference samples, for nearest-point queries.

    The index is a *filter*, never the source of truth: a query first searches the
    query's own cell and its eight neighbours, and falls back to a full scan whenever
    the best hit is farther away than one cell. That keeps results identical to brute
    force while making the common case cheap.
    """

    __slots__ = ("_buckets", "_points", "_cell")

    def __init__(self, points: Sequence[tuple[float, float]], cell_size: float) -> None:
        self._points = points
        self._cell = max(1.0, float(cell_size))
        self._buckets: dict[tuple[int, int], list[int]] = defaultdict(list)
        for index, (x, y) in enumerate(points):
            self._buckets[(math.floor(x / self._cell), math.floor(y / self._cell))].append(index)

    def candidates(self, x: float, y: float) -> list[int]:
        """Indices worth testing for a query at ``(x, y)``.

        Returns every index when the neighbourhood search cannot be trusted, which is
        the signal to the caller that it must not restrict itself to this list.
        """
        cx = math.floor(x / self._cell)
        cy = math.floor(y / self._cell)
        near: list[int] = []
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                near.extend(self._buckets.get((cx + dx, cy + dy), ()))
        if not near:
            return list(range(len(self._points)))
        # If the closest neighbour is farther than a cell, a closer point may sit in an
        # unvisited cell, so the caller has to consider the whole line.
        best = min(
            (x - self._points[i][0]) ** 2 + (y - self._points[i][1]) ** 2 for i in near
        )
        if math.sqrt(best) > self._cell:
            return list(range(len(self._points)))
        return near


class TrackGeometry:
    """An arc-length parametrised reference line for one circuit.

    Build one with :meth:`from_points`, then query it with :meth:`project` or
    :meth:`curvature_at`. The reference line is treated as a closed loop, so lap
    distance wraps and the start/finish line is not a special case.

    Args:
        points: Uniformly resampled ``(x, y, z)`` samples around the loop.
        s_m: Arc length at each sample, starting at 0.
        headings: Tangent heading at each sample, radians.
        curvatures: Signed curvature at each sample, ``1/m``.
        name: Human-readable circuit name.
        game_track_id: ``m_trackId`` from the Session packet, when known.
        game_track_length_m: ``m_trackLength`` from the Session packet, when known.
        spacing_m: Arc length between samples.
        source: Where the samples came from, recorded for reproducibility.
    """

    __slots__ = (
        "_points",
        "_s",
        "_headings",
        "_curvatures",
        "_length_m",
        "_spacing_m",
        "_name",
        "_game_track_id",
        "_game_track_length_m",
        "_source",
        "_created_unix",
        "_index",
    )

    def __init__(
        self,
        points: Sequence[tuple[float, float, float]],
        s_m: Sequence[float],
        headings: Sequence[float],
        curvatures: Sequence[float],
        *,
        spacing_m: float,
        name: str = "unknown",
        game_track_id: int | None = None,
        game_track_length_m: float | None = None,
        source: str = "unknown",
        created_unix: float | None = None,
    ) -> None:
        count = len(points)
        if count < 8:
            raise GeometryError(
                f"A reference line needs at least 8 samples to have a curvature, got {count}"
            )
        if not (len(s_m) == len(headings) == len(curvatures) == count):
            raise GeometryError("points, s_m, headings and curvatures must be the same length")
        if spacing_m <= 0:
            raise GeometryError(f"spacing_m must be positive, got {spacing_m}")
        self._points = tuple((float(x), float(y), float(z)) for x, y, z in points)
        self._s = tuple(float(v) for v in s_m)
        self._headings = tuple(float(v) for v in headings)
        self._curvatures = tuple(float(v) for v in curvatures)
        self._spacing_m = float(spacing_m)
        self._length_m = float(self._s[-1]) + self._spacing_m
        self._name = name
        self._game_track_id = game_track_id
        self._game_track_length_m = (
            float(game_track_length_m) if game_track_length_m is not None else None
        )
        self._source = source
        self._created_unix = time.time() if created_unix is None else float(created_unix)
        self._index = _SpatialIndex([(p[0], p[1]) for p in self._points], self._spacing_m * 8.0)

    # ------------------------------------------------------------------ builders
    @classmethod
    def from_points(
        cls,
        points: Iterable[Sequence[float]],
        *,
        spacing_m: float = 1.0,
        smooth_positions: int = 5,
        smooth_line: int = 9,
        smooth_curvature: int = 9,
        curvature_window: int = _FIT_WINDOW_SAMPLES,
        name: str = "unknown",
        game_track_id: int | None = None,
        game_track_length_m: float | None = None,
        source: str = "unknown",
        closed: bool = True,
    ) -> "TrackGeometry":
        """Build a reference line from an ordered sequence of world positions.

        The input is treated as a path in recording order and is resampled to uniform
        ``spacing_m``; it does not need to be uniformly spaced already. Duplicate and
        near-duplicate consecutive points (a car sitting still, or a lap that starts and
        ends in the same place) are collapsed before resampling so that a stationary
        period cannot create a zero-length segment and a divide-by-zero curvature.

        Args:
            points: Ordered ``(x, y, z)`` or ``(x, y)`` world positions.
            spacing_m: Target arc length between output samples, metres.
            smooth_positions: Odd window for a moving average over each coordinate, in
                samples of the *input*. Use 1 to disable.
            smooth_line: Odd window for a moving average over the *resampled* line, in
                output samples. This is the one that matters for curvature quality: a
                driven line wanders within its own corridor, and curvature measured on a
                wandering line is spiky enough to reach the wall threshold on clean data.
                Measured on the analytic stadium with 0.3 m of wander, smoothing the
                resampled line cut curvature outliers from 445 to 9 samples; smoothing
                only the raw input cut them to 62. 1 disables it.
            smooth_curvature: Odd window, in output samples, for the curvature moving
                average applied after the circle fit. Use 1 to keep the raw fit.
            curvature_window: Odd window, in output samples, of the circle fit used for
                each curvature value. A wide window costs nothing on corner fidelity -
                a symmetric window centred inside an arc still fits that arc exactly,
                verified down to a 15 m radius - so this is set wide enough to reject
                wander.
            closed: Treat the path as a closed loop (a lap) rather than an open path.
            name: Circuit name for logs and saved files.
            game_track_id: ``m_trackId``, kept for cross-checking.
            game_track_length_m: ``m_trackLength``, kept for cross-checking.
            source: Provenance string recorded in saved geometry.

        Returns:
            The finished :class:`TrackGeometry`.

        Raises:
            GeometryError: If there is too little usable movement to describe a line.
        """
        raw = [(float(p[0]), float(p[1]), float(p[2]) if len(p) > 2 else 0.0) for p in points]
        cleaned = _dedupe(raw)
        if len(cleaned) < 8:
            raise GeometryError(
                f"Only {len(cleaned)} distinct positions in {len(raw)} samples; "
                "a reference line needs a driven lap with real movement"
            )
        if smooth_positions > 1:
            cleaned = _moving_average(cleaned, smooth_positions, closed=closed)
        resampled = _resample(cleaned, float(spacing_m), closed=closed)
        if len(resampled) < 8:
            raise GeometryError(
                f"Resampling at {spacing_m:.3f} m left only {len(resampled)} samples; "
                "use a coarser spacing_m"
            )
        if smooth_line > 1:
            resampled = _moving_average(resampled, int(smooth_line), closed=closed)
        headings = _headings_from_neighbours(resampled, closed=closed)
        curvatures = _signed_curvatures(
            resampled, closed=closed, window=int(curvature_window)
        )
        if smooth_curvature > 1:
            curvatures = _moving_average(curvatures, smooth_curvature, closed=closed)
        curvatures = [max(-MAX_PLAUSIBLE_CURVATURE, min(MAX_PLAUSIBLE_CURVATURE, k)) for k in curvatures]
        s_m = [i * float(spacing_m) for i in range(len(resampled))]
        return cls(
            resampled,
            s_m,
            headings,
            curvatures,
            spacing_m=float(spacing_m),
            name=name,
            game_track_id=game_track_id,
            game_track_length_m=game_track_length_m,
            source=source,
        )

    @classmethod
    def stadium_loop(
        cls,
        *,
        radius_m: float = 100.0,
        straight_m: float = 200.0,
        spacing_m: float = 1.0,
        name: str = "mock_stadium",
        game_track_id: int | None = None,
        game_track_length_m: float | None = None,
    ) -> "TrackGeometry":
        """Build a stadium loop: two straights joined by two semicircles.

        This is an analytically known circuit, which makes it the reference for
        verifying that :meth:`from_points` recovers curvature correctly. Curvature is
        exactly ``0`` on the straights and ``1 / radius_m`` on both arcs, so a test can
        assert a real numerical tolerance instead of comparing against itself.

        The loop is traversed as bottom straight (heading -X), left semicircle bulging
        toward -X, top straight (heading +X), right semicircle bulging toward +X, which
        closes exactly. Both arcs sweep with *decreasing* angle, which is what keeps the
        tangent continuous with the straights; sweeping the other way puts a 180 degree
        cusp at each junction.

        Driving this loop is a clockwise lap, so both arcs come out negative, matching
        "negative curvature is a right-hand turn". Driving the same circuit the other way
        flips every sign, which is why consumers must not assume a sign for a real track.
        """
        if radius_m <= 0 or straight_m <= 0:
            raise GeometryError("radius_m and straight_m must be positive")
        half = straight_m / 2.0
        steps = max(8, int(math.ceil((math.pi * radius_m) / spacing_m)))
        straight_steps = max(2, int(round(straight_m / spacing_m)))
        points: list[tuple[float, float, float]] = []

        # Bottom straight: from (+half, -radius) to (-half, -radius), heading -X.
        for i in range(straight_steps):
            t = i / straight_steps
            points.append((half - straight_m * t, -radius_m, 0.0))

        # Left semicircle centred on (-half, 0), sweeping -pi/2 -> -3pi/2 through -X.
        for i in range(steps + 1):
            angle = -math.pi / 2.0 - math.pi * i / steps
            points.append((-half + radius_m * math.cos(angle), radius_m * math.sin(angle), 0.0))

        # Top straight: from (-half, +radius) to (+half, +radius), heading +X.
        for i in range(straight_steps):
            t = i / straight_steps
            points.append((-half + straight_m * t, radius_m, 0.0))

        # Right semicircle centred on (+half, 0), sweeping +pi/2 -> -pi/2 through +X.
        for i in range(steps + 1):
            angle = math.pi / 2.0 - math.pi * i / steps
            points.append((half + radius_m * math.cos(angle), radius_m * math.sin(angle), 0.0))

        return cls.from_points(
            points,
            spacing_m=spacing_m,
            # The generator is exact, so leave the geometry alone and smooth only the
            # curvature estimate, which is a measurement rather than known data.
            smooth_positions=1,
            smooth_line=1,
            curvature_window=15,
            smooth_curvature=9,
            name=name,
            game_track_id=game_track_id,
            game_track_length_m=game_track_length_m,
            source="analytic",
        )

    # ------------------------------------------------------------------ queries
    @property
    def name(self) -> str:
        return self._name

    @property
    def length_m(self) -> float:
        """Total length of the reference line around one lap, metres."""
        return self._length_m

    @property
    def num_samples(self) -> int:
        return len(self._points)

    @property
    def spacing_m(self) -> float:
        """Arc length between consecutive samples, metres."""
        return self._spacing_m

    @property
    def game_track_id(self) -> int | None:
        return self._game_track_id

    @property
    def game_track_length_m(self) -> float | None:
        return self._game_track_length_m

    @property
    def source(self) -> str:
        return self._source

    @property
    def points(self) -> tuple[tuple[float, float, float], ...]:
        """Reference samples in arc-length order."""
        return self._points

    @property
    def curvatures(self) -> tuple[float, ...]:
        """Signed curvature at each sample, ``1/m``."""
        return self._curvatures

    def length_discrepancy_m(self) -> float | None:
        """Difference between the measured lap length and the game's ``m_trackLength``.

        A driven line is longer than the centre line, so a small positive value is
        expected and healthy. A large negative value means the recorded lap was
        truncated, which silently breaks every ``lap_percentage`` derived from it.
        """
        if self._game_track_length_m is None or self._game_track_length_m <= 0:
            return None
        return self._length_m - self._game_track_length_m

    def sample_at_s(self, s_m: float) -> TrackProjection:
        """Interpolate the reference line at arc length ``s_m``, with zero offset."""
        s = s_m % self._length_m
        position = s / self._spacing_m
        index = int(position) % len(self._points)
        nxt = (index + 1) % len(self._points)
        frac = position - int(position)
        heading = _lerp_angle(self._headings[index], self._headings[nxt], frac)
        curvature = self._curvatures[index] * (1.0 - frac) + self._curvatures[nxt] * frac
        return TrackProjection(
            s_m=s,
            lateral_offset_m=0.0,
            heading_rad=heading,
            heading_error_rad=None,
            curvature=curvature,
            distance_to_line_m=0.0,
            index=index,
        )

    def position_at_s(self, s_m: float) -> tuple[float, float, float]:
        """Reference-line world position at arc length ``s_m``, metres.

        Paired with :meth:`sample_at_s`: that gives the line's heading and curvature at a
        point on the lap, this gives the point itself. Observation building needs both, and
        a caller that wanted a world position should not have to reconstruct the sample
        interpolation to get it.
        """
        s = s_m % self._length_m
        position = s / self._spacing_m
        index = int(position) % len(self._points)
        nxt = (index + 1) % len(self._points)
        frac = position - int(position)
        a = self._points[index]
        b = self._points[nxt]
        return (
            a[0] + (b[0] - a[0]) * frac,
            a[1] + (b[1] - a[1]) * frac,
            a[2] + (b[2] - a[2]) * frac,
        )

    def project(self, x: float, y: float, z: float = 0.0, car_yaw: float | None = None) -> TrackProjection:
        """Locate a world position on the reference line.

        Args:
            x: World ``X``, metres.
            y: World ``Y``, metres.
            z: World ``Z``, metres. Unused for projection but kept so callers can pass
                a position tuple straight through; elevation is not used to distinguish
                a car on an elevated track section from one on the ground below.
            car_yaw: Optional car yaw in radians, used to fill ``heading_error_rad``.

        Returns:
            The nearest point on the reference line with signed lateral offset.
        """
        del z  # Projection is planar; see the docstring note.
        candidates = self._index.candidates(x, y)
        best_index = -1
        best_d2 = math.inf
        for index in candidates:
            px, py, _pz = self._points[index]
            d2 = (x - px) ** 2 + (y - py) ** 2
            if d2 < best_d2:
                best_d2 = d2
                best_index = index
        if best_index < 0:  # pragma: no cover - a reference line is never empty
            raise GeometryError("reference line has no samples")

        # Refine onto the two segments that bracket the nearest sample, wrapping at the
        # start/finish line so a projection there does not jump to the wrong side.
        count = len(self._points)
        prev_index = (best_index - 1) % count
        next_index = (best_index + 1) % count
        best = min(
            _project_on_segment(x, y, self._points[prev_index], self._points[best_index], self._s[prev_index], self._spacing_m, prev_index),
            _project_on_segment(x, y, self._points[best_index], self._points[next_index], self._s[best_index], self._spacing_m, best_index),
            key=lambda p: p[4],
        )
        s_m, lateral, heading, distance, index = best
        s_wrapped = s_m % self._length_m
        curvature = self._curvature_by_s(s_m)
        heading_error = None if car_yaw is None else wrap_angle(car_yaw - heading)
        return TrackProjection(
            s_m=s_wrapped,
            lateral_offset_m=lateral,
            heading_rad=heading,
            heading_error_rad=heading_error,
            curvature=curvature,
            distance_to_line_m=distance,
            index=index,
        )

    def curvature_at(self, x: float, y: float, z: float = 0.0) -> float:
        """Signed curvature of the reference line nearest ``(x, y, z)``.

        This signature matches the ``curvature_provider`` callable that
        :class:`~apexrl.telemetry.f1_2021.adapter.F1_2021Adapter` accepts, so a
        ``TrackGeometry`` instance can be handed to the adapter directly.
        """
        return self.project(x, y, z).curvature

    def curvature_profile(self, s_m: float, lookaheads_m: Sequence[float]) -> list[float]:
        """Curvature at ``lookaheads_m`` ahead of ``s_m``, in the order given.

        This is the observation a policy actually wants: the curvature of the corner it
        is about to reach, not the one it is in.
        """
        return [self.sample_at_s(s_m + float(d)).curvature for d in lookaheads_m]

    def max_curvature(self, s_m: float, lookahead_m: float) -> float:
        """Signed curvature of the tightest corner within ``lookahead_m`` ahead of ``s_m``.

        Comparing magnitudes rather than picking a maximum by value means a right-hand
        corner correctly reports as a large negative number, so a caller can tell a
        policy to brake for either direction.
        """
        if lookahead_m <= 0:
            raise GeometryError("lookahead_m must be positive")
        steps = max(1, int(math.ceil(lookahead_m / self._spacing_m)))
        best = 0.0
        for offset in range(steps + 1):
            k = self.sample_at_s(s_m + offset * self._spacing_m).curvature
            if abs(k) > abs(best):
                best = k
        return best

    def _curvature_by_s(self, s_m: float) -> float:
        """Linear curvature interpolation between the samples bracketing ``s_m``."""
        count = len(self._curvatures)
        position = (s_m % self._length_m) / self._spacing_m
        base = int(position) % count
        frac = position - int(position)
        nxt = (base + 1) % count
        return self._curvatures[base] * (1.0 - frac) + self._curvatures[nxt] * frac

    # -------------------------------------------------------------- persistence
    def to_dict(self) -> dict[str, Any]:
        """Serialise to plain JSON-compatible types."""
        return {
            "format_version": GEOMETRY_FORMAT_VERSION,
            "name": self._name,
            "source": self._source,
            "created_unix": self._created_unix,
            "spacing_m": self._spacing_m,
            "length_m": self._length_m,
            "num_samples": len(self._points),
            "game_track_id": self._game_track_id,
            "game_track_length_m": self._game_track_length_m,
            "points": [list(p) for p in self._points],
            "curvatures": list(self._curvatures),
        }

    @classmethod
    def from_dict(cls, payload: Mapping[str, Any]) -> "TrackGeometry":
        """Rebuild from :meth:`to_dict` output.

        Headings and arc lengths are recomputed from the stored points rather than
        stored separately, so a hand-edited file stays internally consistent.
        """
        version = int(payload.get("format_version", 0))
        if version != GEOMETRY_FORMAT_VERSION:
            raise GeometryError(
                f"Unsupported geometry format version {version}, expected {GEOMETRY_FORMAT_VERSION}"
            )
        points = [tuple(float(v) for v in p) for p in payload["points"]]
        spacing = float(payload["spacing_m"])
        headings = _headings_from_neighbours(points, closed=True)
        curvatures = [float(k) for k in payload["curvatures"]]
        if len(curvatures) != len(points):
            raise GeometryError(
                f"Saved geometry has {len(points)} points but {len(curvatures)} curvatures"
            )
        s_m = [i * spacing for i in range(len(points))]
        return cls(
            points,
            s_m,
            headings,
            curvatures,
            spacing_m=spacing,
            name=str(payload.get("name", "unknown")),
            game_track_id=payload.get("game_track_id"),
            game_track_length_m=payload.get("game_track_length_m"),
            source=str(payload.get("source", "unknown")),
            created_unix=payload.get("created_unix"),
        )

    def save(self, path: str | Path) -> Path:
        """Write the geometry to ``path`` as JSON and return the resolved path."""
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(self.to_dict()), encoding="utf-8")
        _log.info(
            "Saved track geometry '%s' (%d samples, %.1f m) to %s",
            self._name,
            len(self._points),
            self._length_m,
            target,
        )
        return target

    @classmethod
    def load(cls, path: str | Path) -> "TrackGeometry":
        """Read geometry previously written by :meth:`save`.

        A truncated or hand-edited file raises :class:`GeometryError` naming the file,
        not a raw :class:`json.JSONDecodeError`, so a caller loading from a configured
        path can report the problem in terms of the circuit rather than in terms of
        JSON internals.
        """
        source = Path(path)
        if not source.is_file():
            raise GeometryError(f"No saved geometry at {source}")
        try:
            payload = json.loads(source.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise GeometryError(
                f"Saved geometry at {source} is not valid JSON: {exc}"
            ) from exc
        except OSError as exc:
            raise GeometryError(f"Could not read saved geometry at {source}: {exc}") from exc
        if not isinstance(payload, Mapping):
            raise GeometryError(
                f"Saved geometry at {source} must be a JSON object, "
                f"got {type(payload).__name__}"
            )
        return cls.from_dict(payload)

    def describe(self) -> str:
        discrepancy = self.length_discrepancy_m()
        extra = "" if discrepancy is None else f", vs game {discrepancy:+.0f} m"
        return (
            f"TrackGeometry({self._name}, {self.num_samples} samples @ {self._spacing_m:.2f} m, "
            f"{self._length_m:.0f} m{extra}, source={self._source})"
        )


# --------------------------------------------------------------------------- #
# Numeric helpers
# --------------------------------------------------------------------------- #


def _lerp_angle(a: float, b: float, frac: float) -> float:
    """Interpolate between two angles the short way round."""
    return a + wrap_angle(b - a) * frac


def _dedupe(points: Sequence[tuple[float, float, float]]) -> list[tuple[float, float, float]]:
    """Drop consecutive samples closer together than ``_MIN_SAMPLE_SPACING_M``.

    A parked car, a stationary launch, and the seam where a lap's final sample repeats
    its first all produce coincident points. Left in place they would create
    zero-length segments, and curvature is undefined there.
    """
    if not points:
        return []
    result = [points[0]]
    for point in points[1:]:
        px, py, pz = result[-1]
        if math.dist((px, py, pz), point) >= _MIN_SAMPLE_SPACING_M:
            result.append(point)
    return result


#: Samples closer together than this are treated as the same position.
_MIN_SAMPLE_SPACING_M = 0.05


def _moving_average(values: Sequence[Any], window: int, closed: bool) -> list[Any]:
    """Moving average over a circular (closed) or truncated (open) window.

    Curvature from a handful of nearby points is very sensitive to telemetry noise, and a
    lightly jittery position trace produces curvature spikes that would dominate any reward
    term using it. A moving average is used rather than a fitted spline because it cannot
    overshoot at a hairpin, which a smoothing spline can.

    On an *open* path the two endpoints are passed through untouched. Averaging over a
    truncated window at the boundary shifts the endpoint to the middle of that window and
    averaging over clamped indices shifts it part of the way; either way the path silently
    loses length - a 495 m straight came out 485 m - and every length derived from it,
    along with every lap-time and progress feature, would be wrong. There is no wraparound
    on an open path to smooth across, so the endpoints are simply left alone.
    """
    if window <= 1 or len(values) < 3:
        return list(values)
    if window % 2 == 0:
        window += 1
    half = window // 2
    count = len(values)
    result: list[Any] = []
    for i in range(count):
        if closed:
            indices = [(i + offset) % count for offset in range(-half, half + 1)]
        elif i == 0 or i == count - 1:
            result.append(values[i])
            continue
        else:
            indices = [j for j in range(i - half, i + half + 1) if 0 <= j < count]
        divisor = len(indices)
        if isinstance(values[0], tuple):
            accumulator = [0.0, 0.0, 0.0]
            for j in indices:
                sample = values[j]
                for axis in range(3):
                    accumulator[axis] += sample[axis]
            result.append(tuple(a / divisor for a in accumulator))
        else:
            result.append(sum(values[j] for j in indices) / divisor)
    return result


def _resample(
    points: Sequence[tuple[float, float, float]], spacing_m: float, closed: bool
) -> list[tuple[float, float, float]]:
    """Resample a path to uniform ``spacing_m`` arc length.

    Uniform spacing is what makes curvature and nearest-point lookup well conditioned:
    it means sample index times spacing *is* arc length, so no cumulative distance
    table has to be searched at query time.
    """
    if len(points) < 2:
        raise GeometryError("need at least two points to resample")
    segments: list[tuple[tuple[float, float, float], tuple[float, float, float], float]] = []
    for start, end in zip(points, points[1:]):
        segments.append((start, end, math.dist(start, end)))
    if closed:
        segments.append((points[-1], points[0], math.dist(points[-1], points[0])))

    out: list[tuple[float, float, float]] = []
    target = 0.0
    cumulative = 0.0
    for start, end, seg_len in segments:
        if seg_len <= 0.0:
            continue
        while target < cumulative + seg_len:
            frac = (target - cumulative) / seg_len
            out.append(
                (
                    start[0] + (end[0] - start[0]) * frac,
                    start[1] + (end[1] - start[1]) * frac,
                    start[2] + (end[2] - start[2]) * frac,
                )
            )
            target += spacing_m
        cumulative += seg_len

    if closed and len(out) > 1 and math.dist(out[-1], out[0]) < spacing_m * 0.5:
        # A trailing sample sitting on top of the first would create a zero-length
        # closing segment, and the loop already closes via wraparound.
        out.pop()
    return out


def _headings_from_neighbours(
    points: Sequence[tuple[float, float, float]], closed: bool
) -> list[float]:
    """Tangent heading at each sample, from its neighbours."""
    count = len(points)
    headings: list[float] = []
    for i in range(count):
        if closed:
            before = points[(i - 1) % count]
            after = points[(i + 1) % count]
        else:
            before = points[max(0, i - 1)]
            after = points[min(count - 1, i + 1)]
        dx = after[0] - before[0]
        dy = after[1] - before[1]
        headings.append(math.atan2(dy, dx) if (dx or dy) else 0.0)
    return headings


def _signed_curvatures(
    points: Sequence[tuple[float, float, float]], closed: bool, window: int = 9
) -> list[float]:
    """Signed curvature at each sample from a least-squares circle fit.

    A circle is fitted to the samples in a window centred on each point and the
    curvature is ``1/R``. Fitting rather than using the three-point Menger formula is
    what makes this usable on a real circuit: three points straddling a straight-to-
    corner transition lie on a circle much tighter than the corner, which reported
    roughly half the true curvature at every junction - exactly where a policy most
    needs an accurate number. A window fit averages that transition instead of
    amplifying it.

    The sign comes from the direction of turn, taken from the cross product of the
    window's endpoints, so a left-hand corner is positive and a right-hand corner
    negative, matching :func:`wrap_angle`'s frame.
    """
    count = len(points)
    if window % 2 == 0:
        window += 1
    half = window // 2
    curvatures: list[float] = []
    for i in range(count):
        if closed:
            indices = [(i + offset) % count for offset in range(-half, half + 1)]
        else:
            indices = [j for j in range(i - half, i + half + 1) if 0 <= j < count]
        window_points = [points[j] for j in indices]
        radius = _fit_circle_radius(window_points)
        if radius is None or radius <= 0.0 or not math.isfinite(radius):
            curvatures.append(0.0)
            continue
        curvature = 1.0 / radius
        if _window_turns_right(window_points):
            curvature = -curvature
        curvatures.append(curvature)
    return curvatures


def _fit_circle_radius(points: Sequence[tuple[float, float, float]]) -> float | None:
    """Least-squares circle radius through ``points`` (Kasa's algebraic fit).

    Minimising ``sum (x^2 + y^2 + D x + E y + F)^2`` over a circle
    ``(x + D/2)^2 + (y + E/2)^2 = R^2`` is linear in ``D``, ``E`` and ``F``, so the
    radius comes from solving the normal equations directly.

    The samples are centred on their mean first. That is not cosmetic: it makes
    ``sum x`` and ``sum y`` vanish, which drops the ``D`` and ``E`` terms out of the
    ``F`` equation and leaves a 2x2 solve for ``D`` and ``E`` with ``F = -mean(x^2+y^2)``.
    Solving the raw, uncentred moments instead is badly conditioned at real track
    coordinates, and returned radii of 39 m and 194 m for a true 100 m corner.

    Returns ``None`` when the samples are collinear, where the circle is genuinely
    undefined and the correct answer is zero curvature.
    """
    n = len(points)
    if n < 3:
        return None
    mean_x = sum(p[0] for p in points) / n
    mean_y = sum(p[1] for p in points) / n

    sxx = syy = sxy = 0.0
    gx = gy = sz = 0.0
    for px, py, _pz in points:
        x = px - mean_x
        y = py - mean_y
        z = x * x + y * y
        sxx += x * x
        syy += y * y
        sxy += x * y
        gx += x * z
        gy += y * z
        sz += z
    sxx /= n
    syy /= n
    sxy /= n
    gx /= n
    gy /= n

    # Collinear window: the normal equations are singular and any radius would be an
    # artefact of rounding, so report a straight section instead.
    determinant = sxx * syy - sxy * sxy
    scale = sxx + syy
    if scale < 1e-9 or determinant <= 1e-9 * scale * scale:
        return None

    d_coef = -(gx * syy - gy * sxy) / determinant
    e_coef = -(gy * sxx - gx * sxy) / determinant
    radius_sq = 0.25 * (d_coef * d_coef + e_coef * e_coef) + sz / n
    if radius_sq <= 0.0 or not math.isfinite(radius_sq):
        return None
    radius = math.sqrt(radius_sq)
    # A window this narrow cannot resolve a radius beyond the cap; a larger "radius" is
    # the fit failing to see any curvature, which is a straight, not a huge circle.
    if radius > _MAX_RESOLVABLE_RADIUS_M:
        return None
    return radius


def _window_turns_right(points: Sequence[tuple[float, float, float]]) -> bool:
    """Whether the window's path bends to the right, i.e. clockwise in the X/Y frame."""
    if len(points) < 3:
        return False
    a = points[0]
    b = points[len(points) // 2]
    c = points[-1]
    cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    return cross < 0.0


def _project_on_segment(
    x: float,
    y: float,
    a: tuple[float, float, float],
    b: tuple[float, float, float],
    s_a: float,
    spacing_m: float,
    index: int,
) -> tuple[float, float, float, float, int]:
    """Project ``(x, y)`` onto segment ``a -> b``.

    Returns ``(s_m, lateral_offset_m, heading_rad, distance_m, index)``. The lateral
    offset is positive to the left, using the left normal of the segment direction.
    """
    ax, ay, _az = a
    bx, by, _bz = b
    dx = bx - ax
    dy = by - ay
    seg_len = math.hypot(dx, dy)
    if seg_len < 1e-9:
        return s_a, 0.0, 0.0, math.hypot(x - ax, y - ay), index
    ux = dx / seg_len
    uy = dy / seg_len
    along = (x - ax) * ux + (y - ay) * uy
    along = max(0.0, min(seg_len, along))
    closest_x = ax + ux * along
    closest_y = ay + uy * along
    # Left normal of (ux, uy) in a right-handed X/Y frame is (-uy, ux).
    lateral = (x - closest_x) * (-uy) + (y - closest_y) * ux
    distance = math.hypot(x - closest_x, y - closest_y)
    return s_a + along, lateral, math.atan2(uy, ux), distance, index
