"""Transport-agnostic telemetry interface.

Every telemetry producer in APEXRL - the live F1 2021 UDP stream, a recorded
session, and the mock simulator - returns the same :class:`TelemetryFrame`. That is
what lets the Gymnasium environment, the reward function and the lap/sector managers
be written once and validated in mock mode before the game ever runs.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

#: Mode label stamped on frames produced without the game running.
MOCK_MODE = "MOCK"
#: Mode label stamped on frames produced by a real F1 2021 UDP stream.
LIVE_MODE = "LIVE"


@dataclass
class TelemetryFrame:
    """One coherent, synchronised sample of everything APEXRL needs to drive.

    All times are seconds unless the field name says otherwise. All normalised
    control inputs are in the same units the F1 2021 game reports, so the values are
    directly comparable with real telemetry.

    A frame is *valid* only when the mandatory driving fields are present and
    physically plausible. The environment refuses to act on an invalid frame, which
    is what triggers the AI-disengage safety path.

    Attributes:
        session_time_s: In-game session clock.
        speed_kmh: Car speed from ``m_speed``.
        throttle: Throttle application, 0..1.
        brake: Brake application, 0..1.
        steering: Steering position, -1 (full left) .. 1 (full right).
        gear: ``m_gear``; -1 reverse, 0 neutral, 1..8 forward.
        rpm: Engine RPM.
        drs: 1 when DRS is active.
        clutch: Clutch application, 0..100.
        lap_distance_m: Distance around the current lap, metres. Negative before the
            start line is first crossed.
        lap_percentage: Lap progress in 0..1, derived from track length and lap distance.
        current_lap_num: ``m_currentLapNum``.
        sector: 0, 1 or 2.
        current_lap_time_s: Running lap time.
        last_lap_time_s: Completed previous lap time, ``None`` if unset.
        best_lap_time_s: Session best as reported by the game, ``None`` if unset.
        sector_times_s: Sector times for the *current* lap as the game reports them.
        world_position: World-space ``(x, y, z)`` position.
        local_velocity: Car-local velocity ``(x, y, z)``.
        world_velocity: World-space velocity ``(x, y, z)``.
        yaw_rad, pitch_rad, roll_rad: Body attitude.
        angular_velocity: Angular velocity ``(x, y, z)``.
        acceleration: Body-frame acceleration ``(vertical, lateral, longitudinal)`` in g.
        wheel_speed_kph: Per-wheel speed, ordered RL, RR, FL, FR.
        wheel_slip: Per-wheel slip ratio, ordered RL, RR, FL, FR.
        surface_types: Per-wheel surface id from ``m_surfaceType``.
        pit_status: ``m_pitStatus``.
        track_id: ``m_trackId``.
        track_length_m: ``m_trackLength``.
        session_type: ``m_sessionType``.
        weather: ``m_weather``.
        total_laps: ``m_totalLaps``.
        lap_valid: ``True`` when the game does not flag the current lap invalid.
        driver_status: ``m_driverStatus``.
        tyre_compound: Resolved ``m_actualTyreCompound`` name.
        fuel_in_tank_kg: ``m_fuelInTank``.
        fuel_remaining_laps: ``m_fuelRemainingLaps``.
        ers_store_energy: ``m_ersStoreEnergy`` in joules.
        damage: Aggregate damage summary for the car.
        engine_damage: ``m_engineDamage``, 0..1.
        engine_temperature_c: ``m_engineTemperature`` in celsius.
        tyre_surface_temperature_c: Per-wheel ``m_tyresSurfaceTemperature``.
        tyre_internal_temperature_c: Per-wheel ``m_tyresInnerTemperature`` (carcass).
        tyre_wear: Per-wheel ``m_tyresWear``, fractional 0..255.
        tyre_pressure: Per-wheel ``m_tyresPressure``, psi.
        ers_mode: ``m_ersDeploymentMode``, 0 none / 1 medium / 2 hotlap / 3 overtake.
        host_monotonic_s: Host ``time.monotonic()`` when produced, 0.0 if unstamped.
        host_unix_s: Host ``time.time()`` when produced, 0.0 if unstamped.
        curvature: Track curvature at the car's position, 1/m. Derived from the
            configured track geometry, never handed to the policy as future
            information. ``None`` means the car is not on the reference line, or no
            geometry is loaded, or the measurement failed; it is deliberately not
            ``0.0``, because a car off the line is not on a straight and a reward or
            observation that cannot tell those apart will treat a trip through the
            gravel as a gentle straight.
        valid: Whether this frame passed validation.
        invalid_reason: Why the frame was rejected, if it was.
        mode: :data:`MOCK_MODE` or :data:`LIVE_MODE`.
        source: Human-readable producer name, e.g. ``"f1_2021_udp"`` or ``"mock"``.
        extra: Free-form additional data for analysis and plotting.
    """

    # ---- car controls (the fields a driver can influence)
    speed_kmh: float = 0.0
    throttle: float = 0.0
    brake: float = 0.0
    steering: float = 0.0
    gear: int = 0
    rpm: float = 0.0
    drs: int = 0
    clutch: int = 0

    # ---- lap / track progress
    lap_distance_m: float = 0.0
    lap_percentage: float = 0.0
    current_lap_num: int = 0
    sector: int = 0
    current_lap_time_s: float = 0.0
    last_lap_time_s: float | None = None
    best_lap_time_s: float | None = None
    sector_times_s: tuple[float | None, float | None, float | None] = (None, None, None)
    total_distance_m: float = 0.0

    # ---- session
    session_time_s: float = 0.0
    session_type: int = 0
    track_id: int = -1
    track_length_m: float = 0.0
    weather: int = 0
    total_laps: int = 0
    pit_status: int = 0
    driver_status: int = 4
    lap_valid: bool = True

    # ---- motion
    world_position: tuple[float, float, float] = (0.0, 0.0, 0.0)
    local_velocity: tuple[float, float, float] = (0.0, 0.0, 0.0)
    world_velocity: tuple[float, float, float] = (0.0, 0.0, 0.0)
    yaw_rad: float = 0.0
    pitch_rad: float = 0.0
    roll_rad: float = 0.0
    angular_velocity: tuple[float, float, float] = (0.0, 0.0, 0.0)
    acceleration: tuple[float, float, float] = (0.0, 0.0, 0.0)
    front_wheels_angle_rad: float = 0.0

    # ---- wheels
    wheel_speed_kph: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 0.0)
    wheel_slip: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 0.0)
    surface_types: tuple[int, int, int, int] = (0, 0, 0, 0)

    # ---- status
    tyre_compound: str = "unknown"
    fuel_in_tank_kg: float = 0.0
    fuel_remaining_laps: float = 0.0
    ers_store_energy: float = 0.0
    damage: dict[str, Any] = field(default_factory=dict)

    # ---- engine and drivetrain health
    # Tyre and engine temperature are the two numbers that decide whether a long stint
    # is survivable, so they are modelled directly. They are monitoring values rather
    # than control inputs: nothing the policy does this instant changes them, so they
    # belong in analysis and long-horizon reward, not in a per-step control observation.
    engine_damage: float = 0.0
    engine_temperature_c: float = 0.0

    # ---- tyres, per wheel (RL, RR, FL, FR)
    # Both surface and internal (carcass) temperature are kept: the surface reading can
    # look healthy while the core is cooking, and only the core temperature actually
    # degrades a tyre. ``m_tyresWear`` is fractional on the wire, so this stays float
    # rather than being truncated to an int.
    #
    # F1 2021 exposes no per-tyre status bitfield and no tyre-life counter, so those are
    # deliberately absent rather than modelled as fields that would always read 0.
    tyre_surface_temperature_c: tuple[int, int, int, int] = (0, 0, 0, 0)
    tyre_internal_temperature_c: tuple[int, int, int, int] = (0, 0, 0, 0)
    tyre_wear: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 0.0)
    tyre_pressure: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 0.0)

    # ---- energy deployment
    # Stored energy alone cannot say whether the car is currently harvesting or
    # deploying, and the two call for opposite driving responses, so the mode is
    # carried alongside the level.
    ers_mode: int = 0

    # ---- host timing
    # The in-game clocks (``session_time_s``, lap and sector times) are the car's view
    # of time and reset when a session restarts, so they cannot order or age host-side
    # data. These two are stamped by the producer, not by the game:
    # ``host_monotonic_s`` is only meaningful within one process and is what deltas and
    # rates are computed from, while ``host_unix_s`` is wall-clock epoch seconds and is
    # what a recording carries so sessions stay orderable across restarts and joinable
    # against the logs. Both default to 0.0 meaning "not stamped" so a hand-built frame
    # stays safe and callers can detect the difference.
    host_monotonic_s: float = 0.0
    host_unix_s: float = 0.0

    # ---- derived track geometry
    curvature: float | None = None

    # ---- provenance and validity
    valid: bool = True
    invalid_reason: str | None = None
    mode: str = MOCK_MODE
    source: str = "unknown"
    extra: dict[str, Any] = field(default_factory=dict)

    # ------------------------------------------------------------------ helpers
    @property
    def speed_ms(self) -> float:
        """Speed in metres per second."""
        return self.speed_kmh / 3.6

    @property
    def local_speed_ms(self) -> float:
        """Forward speed along the car's own x axis, m/s."""
        return self.local_velocity[0]

    @property
    def lateral_g(self) -> float:
        """Lateral acceleration in g (absolute value)."""
        return abs(self.acceleration[1])

    @property
    def longitudinal_g(self) -> float:
        """Longitudinal acceleration in g, positive under acceleration."""
        return self.acceleration[2]

    @property
    def is_reverse(self) -> bool:
        """Whether the car is genuinely moving backwards along its own x axis."""
        return self.gear < 0 or self.local_velocity[0] < -1.0

    @property
    def in_pit_lane(self) -> bool:
        """Whether the car is pitting or in the pit area."""
        return self.pit_status in (1, 2)

    @property
    def on_racing_surface(self) -> bool:
        """Whether every wheel is on a surface considered part of the track."""
        from apexrl.telemetry.f1_2021.packets import GOOD_SURFACES

        return all(s in {int(x) for x in GOOD_SURFACES} for s in self.surface_types)

    def worst_surface(self) -> int:
        """Id of the least grippy surface currently under a wheel.

        Ranked by grip rather than by id, because the F1 surface ids are not ordered
        by quality: ``RIDGED`` (11) grips far better than ``GRASS`` (7).
        """
        from apexrl.telemetry.f1_2021.packets import worst_surface_id

        return worst_surface_id(self.surface_types)

    def worst_surface_severity(self) -> int:
        """Grip rank of :meth:`worst_surface`, where 0 is tarmac and higher is worse."""
        from apexrl.telemetry.f1_2021.packets import surface_severity

        return surface_severity(self.worst_surface())

    def copy(self) -> "TelemetryFrame":
        """Shallow copy; used by the recorder so history is not aliased."""
        import dataclasses

        return dataclasses.replace(self)

    @property
    def is_stamped(self) -> bool:
        """Whether a producer has attached host timing to this frame."""
        return self.host_monotonic_s > 0.0 or self.host_unix_s > 0.0

    def stamp(self, *, monotonic_s: float | None = None, unix_s: float | None = None) -> "TelemetryFrame":
        """Attach host timing to this frame and return it, for fluent use.

        Args:
            monotonic_s: ``time.monotonic()`` value. Read from the clock when omitted.
            unix_s: ``time.time()`` value. Read from the clock when omitted.

        Passing explicit values is what the tests and the replay path use, so a
        recording round-trips with the timing it was captured with rather than the
        timing of the replay. The frame is mutated in place and returned; callers that
        must not touch the live frame should :meth:`copy` first.
        """
        import time

        self.host_monotonic_s = (
            time.monotonic() if monotonic_s is None else float(monotonic_s)
        )
        self.host_unix_s = time.time() if unix_s is None else float(unix_s)
        return self

    def age_s(self, now_monotonic_s: float | None = None) -> float | None:
        """Seconds since this frame was stamped, or ``None`` if it was never stamped.

        Returns ``None`` rather than a huge number for an unstamped frame so callers
        cannot mistake "no timestamp" for "very old data" and shut the car down.
        """
        if self.host_monotonic_s <= 0.0:
            return None
        import time

        now = time.monotonic() if now_monotonic_s is None else float(now_monotonic_s)
        return max(0.0, now - self.host_monotonic_s)


class TelemetrySource(ABC):
    """Abstract producer of :class:`TelemetryFrame` objects.

    Implementations exist for the live UDP stream, recorded sessions and the mock
    simulator. The environment only ever talks to this interface.
    """

    #: Short label for the operating mode, e.g. ``"MOCK"`` or ``"LIVE"``.
    mode: str = "UNKNOWN"

    @property
    @abstractmethod
    def connected(self) -> bool:
        """Whether the source is currently producing usable data."""

    @abstractmethod
    def read(self, timeout_s: float | None = None) -> TelemetryFrame | None:
        """Return the newest frame, or ``None`` if none is available.

        Args:
            timeout_s: Maximum time to wait for data. ``None`` means do not block.
        """

    @abstractmethod
    def close(self) -> None:
        """Release any resources held by the source."""

    def describe(self) -> str:
        """Human-readable one-line description, used in logs and the dashboard."""
        return f"{type(self).__name__} (mode={self.mode}, connected={self.connected})"

    def __enter__(self) -> "TelemetrySource":
        return self

    def __exit__(self, *exc_info: object) -> None:
        self.close()
