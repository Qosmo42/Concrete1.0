"""Per-circuit configuration and geometry loading.

A circuit becomes usable in two steps. Recording a clean lap produces the reference line
itself (:mod:`apexrl.tracks.recorder`), and this module handles the second step: naming
the circuit, remembering which game track it came from, and handing the geometry back to
the rest of the project.

The per-circuit files live in ``config/tracks/<name>.yaml`` and the geometry they point at
lives beside them as ``<name>.json``. The two are separate on purpose. The geometry is a
few thousand numbers that are only rewritten when a lap is re-recorded, while the YAML is
small, human-edited configuration that changes when a threshold is retuned. Splitting them
keeps a config review from burying itself in coordinate data.

Nothing here invents circuit data. ``game_track_id`` and ``game_track_length_m`` are the
values the game itself reported in its Session packet, captured at record time. A circuit
that has not been recorded has no definition, and asking for one raises rather than
falling back to a stand-in, because silently substituting the wrong circuit's curvature
would corrupt every observation and reward built on top of it. For offline tests,
:meth:`TrackGeometry.stadium_loop` builds an analytically known circuit directly.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping

import yaml

from apexrl.tracks.geometry import GeometryError, TrackGeometry
from apexrl.utils.logging_utils import get_logger
from apexrl.utils.paths import get_paths

_log = get_logger(__name__)

#: Schema version for per-track YAML files.
TRACK_DEFINITION_VERSION = 1

#: Circuit names are used as filenames, so they are restricted to something unambiguous.
_NAME_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


class TrackDefinitionError(ValueError):
    """Raised when a per-track definition is missing, malformed or inconsistent."""


@dataclass(frozen=True)
class TrackDefinition:
    """One circuit's configuration, as read from ``config/tracks/<name>.yaml``.

    Attributes:
        name: Circuit name, matching the filename stem.
        geometry_file: Reference-line JSON filename, relative to the definitions directory.
        game_track_id: ``m_trackId`` as reported by the game, or ``None`` if unknown.
        game_track_length_m: ``m_trackLength`` as reported by the game, in metres. This is
            the length of the *centre* line, so a driven reference line is normally one to
            three per cent longer; the difference is expected, not an error.
        spacing_m: Arc length between reference samples, metres. Carried for reference and
            for re-recording; the loaded geometry is authoritative for its own spacing.
        description: Free-text note for humans.
    """

    name: str
    geometry_file: str
    game_track_id: int | None = None
    game_track_length_m: float | None = None
    spacing_m: float = 1.0
    description: str = ""
    directory: Path | None = None

    @property
    def geometry_path(self) -> Path:
        """Absolute path of the reference-line JSON this definition points at."""
        if self.directory is None:
            raise TrackDefinitionError(
                f"Track definition {self.name!r} has no directory and cannot resolve a path"
            )
        return self.directory / self.geometry_file

    def load_geometry(self) -> TrackGeometry:
        """Load and validate the reference line for this circuit."""
        geometry = TrackGeometry.load(self.geometry_path)
        return self.check_geometry(geometry)

    def check_geometry(self, geometry: TrackGeometry) -> TrackGeometry:
        """Verify a loaded line agrees with this definition, or explain the mismatch.

        The check that matters is the track id: a geometry file named ``imola.json`` that
        was actually recorded at Silverstone would otherwise be used silently, and every
        curvature and progress figure derived from it would be wrong for the circuit the
        car is actually on.
        """
        if self.game_track_id is not None and geometry.game_track_id is not None:
            if geometry.game_track_id != self.game_track_id:
                raise TrackDefinitionError(
                    f"Geometry for {self.name!r} was recorded on game track "
                    f"{geometry.game_track_id}, but the definition says "
                    f"{self.game_track_id}; the files do not match"
                )
        discrepancy = geometry.length_discrepancy_m()
        if discrepancy is not None and abs(discrepancy) > 0.10 * (self.game_track_length_m or 0.0):
            _log.warning(
                "Reference line for '%s' is %.0f m (%.1f%%) off the game's %.0f m track length",
                self.name,
                abs(discrepancy),
                100.0 * abs(discrepancy) / (self.game_track_length_m or 1.0),
                self.game_track_length_m or 0.0,
            )
        return geometry


# --------------------------------------------------------------------- discovery


def definitions_dir(directory: Path | str | None = None) -> Path:
    """Resolve the directory holding per-track definitions."""
    if directory is not None:
        return Path(directory)
    return get_paths().config / "tracks"


def list_tracks(directory: Path | str | None = None) -> list[str]:
    """Names of every circuit that has been recorded, sorted."""
    root = definitions_dir(directory)
    if not root.is_dir():
        return []
    return sorted(p.stem for p in root.glob("*.yaml") if p.is_file())


def _validate_name(name: str) -> str:
    if not _NAME_PATTERN.match(name):
        raise TrackDefinitionError(
            f"Invalid circuit name {name!r}: use lowercase letters, digits, '-' or '_'"
        )
    return name


def load_track_definition(
    name: str, directory: Path | str | None = None
) -> TrackDefinition:
    """Read one circuit's definition.

    Raises:
        TrackDefinitionError: If the name is unusable, the file is missing, or the file
            is malformed. The message lists the circuits that do exist, because the usual
            cause is recording a lap and forgetting to save the definition.
    """
    _validate_name(name)
    root = definitions_dir(directory)
    path = root / f"{name}.yaml"
    if not path.is_file():
        known = list_tracks(root)
        hint = (
            f" Known circuits: {', '.join(known)}."
            if known
            else " No circuits have been recorded yet: drive one clean lap and save it."
        )
        raise TrackDefinitionError(f"No track definition for {name!r} at {path}.{hint}")
    return _parse_definition(_read_yaml(path), name, root)


def load_track_geometry(name: str, directory: Path | str | None = None) -> TrackGeometry:
    """Load the reference line for a named circuit.

    Raises:
        TrackDefinitionError: If the definition is missing or its geometry file is not
            readable, or the two disagree.
        GeometryError: If the geometry file itself is malformed.
    """
    definition = load_track_definition(name, directory)
    path = definition.geometry_path
    if not path.is_file():
        raise TrackDefinitionError(
            f"Track definition for {name!r} points at {path.name}, which does not exist; "
            "re-record the reference lap"
        )
    try:
        return definition.load_geometry()
    except GeometryError as exc:
        raise TrackDefinitionError(
            f"Reference line for {name!r} at {path} is unusable: {exc}"
        ) from exc


def resolve_track_name(
    requested: str | None = None, config: Any = None, directory: Path | str | None = None
) -> str:
    """Decide which circuit to use: an explicit request, then config, then a lone circuit.

    Falling back to the only recorded circuit is a convenience for a one-circuit project,
    but it is logged, because silently running Silverstone experiments when the config
    asked for Imola would invalidate every result.
    """
    if requested:
        return _validate_name(requested)
    configured: str | None = None
    if config is not None:
        configured = config.get_path("track.default")
    if configured:
        return _validate_name(str(configured))
    known = list_tracks(directory)
    if len(known) == 1:
        _log.info("No track requested and none configured; using the only circuit: %s", known[0])
        return known[0]
    if not known:
        raise TrackDefinitionError(
            "No track requested, none configured, and no circuits have been recorded"
        )
    raise TrackDefinitionError(
        f"No track requested and track.default is unset. Known circuits: {', '.join(known)}"
    )


# ---------------------------------------------------------------------- writing


def save_track_definition(
    geometry: TrackGeometry,
    directory: Path | str | None = None,
    *,
    description: str = "",
) -> TrackDefinition:
    """Write ``<name>.yaml`` and its geometry JSON for a freshly recorded circuit.

    Called after a lap is recorded so the two artefacts stay in step. The game track id and
    length travel with the geometry from the Session packet, so this never has to guess a
    circuit's identity.

    An existing definition for the same name is overwritten, and the previous geometry JSON
    is kept as ``<name>.prev.json`` so a bad re-recording can be recovered.
    """
    root = definitions_dir(directory)
    root.mkdir(parents=True, exist_ok=True)
    name = _validate_name(geometry.name)

    payload: dict[str, Any] = {
        "format_version": TRACK_DEFINITION_VERSION,
        "name": name,
        "geometry_file": f"{name}.json",
    }
    if geometry.game_track_id is not None:
        payload["game_track_id"] = int(geometry.game_track_id)
    if geometry.game_track_length_m is not None:
        payload["game_track_length_m"] = float(geometry.game_track_length_m)
    payload["spacing_m"] = float(geometry.spacing_m)
    payload["reference_line_length_m"] = round(float(geometry.length_m), 3)
    if description:
        payload["description"] = description

    path = root / f"{name}.yaml"
    existing_geometry = root / f"{name}.json"
    if existing_geometry.is_file():
        backup = root / f"{name}.prev.json"
        existing_geometry.replace(backup)
        _log.info("Previous geometry for '%s' kept at %s", name, backup.name)
    geometry.save(existing_geometry)
    _write_yaml(path, payload)
    _log.info("Wrote track definition %s", path)
    return _parse_definition(payload, name, root)


# ----------------------------------------------------------------------- parsing


def _read_yaml(path: Path) -> dict[str, Any]:
    try:
        with path.open("r", encoding="utf-8") as handle:
            loaded = yaml.safe_load(handle)
    except yaml.YAMLError as exc:
        raise TrackDefinitionError(f"Malformed YAML in {path}: {exc}") from exc
    if loaded is None:
        raise TrackDefinitionError(f"Track definition {path} is empty")
    if not isinstance(loaded, Mapping):
        raise TrackDefinitionError(
            f"Track definition {path} must be a mapping, got {type(loaded).__name__}"
        )
    return dict(loaded)


def _parse_definition(
    payload: Mapping[str, Any], name: str, root: Path
) -> TrackDefinition:
    version = payload.get("format_version", TRACK_DEFINITION_VERSION)
    try:
        version = int(version)
    except (TypeError, ValueError) as exc:
        raise TrackDefinitionError(
            f"format_version for {name!r} must be an integer, got {version!r}"
        ) from exc
    if version > TRACK_DEFINITION_VERSION:
        raise TrackDefinitionError(
            f"Track definition for {name!r} has format_version {version}, but this build "
            f"understands up to {TRACK_DEFINITION_VERSION}"
        )

    declared = payload.get("name", name)
    if str(declared) != name:
        raise TrackDefinitionError(
            f"Track definition {name}.yaml declares name {declared!r}; "
            "the filename and the name must agree"
        )

    geometry_file = str(payload.get("geometry_file") or f"{name}.json")
    if Path(geometry_file).name != geometry_file:
        raise TrackDefinitionError(
            f"geometry_file for {name!r} must be a bare filename, got {geometry_file!r}"
        )

    track_id = payload.get("game_track_id")
    if track_id is not None:
        try:
            track_id = int(track_id)
        except (TypeError, ValueError) as exc:
            raise TrackDefinitionError(
                f"game_track_id for {name!r} must be an integer, got {track_id!r}"
            ) from exc

    length = payload.get("game_track_length_m")
    if length is not None:
        try:
            length = float(length)
        except (TypeError, ValueError) as exc:
            raise TrackDefinitionError(
                f"game_track_length_m for {name!r} must be a number, got {length!r}"
            ) from exc
        if length <= 0.0:
            raise TrackDefinitionError(
                f"game_track_length_m for {name!r} must be positive, got {length}"
            )

    spacing = payload.get("spacing_m", 1.0)
    try:
        spacing = float(spacing)
    except (TypeError, ValueError) as exc:
        raise TrackDefinitionError(
            f"spacing_m for {name!r} must be a number, got {spacing!r}"
        ) from exc
    if spacing <= 0.0:
        raise TrackDefinitionError(f"spacing_m for {name!r} must be positive, got {spacing}")

    return TrackDefinition(
        name=name,
        geometry_file=geometry_file,
        game_track_id=track_id,
        game_track_length_m=length,
        spacing_m=spacing,
        description=str(payload.get("description") or ""),
        directory=root,
    )


def _write_yaml(path: Path, payload: Mapping[str, Any]) -> None:
    header = (
        "# APEXRL per-circuit definition. Generated by save_track_definition().\n"
        "#\n"
        "# game_track_id and game_track_length_m are the values F1 2021 reported in its\n"
        "# Session packet when the reference lap was recorded; do not edit them by hand.\n"
        "# game_track_length_m is the CENTRE line, so reference_line_length_m above it is\n"
        "# normally one to three per cent longer. That is expected, not a defect.\n"
    )
    body = yaml.safe_dump(dict(payload), sort_keys=False, default_flow_style=False)
    path.write_text(header + body, encoding="utf-8")
