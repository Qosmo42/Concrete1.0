"""Reading the reward weights out of ``config/reward.yaml``.

Every weight in that file is a *definition* of the objective rather than a tuning knob:
turning ``speed.enabled`` on and off is the difference between "drive fast" and "drive
sensibly", not a nudge to the same objective. So loading is strict in the same way the
observation and racing configs are, for the same reason. A misspelled key that silently
fell back to a default would train a policy against a reward nobody wrote, and the symptom
would be a policy that drives to the wrong objective while every log line looks healthy.

The whole file is therefore a set of frozen dataclasses validated as a unit. The
validation is not "are these numbers positive" - almost any number is a legal weight, and
a negative weight is sometimes exactly what a curriculum stage wants. It is "are these
numbers *usable*": a clip range that runs the wrong way round, a curvature table that is
not monotonic, or a stage override naming a section that does not exist.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field, replace
from typing import Any, Mapping, Protocol

from apexrl.utils.config import Config, ConfigError, load_config

__all__ = [
    "BrakingSettings",
    "FailureSettings",
    "PotentialSettings",
    "ProgressSettings",
    "RewardConfig",
    "RewardConfigError",
    "SpeedSettings",
    "SmoothnessSettings",
    "TerminalSettings",
    "TrackSettings",
    "load_reward_config",
]


class RewardConfigError(ValueError):
    """Raised when the reward configuration is unusable."""


class _ConfigLike(Protocol):
    def get_path(self, dotted: str, default: Any = None) -> Any: ...


@dataclass(frozen=True)
class ProgressSettings:
    """Reward for covering track distance, the term that actually tracks lap time."""

    enabled: bool = True
    per_metre: float = 0.06
    reference_lap_time_s: float = 105.0
    max_step_reward: float = 5.0
    reverse_distance_penalty: float = 0.08


@dataclass(frozen=True)
class SpeedSettings:
    """Curvature-aware speed reward, plus the overspeed/underspeed counterweights.

    ``corner_speed_by_curvature`` is a table, not a formula, because the relationship
    between a corner's radius and the speed a car can hold through it is not linear and
    depends on downforce and grip. Storing measured pairs keeps the reward honest; a
    closed-form guess would be wrong in exactly the range that matters.
    """

    enabled: bool = True
    weight: float = 0.35
    max_reference_speed_kmh: float = 300.0
    corner_speed_by_curvature: tuple[tuple[float, float], ...] = (
        (0.000, 300.0),
        (0.002, 260.0),
        (0.005, 215.0),
        (0.010, 170.0),
        (0.020, 130.0),
        (0.040, 95.0),
    )
    overspeed_penalty_per_kph: float = 0.035
    underspeed_penalty_per_kph: float = 0.012

    def target_speed_kmh(self, curvature: float) -> float:
        """Reference speed for a corner of this curvature, linearly interpolated.

        Saturates at both ends of the table: a straight reports the top speed, and a
        corner tighter than anything in the table reports the tightest entry rather than
        extrapolating past it into a negative speed.
        """
        table = self.corner_speed_by_curvature
        if not table:
            return self.max_reference_speed_kmh
        magnitude = abs(curvature) if math.isfinite(curvature) else 0.0
        if magnitude <= table[0][0]:
            return table[0][1]
        for (low_k, low_v), (high_k, high_v) in zip(table, table[1:]):
            if magnitude <= high_k:
                span = high_k - low_k
                if span <= 0.0:
                    return high_v
                return low_v + (high_v - low_v) * (magnitude - low_k) / span
        return table[-1][1]


@dataclass(frozen=True)
class TrackSettings:
    """Penalties for leaving the racing surface."""

    enabled: bool = True
    offtrack_penalty: float = 0.9
    fully_offtrack_penalty: float = 2.5
    bad_surface_penalty: float = 0.35
    pit_lane_penalty: float = 1.5


@dataclass(frozen=True)
class SmoothnessSettings:
    """Penalties for a jerky control trace.

    The rate limits in the action filter already bound how fast a channel can move, so
    these penalties do not stop a policy from sawing - they make sawing *expensive*, which
    is what stops it being optimal when the sawing happens to gain a little distance.
    """

    enabled: bool = True
    steering_oscillation: float = 0.30
    throttle_jerk: float = 0.10
    brake_jerk: float = 0.10
    throttle_brake_conflict_threshold: float = 0.1
    throttle_brake_conflict: float = 1.2
    lateral_g_limit: float = 4.5
    lateral_g_penalty: float = 0.02
    stationary_speed_kmh: float = 2.0
    stationary_penalty: float = 0.05
    gear_efficiency_weight: float = 0.02


@dataclass(frozen=True)
class BrakingSettings:
    """Braking quality terms: pointless braking, trail braking and brake-throttle blend."""

    enabled: bool = True
    unnecessary_brake_speed_kmh: float = 60.0
    unnecessary_brake_penalty: float = 0.25
    trail_brake_penalty: float = 0.05
    brake_throttle_blend_weight: float = 0.08


@dataclass(frozen=True)
class TerminalSettings:
    """Bonuses for the events the objective actually cares about."""

    sector_completion: float = 0.6
    lap_completion: float = 12.0
    personal_best: float = 25.0
    theoretical_best: float = 40.0
    reference_lap: float = 60.0
    invalid_lap_multiplier: float = 0.25


@dataclass(frozen=True)
class FailureSettings:
    """Terminal penalties. These are the only negative values that end an episode.

    Note that they are *terminal* in the reward's sense - they are applied once, on the
    frame the failure is detected - and the environment separately decides whether the
    episode terminates. Keeping the number here and the decision in the environment means
    a curriculum stage can change the penalty without also changing when an episode ends.
    """

    offtrack_termination: float = -6.0
    spin_penalty: float = -4.0
    spin_slip_angle_deg: float = 55.0
    spin_max_speed_kmh: float = 90.0
    reverse_penalty: float = -3.0
    reverse_speed_kmh: float = 8.0
    crash_penalty: float = -8.0
    crash_deceleration_kph_per_s: float = 180.0
    invalid_telemetry_penalty: float = -0.5
    telemetry_loss_penalty: float = -5.0


@dataclass(frozen=True)
class PotentialSettings:
    """Optional potential-based shaping, as an explicit, inspectable term.

    **Theory.** For a discounted MDP, Ng et al. (1999) show that adding
    ``gamma * Phi(s') - Phi(s)`` to the reward leaves the optimal policy unchanged, provided
    the potential is zero on every terminal state. That proviso is the whole reason this is
    a term and not a convenience: a potential that is non-zero at a terminal state adds a
    constant to every terminal return and *does* change the optimum. So ``Phi`` is pinned to
    zero whenever the environment reports a terminal, and the shaping is off by default
    because the shaped baseline is much easier to reason about when debugging a reward.

    It exists here for one concrete purpose: bootstrapping a policy on a long lap. Progress
    reward in metres is sparse precisely at the start of a lap, and a potential over
    lap progress supplies a dense gradient towards the line without biasing the endpoint.
    """

    enabled: bool = False
    #: Weight on the shaping term. Zero is the identity.
    weight: float = 1.0
    #: Metres of forward progress that the potential saturates at.
    reference_lap_length_m: float = 5000.0
    #: Bonus for being on the racing surface, as a fraction of ``weight``.
    on_track_bonus: float = 0.5


_SECTIONS: dict[str, type] = {
    "progress": ProgressSettings,
    "speed": SpeedSettings,
    "track": TrackSettings,
    "smoothness": SmoothnessSettings,
    "braking": BrakingSettings,
    "terminal": TerminalSettings,
    "failure": FailureSettings,
    "potential": PotentialSettings,
}


@dataclass(frozen=True)
class RewardConfig:
    """The full reward definition, validated as a unit.

    Attributes:
        version: Schema version of ``reward.yaml``. Carried so a saved run can tell which
            reward definition produced it, and so a future version bump is a visible,
            deliberate change rather than a silent reinterpretation of old logs.
        scale: Global multiplier applied to the summed reward each step.
        clip_min: Lower bound on a single step's reward. Stops one catastrophic frame from
            dominating the gradient.
        clip_max: Upper bound on a single step's reward.
        collapse_threshold: Reward below which a collapse is declared.
        terminate_on_collapse: Whether the environment should terminate on a collapse.
        progress: Forward-distance terms.
        speed: Curvature-aware speed terms.
        track: Off-track and surface terms.
        smoothness: Jerk and oscillation terms.
        braking: Braking-quality terms.
        terminal: Event bonuses.
        failure: Terminal failure penalties.
        potential: Optional FTL-safe potential shaping.
        stage_overrides: Per-curriculum-stage overrides, keyed by stage number.
    """

    version: int = 1
    scale: float = 1.0
    clip_min: float = -25.0
    clip_max: float = 25.0
    collapse_threshold: float = -50.0
    terminate_on_collapse: bool = False
    progress: ProgressSettings = field(default_factory=ProgressSettings)
    speed: SpeedSettings = field(default_factory=SpeedSettings)
    track: TrackSettings = field(default_factory=TrackSettings)
    smoothness: SmoothnessSettings = field(default_factory=SmoothnessSettings)
    braking: BrakingSettings = field(default_factory=BrakingSettings)
    terminal: TerminalSettings = field(default_factory=TerminalSettings)
    failure: FailureSettings = field(default_factory=FailureSettings)
    potential: PotentialSettings = field(default_factory=PotentialSettings)
    stage_overrides: Mapping[int, Mapping[str, Any]] = field(default_factory=dict)

    def validated(self) -> "RewardConfig":
        """Return a usable copy, refusing values that would make the reward meaningless."""
        if not math.isfinite(self.scale):
            raise RewardConfigError(f"scale must be finite, got {self.scale!r}")
        if not isinstance(self.version, int) or isinstance(self.version, bool) or self.version < 1:
            raise RewardConfigError(f"version must be a positive int, got {self.version!r}")
        for name in ("clip_min", "clip_max", "collapse_threshold"):
            value = getattr(self, name)
            if not math.isfinite(value):
                raise RewardConfigError(f"{name} must be finite, got {value!r}")
        if self.clip_min > self.clip_max:
            raise RewardConfigError(
                f"clip_min must not exceed clip_max, got {self.clip_min} > {self.clip_max}"
            )
        progress = self.progress
        if not math.isfinite(progress.reference_lap_time_s) or progress.reference_lap_time_s <= 0.0:
            raise RewardConfigError(
                "progress.reference_lap_time_s must be finite and > 0, got "
                f"{progress.reference_lap_time_s!r}"
            )
        if not math.isfinite(progress.per_metre) or progress.per_metre < 0.0:
            raise RewardConfigError(f"progress.per_metre must be >= 0, got {progress.per_metre!r}")
        if not math.isfinite(progress.max_step_reward) or progress.max_step_reward <= 0.0:
            raise RewardConfigError(
                "progress.max_step_reward must be > 0 so a resync cannot dominate a step, got "
                f"{progress.max_step_reward!r}"
            )
        speed = self.speed
        if not math.isfinite(speed.max_reference_speed_kmh) or speed.max_reference_speed_kmh <= 0.0:
            raise RewardConfigError(
                f"speed.max_reference_speed_kmh must be > 0, got {speed.max_reference_speed_kmh!r}"
            )
        _validate_curvature_table(speed)
        terminal = self.terminal
        if not math.isfinite(terminal.invalid_lap_multiplier) or not 0.0 <= terminal.invalid_lap_multiplier <= 1.0:
            raise RewardConfigError(
                "terminal.invalid_lap_multiplier must be within 0..1, got "
                f"{terminal.invalid_lap_multiplier!r}"
            )
        potential = self.potential
        if not math.isfinite(potential.reference_lap_length_m) or potential.reference_lap_length_m <= 0.0:
            raise RewardConfigError(
                "potential.reference_lap_length_m must be > 0, got "
                f"{potential.reference_lap_length_m!r}"
            )
        for stage, override in self.stage_overrides.items():
            _validate_stage_override(stage, override)
        return self

    def for_stage(self, stage: int | None) -> "RewardConfig":
        """Apply a curriculum stage's overrides, returning a new config.

        Overrides are merged one level deep into the top-level sections, which is what the
        stage table in ``reward.yaml`` is written against: a stage names a *section* and the
        keys inside it, never a full replacement section. A section named by a stage that
        does not exist is an error rather than a silent no-op, because a curriculum that
        silently fails to apply its own weights is worse than one that refuses to start.
        """
        if stage is None or stage not in self.stage_overrides:
            return self
        override = self.stage_overrides[stage]
        changes: dict[str, Any] = {}
        for section_name, values in override.items():
            if section_name not in _SECTIONS:
                raise RewardConfigError(
                    f"reward stage {stage} overrides unknown section {section_name!r}; "
                    f"expected any of: {', '.join(sorted(_SECTIONS))}"
                )
            current = getattr(self, section_name)
            known = {f for f in _field_names(current)}
            unknown = sorted(set(values) - known)
            if unknown:
                raise RewardConfigError(
                    f"reward stage {stage} sets unknown key(s) {', '.join(unknown)} in "
                    f"{section_name}"
                )
            changes[section_name] = replace(current, **dict(values))
        return replace(self, **changes).validated()

    @classmethod
    def from_mapping(cls, data: Mapping[str, Any]) -> "RewardConfig":
        """Build from a parsed ``reward:`` mapping, rejecting unknown keys."""
        if not isinstance(data, Mapping):
            raise RewardConfigError(f"reward config must be a mapping, got {type(data).__name__}")
        known = set(_field_names(cls))
        unknown = sorted(set(data) - known)
        if unknown:
            raise RewardConfigError(
                f"unknown reward config key(s): {', '.join(unknown)}; "
                f"expected any of: {', '.join(sorted(known))}"
            )
        kwargs: dict[str, Any] = {}
        for name in _field_names(cls):
            if name == "stage_overrides" or name not in data:
                continue
            if name in _SECTIONS:
                kwargs[name] = _build(_SECTIONS[name], data[name], f"reward.{name}")
            else:
                kwargs[name] = data[name]
        overrides = data.get("stage_overrides") or {}
        if not isinstance(overrides, Mapping):
            raise RewardConfigError(
                f"reward.stage_overrides must be a mapping of stage -> override, "
                f"got {type(overrides).__name__}"
            )
        parsed: dict[int, Mapping[str, Any]] = {}
        for stage, override in overrides.items():
            try:
                stage_number = int(stage)
            except (TypeError, ValueError) as exc:
                raise RewardConfigError(
                    f"reward.stage_overrides key {stage!r} is not a stage number"
                ) from exc
            if not isinstance(override, Mapping):
                raise RewardConfigError(
                    f"reward.stage_overrides[{stage}] must be a mapping, "
                    f"got {type(override).__name__}"
                )
            parsed[stage_number] = _plain(override)
        kwargs["stage_overrides"] = parsed
        return cls(**kwargs).validated()


def load_reward_config(config: _ConfigLike | None = None) -> RewardConfig:
    """Read ``reward`` from the configuration and validate it.

    Args:
        config: An already-loaded configuration. Defaults to the ``default`` bundle.

    Returns:
        A validated :class:`RewardConfig`.

    Raises:
        ConfigError: If the section is missing.
        RewardConfigError: If the values are present but unusable.
    """
    if config is None:
        config = load_config("default")
    section = config.get_path("reward")
    if section is None:
        raise ConfigError("reward section is missing from the configuration")
    return RewardConfig.from_mapping(_plain(section))


# ------------------------------------------------------------------- internals


def _validate_curvature_table(speed: SpeedSettings) -> None:
    """The table must be usable for interpolation: ascending, finite, decreasing speed.

    A non-monotonic table is a genuine trap rather than a style issue. The lookup walks it
    in order and returns the first bracket that contains the curvature, so a table that
    goes back up would hand a policy a target speed that rises as the corner tightens -
    the precise failure the whole term exists to prevent.
    """
    table = speed.corner_speed_by_curvature
    if not table:
        raise RewardConfigError("speed.corner_speed_by_curvature must not be empty")
    previous_k: float | None = None
    previous_v: float | None = None
    for curvature, target in table:
        if not math.isfinite(curvature) or curvature < 0.0:
            raise RewardConfigError(
                f"speed.corner_speed_by_curvature has a non-finite or negative curvature: "
                f"{curvature!r}"
            )
        if not math.isfinite(target) or target <= 0.0:
            raise RewardConfigError(
                f"speed.corner_speed_by_curvature has a non-positive target speed for "
                f"curvature {curvature!r}: {target!r}"
            )
        if previous_k is not None:
            if curvature <= previous_k:
                raise RewardConfigError(
                    "speed.corner_speed_by_curvature must be strictly ascending by curvature, got "
                    f"{previous_k!r} then {curvature!r}"
                )
            if target >= previous_v:  # type: ignore[operator]
                raise RewardConfigError(
                    "speed.corner_speed_by_curvature must decrease as curvature rises, got "
                    f"{previous_v!r} at {previous_k!r} then {target!r} at {curvature!r}"
                )
        previous_k, previous_v = curvature, target
    if table[0][1] > speed.max_reference_speed_kmh:
        raise RewardConfigError(
            "speed.corner_speed_by_curvature's straight-line entry exceeds "
            f"speed.max_reference_speed_kmh ({table[0][1]} > {speed.max_reference_speed_kmh})"
        )


def _validate_stage_override(stage: int, override: Mapping[str, Any]) -> None:
    """Check a stage override's shape now, so a bad curriculum fails at load time."""
    for section_name, values in override.items():
        if section_name not in _SECTIONS:
            raise RewardConfigError(
                f"reward stage {stage} overrides unknown section {section_name!r}; "
                f"expected any of: {', '.join(sorted(_SECTIONS))}"
            )
        if not isinstance(values, Mapping):
            raise RewardConfigError(
                f"reward stage {stage} override for {section_name} must be a mapping, got "
                f"{type(values).__name__}"
            )
        known = set(_field_names(_SECTIONS[section_name]))
        unknown = sorted(set(values) - known)
        if unknown:
            raise RewardConfigError(
                f"reward stage {stage} sets unknown key(s) {', '.join(unknown)} in {section_name}"
            )


def _field_names(cls: type) -> tuple[str, ...]:
    import dataclasses

    if not dataclasses.is_dataclass(cls):
        return ()
    return tuple(f.name for f in dataclasses.fields(cls))


def _build(cls: type, data: Any, where: str) -> Any:
    """Instantiate a settings dataclass, converting the YAML shape first."""
    payload = _plain(data)
    if cls is SpeedSettings and isinstance(payload, Mapping):
        table = payload.get("corner_speed_by_curvature")
        if isinstance(table, Mapping):
            try:
                payload = dict(payload)
                payload["corner_speed_by_curvature"] = tuple(
                    (float(k), float(v)) for k, v in sorted(
                        table.items(), key=lambda kv: float(kv[0])
                    )
                )
            except (TypeError, ValueError) as exc:
                raise RewardConfigError(
                    f"{where}.corner_speed_by_curvature must map curvature to target speed, "
                    f"both numeric: {exc}"
                ) from exc
        elif isinstance(table, (list, tuple)):
            try:
                payload = dict(payload)
                payload["corner_speed_by_curvature"] = tuple(
                    (float(row[0]), float(row[1])) for row in table
                )
            except (TypeError, ValueError, IndexError) as exc:
                raise RewardConfigError(
                    f"{where}.corner_speed_by_curvature must be a list of "
                    f"[curvature, target_speed] pairs: {exc}"
                ) from exc
    if not isinstance(payload, Mapping):
        raise RewardConfigError(f"{where} must be a mapping, got {type(payload).__name__}")
    known = set(_field_names(cls))
    unknown = sorted(set(payload) - known)
    if unknown:
        raise RewardConfigError(
            f"unknown {where} config key(s): {', '.join(unknown)}; "
            f"expected any of: {', '.join(sorted(known))}"
        )
    try:
        return cls(**payload)  # type: ignore[arg-type]
    except TypeError as exc:
        raise RewardConfigError(f"invalid {where} configuration: {exc}") from exc


def _plain(value: Any) -> Any:
    """Unwrap a :class:`~apexrl.utils.config.Config` back into plain dicts and lists."""
    if isinstance(value, Config):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, Mapping):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_plain(v) for v in value]
    return value
