"""Ego-centric, track-relative observation vectors for F1 2021 driving policies.

Design rationale
----------------
The policy is a small MLP driven at telemetry rate (20 Hz by default), so the vector
has to be **fixed length, finite, and fixed-scale**. Three decisions follow from that:

1. **Everything is measured in the car's own frame.** ``TelemetryFrame`` already
   carries ``local_velocity`` and ``angular_velocity`` in car axes. Normalising
   those by a *fixed* reference speed makes the observation roughly speed-invariant,
   so one policy can hold a hairpin and a straight without retraining. Using world
   velocity instead would force the network to relearn the same physics at every
   corner.

2. **Track features are relative to the reference line, not the world.** Signed
   lateral offset, heading error and a look-ahead curvature profile are what turn
   a raw driving task into a lane-following task. The look-ahead profile is the
   single most valuable track feature: curvature at a *fixed* distance is useless
   (the distance varies with speed), so it is sampled at fixed *arc lengths* ahead.

3. **No running normalisation statistics.** A drifting mean/std silently rescales
   the input distribution and invalidates a trained policy. Every range here is a
   constant chosen from physics, validated at import, and exposed in the config.

The vector is laid out in named blocks so a reward function, a debug overlay or a
test can refer to a feature by name via :meth:`ObservationSpec.index` instead of a
magic integer that silently drifts when a feature is added.

Degradation
-----------
Geometry is optional, and the policy must never be handed a malformed vector because
it happened to spin off. With no provider attached, every track feature is zero and
``has_track`` is 0.

``has_track`` is therefore a *configuration* flag rather than a per-frame health
signal: :meth:`CurvatureProvider.projection_for` always answers with the nearest
point on the line, however far away the car is, whereas the provider's
``max_distance_m`` gate only applies to the curvature query itself. A car that has
left the circuit entirely still gets a projection, so it saturates
``lateral_offset`` at the Box bounds and drives ``off_track`` to 1, which is the
honest reading. Widening ``max_distance_m`` for the curvature query still matters
separately, because the look-ahead features come from that query.
"""

from __future__ import annotations

import dataclasses
import math
from dataclasses import dataclass
from typing import Sequence

import numpy as np
from gymnasium import spaces

from apexrl.control.actions import ControlAction
from apexrl.telemetry.base import TelemetryFrame
from apexrl.tracks.geometry import MAX_PLAUSIBLE_CURVATURE
from apexrl.tracks.provider import CurvatureProvider

__all__ = [
    "DEFAULT_LOOKAHEAD_M",
    "ObservationBuilder",
    "ObservationConfig",
    "ObservationError",
    "ObservationSpec",
]


class ObservationError(ValueError):
    """Raised when an observation configuration is self-inconsistent."""


#: Arc lengths, in metres ahead of the car, at which line curvature is sampled.
#:
#: Spacing widens with distance on purpose. The first few samples are what the car
#: must react to now; the far samples only need to hint at the next corner early
#: enough to plan a braking point, so they can afford a much coarser resolution.
DEFAULT_LOOKAHEAD_M: tuple[float, ...] = (5.0, 10.0, 20.0, 30.0, 50.0, 80.0, 120.0, 180.0)


@dataclass(frozen=True)
class ObservationConfig:
    """Fixed normalisation ranges and layout choices for the observation vector.

    Every field is a normalisation constant, not a tuning knob: it defines the
    meaning of the numbers the policy sees. Changing one invalidates any policy
    already trained, which is why they are validated strictly and never inferred
    from live data.
    """

    speed_max_kmh: float = 372.0
    yaw_rate_ref: float = 3.0
    steering_angle_ref_rad: float = 0.5
    lateral_accel_ref: float = 50.0
    rpm_ref: float = 15000.0
    gear_max: int = 8
    track_half_width_m: float = 8.0
    off_track_ref_m: float = 20.0
    max_curvature: float = MAX_PLAUSIBLE_CURVATURE
    lookahead_m: tuple[float, ...] = DEFAULT_LOOKAHEAD_M

    def __post_init__(self) -> None:
        for name in (
            "speed_max_kmh",
            "yaw_rate_ref",
            "steering_angle_ref_rad",
            "lateral_accel_ref",
            "rpm_ref",
            "track_half_width_m",
            "off_track_ref_m",
        ):
            value = getattr(self, name)
            if not math.isfinite(value) or value <= 0.0:
                raise ObservationError(f"{name} must be a positive finite number, got {value!r}")
        if not isinstance(self.gear_max, int) or isinstance(self.gear_max, bool) or self.gear_max < 1:
            raise ObservationError(f"gear_max must be a positive int, got {self.gear_max!r}")
        if not math.isfinite(self.max_curvature) or self.max_curvature <= 0.0:
            raise ObservationError(
                f"max_curvature must be a positive finite number, got {self.max_curvature!r}"
            )
        lookahead = tuple(self.lookahead_m)
        if not lookahead:
            raise ObservationError("lookahead_m must not be empty")
        if any(not math.isfinite(d) or d <= 0.0 for d in lookahead):
            raise ObservationError(f"every look-ahead distance must be positive, got {lookahead!r}")
        if list(lookahead) != sorted(lookahead):
            raise ObservationError(f"lookahead_m must be ascending, got {lookahead!r}")
        if len(set(lookahead)) != len(lookahead):
            raise ObservationError(f"lookahead_m must not repeat a distance, got {lookahead!r}")
        object.__setattr__(self, "lookahead_m", lookahead)

    @property
    def speed_ref_mps(self) -> float:
        """``speed_max_kmh`` in metres per second, the scale for velocity features."""
        return self.speed_max_kmh / 3.6

    def to_mapping(self) -> dict:
        """Every field as plain data, round-tripping through :meth:`from_mapping`.

        This is what keeps ``config/observation.yaml`` honest: a test can assert the
        shipped file and the dataclass defaults agree, instead of the two drifting apart
        because someone added a field to one and not the other.
        """
        return {f.name: getattr(self, f.name) for f in dataclasses.fields(self)}

    @classmethod
    def from_mapping(cls, data: dict) -> "ObservationConfig":
        """Build a config from a parsed YAML mapping, rejecting unknown keys.

        Silently ignoring a misspelled key would leave a policy trained on a
        different observation than the one it is fed, so an unknown key is an
        error rather than a default.
        """
        if not isinstance(data, dict):
            raise ObservationError(f"observation config must be a mapping, got {type(data).__name__}")
        known = {f.name for f in cls.__dataclass_fields__.values()}  # type: ignore[attr-defined]
        unknown = sorted(set(data) - known)
        if unknown:
            raise ObservationError(
                f"unknown observation config key(s): {', '.join(unknown)}; "
                f"expected any of: {', '.join(sorted(known))}"
            )
        if "lookahead_m" in data:
            value = data["lookahead_m"]
            if not isinstance(value, (list, tuple)):
                raise ObservationError("lookahead_m must be a list of distances")
            data = dict(data)
            data["lookahead_m"] = tuple(float(v) for v in value)
        return cls(**data)


@dataclass(frozen=True)
class ObservationSpec:
    """Named, ordered feature layout plus the Box bounds for each feature."""

    features: tuple[tuple[str, float, float], ...]
    config: ObservationConfig

    @classmethod
    def for_config(cls, config: ObservationConfig) -> "ObservationSpec":
        """Derive the layout implied by ``config``.

        The look-ahead block is generated from ``config.lookahead_m`` so the layout
        cannot drift out of sync with the configured distances.
        """
        c = config
        features: list[tuple[str, float, float]] = [
            ("velocity_forward", -1.0, 1.0),
            ("velocity_lateral", -1.0, 1.0),
            ("sideslip", -1.0, 1.0),
            ("yaw_rate", -1.0, 1.0),
            ("lateral_accel", -1.0, 1.0),
            ("steering_angle", -1.0, 1.0),
            ("gear", 0.0, 1.0),
            ("lateral_offset", -1.0, 1.0),
            ("heading_error", -1.0, 1.0),
            ("curvature", -1.0, 1.0),
            ("distance_to_line", 0.0, 1.0),
            ("has_track", 0.0, 1.0),
        ]
        for distance in c.lookahead_m:
            label = f"curvature_lookahead_{distance:g}m".replace(".", "p")
            features.append((label, -1.0, 1.0))
        features += [
            ("speed", 0.0, 1.0),
            ("rpm", 0.0, 1.0),
            ("drs", 0.0, 1.0),
            ("lap_progress", 0.0, 1.0),
            ("prev_steering", -1.0, 1.0),
            ("prev_throttle", 0.0, 1.0),
            ("prev_brake", 0.0, 1.0),
            ("off_track", 0.0, 1.0),
            ("lap_valid", 0.0, 1.0),
        ]
        return cls(features=tuple(features), config=c)

    @property
    def names(self) -> tuple[str, ...]:
        return tuple(name for name, _, _ in self.features)

    def index(self, name: str) -> int:
        """Position of feature ``name``, so callers never hard-code an offset."""
        try:
            return self.names.index(name)
        except ValueError as exc:
            raise ObservationError(f"unknown observation feature {name!r}") from exc

    def __len__(self) -> int:
        return len(self.features)

    def low(self) -> np.ndarray:
        return np.array([lo for _, lo, _ in self.features], dtype=np.float32)

    def high(self) -> np.ndarray:
        return np.array([hi for _, _, hi in self.features], dtype=np.float32)

    def space(self) -> spaces.Box:
        """The matching Gymnasium space, for use in a registered environment."""
        return spaces.Box(low=self.low(), high=self.high(), dtype=np.float32)


def _finite(value: float, default: float = 0.0) -> float:
    """Coerce a possibly-missing telemetry field to a finite float.

    Telemetry arrives from a network socket and is not guaranteed to be populated;
    an invalid frame must still produce a well-formed observation, not a NaN that
    silently poisons the policy's input layer.
    """
    try:
        result = float(value)
    except (TypeError, ValueError):
        return default
    return result if math.isfinite(result) else default


def _clamp(value: float, low: float, high: float) -> float:
    return low if value < low else high if value > high else value


class ObservationBuilder:
    """Builds a fixed-length observation vector from telemetry plus track geometry."""

    def __init__(
        self,
        config: ObservationConfig | None = None,
        provider: CurvatureProvider | None = None,
    ) -> None:
        """
        Args:
            config: Normalisation constants. Defaults to :class:`ObservationConfig`.
            provider: Optional track geometry. Without it, only the geometry-free
                features are populated and ``has_track`` stays 0.
        """
        self.config = config if config is not None else ObservationConfig()
        self.provider = provider
        self._spec = ObservationSpec.for_config(self.config)

    @property
    def spec(self) -> ObservationSpec:
        return self._spec

    @property
    def names(self) -> tuple[str, ...]:
        return self._spec.names

    @property
    def size(self) -> int:
        return len(self._spec)

    def space(self) -> spaces.Box:
        return self._spec.space()

    def build(
        self,
        frame: TelemetryFrame,
        previous_action: ControlAction | None = None,
    ) -> np.ndarray:
        """Return the observation for ``frame`` as a ``float32`` vector.

        Args:
            frame: Current telemetry. An invalid frame still yields a valid vector.
            previous_action: Action applied on the previous step, exposed so the
                policy can learn temporally consistent inputs. Stateless by design:
                the caller owns episode resets rather than hiding them in the builder.

        Returns:
            A ``float32`` vector of length :attr:`size`, finite, clipped to the Box
            bounds, with exactly the layout described by :attr:`spec`.
        """
        c = self.config
        out = np.zeros(len(self._spec), dtype=np.float32)

        vx = _finite(frame.local_velocity[0] if len(frame.local_velocity) > 0 else 0.0)
        vy = _finite(frame.local_velocity[1] if len(frame.local_velocity) > 1 else 0.0)
        yaw_rate = _finite(frame.angular_velocity[2] if len(frame.angular_velocity) > 2 else 0.0)
        lat_accel = _finite(frame.acceleration[1] if len(frame.acceleration) > 1 else 0.0)
        speed_kmh = _finite(frame.speed_kmh)
        steer_angle = _finite(frame.front_wheels_angle_rad)
        gear = _finite(frame.gear)
        rpm = _finite(frame.rpm)

        out[0] = vx / c.speed_ref_mps
        out[1] = vy / c.speed_ref_mps
        out[2] = math.atan2(vy, abs(vx) + 1.0) / (math.pi / 2.0)
        out[3] = yaw_rate / c.yaw_rate_ref
        out[4] = lat_accel / c.lateral_accel_ref
        out[5] = steer_angle / c.steering_angle_ref_rad
        out[6] = gear / c.gear_max

        projection = None
        if self.provider is not None:
            projection = self.provider.projection_for(frame)

        if projection is not None:
            lateral = _finite(projection.lateral_offset_m)
            distance = _finite(projection.distance_to_line_m, default=0.0)
            out[7] = lateral / c.track_half_width_m
            heading_error = projection.heading_error_rad
            out[8] = 0.0 if heading_error is None else _finite(heading_error) / math.pi
            out[9] = _finite(projection.curvature) / c.max_curvature
            out[10] = distance / c.off_track_ref_m
            out[11] = 1.0
            base_s = _finite(projection.s_m)
            for offset, distance_ahead in enumerate(c.lookahead_m):
                index = 12 + offset
                out[index] = self._lookahead_curvature(base_s, distance_ahead)

        out[12 + len(c.lookahead_m)] = speed_kmh / c.speed_max_kmh
        out[13 + len(c.lookahead_m)] = rpm / c.rpm_ref
        out[14 + len(c.lookahead_m)] = 1.0 if _finite(frame.drs) > 0.5 else 0.0
        out[15 + len(c.lookahead_m)] = _finite(frame.lap_percentage) / 100.0

        action = previous_action if previous_action is not None else ControlAction()
        tail = 16 + len(c.lookahead_m)
        out[tail] = _finite(action.steering)
        out[tail + 1] = _finite(action.throttle)
        out[tail + 2] = _finite(action.brake)

        off_track = bool(self.provider is not None and projection is not None
                         and out[10] >= 1.0)
        out[tail + 3] = 1.0 if off_track else 0.0
        out[tail + 4] = 1.0 if frame.lap_valid else 0.0

        np.clip(out, self._spec.low(), self._spec.high(), out=out)
        return out

    def _lookahead_curvature(self, s_m: float, distance_m: float) -> float:
        """Curvature ``distance_m`` ahead of ``s_m``, normalised by ``max_curvature``.

        Any provider error is absorbed as "straight ahead" rather than propagated:
        one bad geometry sample should degrade a single feature, not end the episode.
        """
        provider = self.provider
        assert provider is not None
        try:
            value = provider.curvature_at_s(s_m + distance_m)
        except Exception:
            value = 0.0
        return _finite(value) / self.config.max_curvature
