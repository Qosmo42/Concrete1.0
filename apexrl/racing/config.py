"""The decision rules that turn a stream of frames into laps, sectors and events.

Loading is strict, for the same reason the observation loader is strict. A silently
ignored ``min_completeness`` would mean the file claims one lap definition and the code
implements another, and the only symptom would be a training run quietly rewarding laps
that were never driven. The rule is that a misspelled key is a startup error, never a
default.

Nothing in this package simulates anything. It reads real telemetry and decides what
counts as an event. The mock mode that exercises it lives in :mod:`apexrl.mock`, and the
separation is deliberate: a lap manager that could also invent laps would be a lap manager
whose correctness could not be established.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Mapping, Protocol

from apexrl.utils.config import Config, ConfigError, load_config

__all__ = [
    "CheckpointSettings",
    "LapSettings",
    "OffTrackSettings",
    "RacingConfig",
    "RacingConfigError",
    "SectorSettings",
    "load_racing_config",
]


class RacingConfigError(ValueError):
    """Raised when a racing configuration is self-inconsistent."""


class _ConfigLike(Protocol):
    def get_path(self, dotted: str, default: Any = None) -> Any: ...


@dataclass(frozen=True)
class LapSettings:
    """When a candidate lap counts as a completed lap.

    Attributes:
        ignore_formation_lap: Whether the game's lap 0 is skipped rather than recorded.
        min_completeness: Fraction of the circuit a lap must cover to be recorded.
        min_lap_time_s: Faster than this is an artefact, not a lap.
        max_lap_time_s: Slower than this is an artefact, not a lap.
        line_tolerance_m: How far past the line a crossing must reach to count.
        arming_fraction: How far into the lap the car must be before a further crossing
            can be declared, as a fraction of the circuit.
        crash_deceleration_kph_per_s: Deceleration that counts as a crash in the lap
            statistics.
    """

    ignore_formation_lap: bool = True
    min_completeness: float = 0.90
    min_lap_time_s: float = 10.0
    max_lap_time_s: float = 1800.0
    line_tolerance_m: float = 5.0
    arming_fraction: float = 0.05
    crash_deceleration_kph_per_s: float = 180.0

    def validated(self) -> "LapSettings":
        if not 0.0 < self.min_completeness <= 1.0:
            raise RacingConfigError(
                f"min_completeness must be within 0..1, got {self.min_completeness}"
            )
        if not math.isfinite(self.min_lap_time_s) or self.min_lap_time_s <= 0.0:
            raise RacingConfigError(
                f"min_lap_time_s must be positive and finite, got {self.min_lap_time_s}"
            )
        if self.max_lap_time_s <= self.min_lap_time_s:
            # A window whose ends are the wrong way round accepts nothing at all, which
            # looks exactly like a lap manager that simply never fires.
            raise RacingConfigError(
                f"max_lap_time_s ({self.max_lap_time_s}) must exceed min_lap_time_s "
                f"({self.min_lap_time_s})"
            )
        if not math.isfinite(self.line_tolerance_m) or self.line_tolerance_m < 0.0:
            raise RacingConfigError(
                f"line_tolerance_m must be finite and >= 0, got {self.line_tolerance_m}"
            )
        if not 0.0 < self.arming_fraction < 0.5:
            # Half a lap is the largest value that still distinguishes a forward crossing
            # from a backward one; beyond that the wrap test below cannot separate them.
            raise RacingConfigError(
                f"arming_fraction must be within 0..0.5 exclusive, got {self.arming_fraction}"
            )
        if not math.isfinite(self.crash_deceleration_kph_per_s) or (
            self.crash_deceleration_kph_per_s <= 0.0
        ):
            raise RacingConfigError(
                "crash_deceleration_kph_per_s must be positive and finite, got "
                f"{self.crash_deceleration_kph_per_s}"
            )
        return self


@dataclass(frozen=True)
class SectorSettings:
    """Where the sector boundaries are, and whether the game's own sector is tracked.

    Attributes:
        boundaries: Ascending fractions of the lap at which a sector ends.
        track_game_sector: Whether ``m_sector`` is compared against the derived sector.
    """

    boundaries: tuple[float, ...] = (1.0 / 3.0, 2.0 / 3.0)
    track_game_sector: bool = True

    def validated(self) -> "SectorSettings":
        boundaries = tuple(self.boundaries)
        if len(boundaries) != 2:
            raise RacingConfigError(
                f"expected exactly two sector boundaries, got {len(boundaries)}: {boundaries!r}"
            )
        if not all(math.isfinite(b) and 0.0 < b < 1.0 for b in boundaries):
            raise RacingConfigError(
                f"sector boundaries must be finite and within 0..1, got {boundaries!r}"
            )
        if boundaries[0] >= boundaries[1]:
            raise RacingConfigError(
                f"sector boundaries must ascend, got {boundaries!r}"
            )
        object.__setattr__(self, "boundaries", boundaries)
        return self

    def sector_of_fraction(self, fraction: float) -> int:
        """Which sector a lap fraction falls in: 0, 1 or 2."""
        if fraction < self.boundaries[0]:
            return 0
        if fraction < self.boundaries[1]:
            return 1
        return 2


@dataclass(frozen=True)
class CheckpointSettings:
    """Progress markers around the circuit.

    Attributes:
        fractions: Ascending lap fractions at which a checkpoint sits.
        tolerance_m: Arc length within which a checkpoint counts as passed.
        require_sequential: Whether checkpoint passings must be in order.
    """

    fractions: tuple[float, ...] = field(default_factory=tuple)
    tolerance_m: float = 25.0
    require_sequential: bool = True

    def validated(self) -> "CheckpointSettings":
        fractions = tuple(self.fractions)
        if not fractions:
            raise RacingConfigError("checkpoint fractions must not be empty")
        if not all(math.isfinite(f) and 0.0 < f < 1.0 for f in fractions):
            raise RacingConfigError(
                f"checkpoint fractions must be finite and within 0..1 exclusive, got {fractions!r}"
            )
        if list(fractions) != sorted(fractions):
            raise RacingConfigError(f"checkpoint fractions must ascend, got {fractions!r}")
        if len(set(fractions)) != len(fractions):
            raise RacingConfigError(f"checkpoint fractions must not repeat, got {fractions!r}")
        if not math.isfinite(self.tolerance_m) or self.tolerance_m <= 0.0:
            raise RacingConfigError(
                f"checkpoint tolerance_m must be positive and finite, got {self.tolerance_m}"
            )
        object.__setattr__(self, "fractions", fractions)
        return self

    @property
    def count(self) -> int:
        return len(self.fractions)


@dataclass(frozen=True)
class OffTrackSettings:
    """When a car counts as having left the circuit.

    Attributes:
        enter_distance_m: Distance from the reference line that counts as off track.
        exit_distance_m: Distance the car must return to before it counts as back on.
        bad_surface_counts: Whether a non-racing surface also counts as off track.
        unknown_is_offtrack: Whether an unmeasurable position counts as off track.
    """

    enter_distance_m: float = 8.0
    exit_distance_m: float = 6.0
    bad_surface_counts: bool = True
    unknown_is_offtrack: bool = False

    def validated(self) -> "OffTrackSettings":
        for name in ("enter_distance_m", "exit_distance_m"):
            value = getattr(self, name)
            if not math.isfinite(value) or value <= 0.0:
                raise RacingConfigError(f"{name} must be positive and finite, got {value}")
        if self.exit_distance_m >= self.enter_distance_m:
            # Without the gap a car sitting exactly on the boundary re-enters and leaves
            # on alternate frames, and the event count measures the frame rate.
            raise RacingConfigError(
                f"exit_distance_m ({self.exit_distance_m}) must be below enter_distance_m "
                f"({self.enter_distance_m}) so that the boundary has hysteresis"
            )
        return self


@dataclass(frozen=True)
class RacingConfig:
    """Every rule that decides what counts as a lap, a sector or a trip.

    Attributes:
        lap: Lap completion rules.
        sector: Sector boundary rules.
        checkpoint: Progress marker rules.
        offtrack: Off-track rules.
        reference_lap_time_s: The lap time progress is expressed against.
    """

    lap: LapSettings = field(default_factory=LapSettings)
    sector: SectorSettings = field(default_factory=SectorSettings)
    checkpoint: CheckpointSettings = field(
        default_factory=lambda: CheckpointSettings(
            fractions=tuple(i / 20.0 for i in range(1, 20))
        )
    )
    offtrack: OffTrackSettings = field(default_factory=OffTrackSettings)
    reference_lap_time_s: float = 105.0

    def validated(self) -> "RacingConfig":
        if not math.isfinite(self.reference_lap_time_s) or self.reference_lap_time_s <= 0.0:
            raise RacingConfigError(
                "reference_lap_time_s must be positive and finite, got "
                f"{self.reference_lap_time_s}"
            )
        self.lap.validated()
        self.sector.validated()
        self.checkpoint.validated()
        self.offtrack.validated()
        return self

    def to_mapping(self) -> dict[str, Any]:
        """Plain data for every field, round-tripping through :meth:`from_mapping`."""
        return {
            "lap": dataclass_mapping(self.lap),
            "sector": {
                "boundaries": list(self.sector.boundaries),
                "track_game_sector": self.sector.track_game_sector,
            },
            "checkpoint": {
                "fractions": list(self.checkpoint.fractions),
                "tolerance_m": self.checkpoint.tolerance_m,
                "require_sequential": self.checkpoint.require_sequential,
            },
            "offtrack": dataclass_mapping(self.offtrack),
            "reference": {"reference_lap_time_s": self.reference_lap_time_s},
        }

    @classmethod
    def from_mapping(cls, data: Mapping[str, Any]) -> "RacingConfig":
        """Build a configuration from parsed YAML, rejecting unknown keys.

        ``version`` is accepted and ignored: it exists so a future change of meaning can
        be detected, not so that a missing one is an error.
        """
        if not isinstance(data, Mapping):
            raise RacingConfigError(
                f"racing config must be a mapping, got {type(data).__name__}"
            )
        _reject_unknown(data, {
            "version", "lap", "sector", "checkpoint", "offtrack", "reference",
        }, "racing")
        lap = _section(data, "lap", set(LapSettings.__dataclass_fields__), "racing.lap")
        sector = _section(
            data, "sector", set(SectorSettings.__dataclass_fields__), "racing.sector"
        )
        checkpoint = _section(
            data, "checkpoint", set(CheckpointSettings.__dataclass_fields__), "racing.checkpoint"
        )
        offtrack = _section(
            data, "offtrack", set(OffTrackSettings.__dataclass_fields__), "racing.offtrack"
        )
        reference = _section(
            data, "reference", {"reference_lap_time_s"}, "racing.reference"
        )
        if not reference:
            raise RacingConfigError("racing.reference must not be empty")

        return cls(
            lap=_build(LapSettings, lap, "racing.lap"),
            sector=SectorSettings(
                boundaries=tuple(float(b) for b in sector.get("boundaries", ())),
                track_game_sector=bool(sector.get("track_game_sector", True)),
            ),
            checkpoint=CheckpointSettings(
                fractions=tuple(float(f) for f in checkpoint.get("fractions", ())),
                tolerance_m=float(checkpoint.get("tolerance_m", 25.0)),
                require_sequential=bool(checkpoint.get("require_sequential", True)),
            ),
            offtrack=_build(OffTrackSettings, offtrack, "racing.offtrack"),
            reference_lap_time_s=float(reference["reference_lap_time_s"]),
        ).validated()


def dataclass_mapping(instance: Any) -> dict[str, Any]:
    """Every field of a settings dataclass as plain data."""
    import dataclasses

    return {f.name: getattr(instance, f.name) for f in dataclasses.fields(instance)}


def load_racing_config(config: _ConfigLike | None = None) -> RacingConfig:
    """Read ``racing`` from the configuration and validate it.

    Args:
        config: An already-loaded configuration. When omitted the full ``default`` bundle
            is loaded, because the project's config validator requires the telemetry keys
            alongside anything else and only a full bundle resolves.

    Returns:
        A validated :class:`RacingConfig`.

    Raises:
        ConfigError: If a key is missing or of the wrong type.
        RacingConfigError: If the values are present but inconsistent with each other.
    """
    if config is None:
        config = load_config("default")
    section = config.get_path("racing")
    if section is None:
        raise ConfigError("racing section is missing from the configuration")
    return RacingConfig.from_mapping(_plain(section))


# ------------------------------------------------------------------- internals


def _plain(value: Any) -> Any:
    """Unwrap a :class:`~apexrl.utils.config.Config` back into plain dicts and lists."""
    if isinstance(value, Config):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, Mapping):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_plain(v) for v in value]
    return value


def _reject_unknown(data: Mapping[str, Any], known: set[str], where: str) -> None:
    unknown = sorted(set(data) - known)
    if unknown:
        raise RacingConfigError(
            f"unknown {where} config key(s): {', '.join(unknown)}; "
            f"expected any of: {', '.join(sorted(known))}"
        )


def _section(
    data: Mapping[str, Any], name: str, known: set[str], where: str
) -> dict[str, Any]:
    value = data.get(name)
    if value is None:
        return {}
    if not isinstance(value, Mapping):
        raise RacingConfigError(
            f"{where}.{name} must be a mapping, got {type(value).__name__}"
        )
    _reject_unknown(value, known, f"{where}.{name}")
    return {k: _plain(v) for k, v in value.items()}


def _build(cls: type, data: Mapping[str, Any], where: str) -> Any:
    """Instantiate a settings dataclass, naming the section in any type error."""
    try:
        return cls(**data)  # type: ignore[arg-type]
    except TypeError as exc:
        raise RacingConfigError(f"invalid {where} configuration: {exc}") from exc
