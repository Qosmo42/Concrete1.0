"""Building a ready-to-use circuit from configuration.

This is where the configuration files stop being documentation and start being
behaviour. ``config/f1_2021.yaml`` names the circuit, the reference spacing, how far off
the line a car may be, and how strict the lap recorder should be; this module turns those
numbers into a loaded reference line, a curvature provider and a recorder, and hands them
to the telemetry adapter.

Every tunable comes from config rather than a default baked into the call site, because
these are exactly the values that get retuned while tuning, and a value that lives in two
places is a value that will be wrong in one of them.

The defaults on the functions here are the same numbers as the shipped YAML, and
:func:`track_settings` prefers the file whenever one can be read, so the defaults only
apply to a caller with no config available at all.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from apexrl.tracks.geometry import TrackGeometry
from apexrl.tracks.loader import (
    TrackDefinition,
    definitions_dir,
    load_track_definition,
    resolve_track_name,
    save_track_definition,
)
from apexrl.tracks.provider import CurvatureProvider
from apexrl.tracks.recorder import LapRecorder
from apexrl.utils.config import Config, ConfigError, load_config
from apexrl.utils.logging_utils import get_logger
from apexrl.utils.paths import get_paths

_log = get_logger(__name__)


class _ConfigLike(Protocol):
    """The part of :class:`~apexrl.utils.config.Config` this module relies on."""

    def get_path(self, dotted: str, default: Any = None) -> Any: ...


@dataclass(frozen=True)
class TrackSettings:
    """Circuit-related numbers, resolved from configuration.

    Attributes:
        name: Circuit name that was selected.
        directory: Directory holding the per-circuit files.
        spacing_m: Arc length between reference samples.
        curvature_max_distance_m: How far off the line a car may be and still be given
            the line's curvature.
        min_lap_completeness: Fraction of ``m_trackLength`` a candidate lap must cover.
        lap_closure_tolerance_m: How close to the lap's start the car must be for the lap
            to count as closed.
    """

    name: str
    directory: Path
    spacing_m: float = 1.0
    curvature_max_distance_m: float = 25.0
    min_lap_completeness: float = 0.90
    lap_closure_tolerance_m: float = 20.0


@dataclass(frozen=True)
class TrackContext:
    """A circuit that is loaded, validated and ready to answer questions about.

    Attributes:
        settings: The resolved configuration for this circuit.
        definition: The per-circuit definition, or ``None`` for an analytic stand-in.
        geometry: The reference line.
        provider: Curvature provider bound to ``geometry``.
    """

    settings: TrackSettings
    geometry: TrackGeometry
    provider: CurvatureProvider
    definition: TrackDefinition | None = None

    def describe(self) -> str:
        """One-line summary for logs."""
        return self.geometry.describe()


def track_settings(
    name: str | None = None,
    config: _ConfigLike | None = None,
    directory: Path | str | None = None,
) -> TrackSettings:
    """Resolve the circuit name and its tunables from configuration.

    Resolution order is deliberate: an explicit ``name`` wins, then ``track.default``,
    then the only recorded circuit if there is exactly one. Anything genuinely ambiguous
    is an error rather than a guess.
    """
    if config is None:
        try:
            config = load_config("f1_2021")
        except ConfigError:
            _log.debug("No configuration available; using built-in track defaults")
            config = None

    root = _resolve_directory(config, directory)
    selected = resolve_track_name(name, config, root)

    return TrackSettings(
        name=selected,
        directory=root,
        spacing_m=_positive_float(config, "track.reference_spacing_m", 1.0),
        curvature_max_distance_m=_positive_float(
            config, "track.curvature_max_distance_m", 25.0
        ),
        min_lap_completeness=_fraction(config, "track.min_lap_completeness", 0.90),
        lap_closure_tolerance_m=_positive_float(
            config, "track.lap_closure_tolerance_m", 20.0
        ),
    )


def load_track_context(
    name: str | None = None,
    config: _ConfigLike | None = None,
    directory: Path | str | None = None,
) -> TrackContext:
    """Load a circuit and build its curvature provider, ready to attach to the adapter.

    Raises:
        TrackDefinitionError: If the circuit has not been recorded, or its files disagree.
        ConfigError: If a circuit setting in the configuration is unusable.
    """
    settings = track_settings(name, config, directory)
    definition = load_track_definition(settings.name, settings.directory)
    geometry = definition.load_geometry()
    provider = CurvatureProvider(
        geometry, max_distance_m=settings.curvature_max_distance_m
    )
    context = TrackContext(
        settings=settings, geometry=geometry, provider=provider, definition=definition
    )
    _log.info("Track ready: %s", context.describe())
    return context


def make_recorder(
    settings: TrackSettings,
    *,
    track_length_m: float | None,
    game_track_id: int | None = None,
    on_progress: object = None,
) -> LapRecorder:
    """Build a lap recorder configured to match the rest of the circuit's settings."""
    return LapRecorder(
        track_length_m=track_length_m,
        game_track_id=game_track_id,
        name=settings.name,
        spacing_m=settings.spacing_m,
        min_completeness=settings.min_lap_completeness,
        closure_tolerance_m=settings.lap_closure_tolerance_m,
        on_progress=on_progress,
    )


def save_recording(
    context_or_settings: TrackContext | TrackSettings,
    geometry: TrackGeometry,
    *,
    directory: Path | str | None = None,
    description: str = "",
) -> TrackDefinition:
    """Save a freshly recorded reference line and its definition together.

    ``context_or_settings`` is accepted so a caller that already has a loaded circuit
    cannot accidentally write the recording somewhere other than where it was read from.
    """
    settings = (
        context_or_settings.settings
        if isinstance(context_or_settings, TrackContext)
        else context_or_settings
    )
    return save_track_definition(geometry, settings.directory, description=description)


def attach_to_adapter(adapter: Any, provider: Any) -> Any:
    """Point a telemetry adapter at this circuit's curvature provider.

    Returns the adapter so a call can be chained. Attribute assignment is used rather than
    an adapter constructor argument because the adapter is built once, from telemetry
    config, before a circuit is chosen.

    ``provider`` may be a :class:`~apexrl.tracks.provider.CurvatureProvider` or any
    ``(x, y, z) -> float | None`` callable, including
    :meth:`TrackGeometry.curvature_at` for a caller that does not want the off-line guard.
    """
    adapter.curvature_provider = provider
    _log.info("Adapter now measuring curvature against %s", _describe_provider(provider))
    return adapter


def _describe_provider(provider: Any) -> str:
    """Name the circuit a provider measures, without assuming it is one of ours."""
    geometry = getattr(provider, "geometry", None)
    if geometry is not None:
        return f"'{geometry.name}' ({geometry.describe()})"
    # A bound method, e.g. TrackGeometry.curvature_at passed directly.
    owner = getattr(provider, "__self__", None)
    if owner is not None and hasattr(owner, "describe"):
        return f"'{owner.name}' ({owner.describe()})"
    return getattr(provider, "__name__", repr(provider))


# ------------------------------------------------------------------- internals


def _resolve_directory(
    config: _ConfigLike | None, directory: Path | str | None
) -> Path:
    """Resolve the definitions directory, honouring an explicit override first."""
    if directory is not None:
        return Path(directory)
    configured = None
    if config is not None:
        configured = config.get_path("track.definitions_dir")
    if not configured:
        return definitions_dir()
    candidate = Path(str(configured))
    if candidate.is_absolute():
        return candidate
    # A relative path in config is project-relative, not relative to the CWD, so that a
    # script run from anywhere finds the same circuits.
    return get_paths().root / candidate


def _positive_float(config: _ConfigLike | None, key: str, default: float) -> float:
    """Read a number that must be positive and finite.

    A bad value is refused here, at startup, rather than being discovered mid-corner: a
    silent fallback to the default would mean the file says one thing and the car does
    another.
    """
    value = config.get_path(key, default) if config is not None else default
    try:
        number = float(value)
    except (TypeError, ValueError) as exc:
        raise ConfigError(f"{key} must be a number, got {value!r}") from exc
    if not math.isfinite(number) or number <= 0.0:
        raise ConfigError(f"{key} must be a positive finite number, got {value!r}")
    return number


def _fraction(config: _ConfigLike | None, key: str, default: float) -> float:
    """A 0..1 proportion, which is stricter than a plain positive number."""
    number = _positive_float(config, key, default)
    if number > 1.0:
        raise ConfigError(
            f"{key} is a fraction of the lap and must be within 0..1, got {number}"
        )
    return number
