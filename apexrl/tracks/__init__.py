"""Track reference geometry.

The UDP stream says where the car is but not where the track is. This package turns a
driven lap into a reference line that observations, rewards and geometry-aware control
can be expressed against.

A circuit is two files in ``config/tracks/``: a small YAML definition and the reference
line's JSON. Recording a new circuit is one call, which writes both::

    recorder = LapRecorder(track_length_m=session.m_trackLength, name="imola")
    ...
    result = recorder.offer(frame)
    if result and result.ok:
        save_track_definition(result.geometry)

Reading one back, and wiring it into telemetry so every frame carries the curvature of the
line the car is actually on::

    from apexrl.telemetry.f1_2021.adapter import F1_2021Adapter
    from apexrl.tracks import load_track_context, attach_to_adapter

    context = load_track_context()          # uses track.default from config
    adapter = attach_to_adapter(F1_2021Adapter(), context.provider)

The provider returns ``None`` for a car off the reference line rather than inventing a
curvature for it, and that ``None`` reaches the frame, so a straight and a trip through
the gravel stay distinguishable downstream.

Nothing here needs the game: :meth:`TrackGeometry.stadium_loop` builds an analytically
known circuit, which is what the tests measure recovered curvature against.
"""

from __future__ import annotations

from apexrl.tracks.factory import (
    TrackContext,
    TrackSettings,
    attach_to_adapter,
    load_track_context,
    make_recorder,
    save_recording,
    track_settings,
)
from apexrl.tracks.geometry import (
    GEOMETRY_FORMAT_VERSION,
    MAX_PLAUSIBLE_CURVATURE,
    GeometryError,
    TrackGeometry,
    TrackProjection,
    wrap_angle,
)
from apexrl.tracks.loader import (
    TRACK_DEFINITION_VERSION,
    TrackDefinition,
    TrackDefinitionError,
    definitions_dir,
    list_tracks,
    load_track_definition,
    load_track_geometry,
    resolve_track_name,
    save_track_definition,
)
from apexrl.tracks.provider import (
    DEFAULT_MAX_DISTANCE_M,
    CurvatureProvider,
    make_curvature_provider,
)
from apexrl.tracks.recorder import (
    LAP_CLOSURE_TOLERANCE_M,
    MAX_STEP_DISTANCE_M,
    MIN_LAP_COMPLETENESS,
    LapBuildResult,
    LapRecorder,
    LapRejection,
)

__all__ = [
    "DEFAULT_MAX_DISTANCE_M",
    "GEOMETRY_FORMAT_VERSION",
    "LAP_CLOSURE_TOLERANCE_M",
    "MAX_PLAUSIBLE_CURVATURE",
    "MAX_STEP_DISTANCE_M",
    "MIN_LAP_COMPLETENESS",
    "TRACK_DEFINITION_VERSION",
    "CurvatureProvider",
    "GeometryError",
    "LapBuildResult",
    "LapRecorder",
    "LapRejection",
    "TrackContext",
    "TrackDefinition",
    "TrackDefinitionError",
    "TrackGeometry",
    "TrackProjection",
    "TrackSettings",
    "attach_to_adapter",
    "definitions_dir",
    "list_tracks",
    "load_track_context",
    "load_track_definition",
    "load_track_geometry",
    "make_curvature_provider",
    "make_recorder",
    "resolve_track_name",
    "save_recording",
    "save_track_definition",
    "track_settings",
    "wrap_angle",
]
