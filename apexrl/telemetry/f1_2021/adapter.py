"""F1 2021 packet stream -> :class:`TelemetryFrame` fusion.

F1 2021 sends twelve packet types at different rates, and most describe a *different
car* than the one being driven. Turning that into a single coherent frame is the
whole job of this module:

===========================  =======  ==========================================
Packet                       Rate     Used for
===========================  =======  ==========================================
Motion (0)                   44 Hz    Position, attitude, wheel speed and slip
Car Telemetry (6)            ~20 Hz   Speed, throttle, brake, steer, gear, RPM
Lap Data (2)                 ~10 Hz   Lap times, sector, pit status, validity
Car Status (7)               ~10 Hz   Fuel, ERS, tyre compound, driver status
Car Damage (10)              ~10 Hz   Damage summary
Car Setups (5)               0.2 Hz   Aero, brake bias, static tyre pressures
Session (1)                  0.2 Hz   Track id/length, weather, session type
Participants (4)             0.2 Hz   Names, race numbers
Lobby Info (9)               on join  Which car is the player's
===========================  =======  ==========================================

A frame is emitted when a Motion packet arrives, because Motion is the fastest
stream and therefore the only one usable as a control-loop tick. Every other packet
is cached and folded in as it arrives, so a 10 Hz value is reused across several
Motion ticks without being resampled or interpolated. Nothing is extrapolated: if a
required packet has never arrived or has gone stale, the frame is marked invalid and
the environment will not act on it.

Two F1 2021 details this module is explicit about, because both are easy to get wrong:

* Car Telemetry's ``m_throttle``, ``m_brake`` and ``m_steer`` are ``float`` fields
  documented as 0-100 and -100..100, but the values some builds send are already
  normalised to 0..1 and -1..1. :class:`ControlScale` detects which scale is in use
  from the data and logs the decision, rather than assuming one.
* Per-wheel speed, slip and surface type are *not* per-car fields in F1 2021. Speed
  and slip live in the Motion packet's player block, and surface type lives in Car
  Telemetry. They only became per-car in F1 2022 with the Tyre Sets packet.
"""

from __future__ import annotations

import math
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Protocol

from apexrl.telemetry.base import LIVE_MODE, TelemetryFrame
from apexrl.telemetry.f1_2021 import packets as P
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)

#: A provider that maps a world position to signed track curvature in 1/m. It returns
#: ``None`` when the car is not on the reference line, which is carried into the frame as
#: ``None`` rather than being flattened to a straight.
#: Implemented by the track-geometry module and injected here, so the telemetry layer
#: never needs to know how curvature is computed.
CurvatureProvider = Callable[[float, float, float], float | None]


class TrackGeometryProvider(Protocol):
    """The slice of track geometry the adapter depends on."""

    def curvature_at(self, position: tuple[float, float, float]) -> float:
        """Signed curvature in 1/m at a world position; negative means right-hand."""


#: Seconds a cached packet may go without an update before it is considered stale.
#: The default tolerates a handful of dropped packets, which a Wi-Fi telemetry link
#: does produce, while still catching a dead stream quickly enough to disengage AI.
DEFAULT_STALE_AFTER_S = {
    "car_telemetry": 0.50,
    "lap_data": 0.50,
    "car_status": 0.50,
    "car_damage": 1.00,
    "car_setup": 30.0,
    "session": 30.0,
    "participants": 30.0,
    "lobby": 60.0,
    "event": 60.0,
}

#: Physical sanity bounds. A value outside these means the stream is corrupt, not
#: that the car did something remarkable, and must never reach the controller.
MAX_PLAUSIBLE_SPEED_KMH = 400.0
MAX_PLAUSIBLE_RPM = 20_000.0
MAX_PLAUSIBLE_TRACK_LENGTH_M = 25_000.0


class ControlScale:
    """Detects whether control inputs arrive on a 0-100 scale or a 0-1 scale.

    The F1 2021 specification documents ``m_throttle``/``m_brake``/``m_steer`` as
    floats on a percentage scale, but normalised values are also seen in practice.
    Rather than silently producing an agent that applies full throttle whenever it
    means 1%, the adapter watches the raw values and switches once, loudly.

    The detected divisors are exposed so a session report can show exactly which
    interpretation was used, and can be forced from configuration.
    """

    #: Above this raw value a signal is unambiguously on the percentage scale.
    PERCENT_SCALE_THRESHOLD = 1.5

    def __init__(self, *, forced: str | None = None):
        """
        Args:
            forced: ``"percent"``, ``"normalized"``, or ``None`` to auto-detect.
        """
        self.forced = forced
        self.throttle_divisor = 100.0
        self.brake_divisor = 100.0
        self.steer_divisor = 100.0
        self.samples = 0
        self._seen_above_threshold = False
        self._seen_within_unit = False
        self._settled = forced is not None
        if forced == "normalized":
            self._apply_normalized()

    def _apply_normalized(self) -> None:
        self.throttle_divisor = 1.0
        self.brake_divisor = 1.0
        self.steer_divisor = 1.0

    def observe(self, throttle: float, brake: float, steer: float) -> None:
        """Feed one raw sample and possibly switch interpretation.

        Args:
            throttle: Raw ``m_throttle``.
            brake: Raw ``m_brake``.
            steer: Raw ``m_steer``.
        """
        if self._settled:
            return
        self.samples += 1
        peak = max(abs(throttle), abs(brake), abs(steer))
        if peak > self.PERCENT_SCALE_THRESHOLD:
            self._seen_above_threshold = True
        elif peak > 0.02:
            self._seen_within_unit = True

        # Only switch once there is enough evidence in both directions, so a single
        # odd sample cannot flip the interpretation mid-corner.
        if self.samples >= 50 and self._seen_within_unit and not self._seen_above_threshold:
            self._apply_normalized()
            self._settled = True
            _log.warning(
                "Car Telemetry control inputs look normalised: after %d samples the "
                "largest throttle/brake/steer magnitude was %.2f, never above %.1f. "
                "Interpreting them as 0-1 / -1..1 rather than 0-100. If the car does "
                "not respond as expected, set telemetry.control_scale explicitly.",
                self.samples,
                peak,
                self.PERCENT_SCALE_THRESHOLD,
            )

    def describe(self) -> str:
        """One-line description of the interpretation in force."""
        mode = "normalized 0-1" if self.throttle_divisor == 1.0 else "percent 0-100"
        return f"ControlScale({mode}, settled={self._settled}, samples={self.samples})"


@dataclass
class F1TelemetrySnapshot:
    """Everything the adapter currently knows about the running session.

    Attributes:
        header: Most recent packet header, carrying frame and session identity.
        player_car_index: Resolved index of the car being driven, or ``None``.
        session: Decoded Session packet body, or ``None``.
        frame: The most recent emitted :class:`TelemetryFrame`.
    """

    header: Any | None = None
    player_car_index: int | None = None
    session: Any | None = None
    frame: TelemetryFrame | None = None
    last_event: Any | None = None
    car_names: dict[int, str] = field(default_factory=dict)
    player_name: str | None = None


class F1_2021Adapter:
    """Fuses an F1 2021 packet stream into telemetry frames.

    Args:
        curvature_provider: Optional callable ``(x, y, z) -> curvature`` so frames
            carry the signed curvature the reward function and observations use.
        stale_after_s: Per-input staleness budgets in seconds.
        control_scale: ``"percent"``, ``"normalized"``, or ``None`` to auto-detect
            how the game scales throttle, brake and steer.
    """

    def __init__(
        self,
        *,
        curvature_provider: CurvatureProvider | None = None,
        stale_after_s: dict[str, float] | None = None,
        control_scale: str | None = None,
    ):
        self.curvature_provider = curvature_provider
        self.stale_after_s = {**DEFAULT_STALE_AFTER_S, **(stale_after_s or {})}
        self.scale = ControlScale(forced=control_scale)

        self.snapshot = F1TelemetrySnapshot()
        self.frames_emitted = 0
        self.invalid_frames = 0
        self.session_uid: int | None = None

        self._motion: Any | None = None
        self._car_telemetry: Any | None = None
        self._lap_data: Any | None = None
        self._car_status: Any | None = None
        self._car_setup: Any | None = None
        self._car_damage: Any | None = None
        self._participants: Any | None = None
        self._lobby: Any | None = None
        self._seen: dict[str, float] = {}

    # ------------------------------------------------------------------ ingest
    def process(self, packet: Any) -> TelemetryFrame | None:
        """Consume one decoded packet.

        Args:
            packet: A packet object from
                :func:`~apexrl.telemetry.f1_2021.parser.decode_packet`.

        Returns:
            A new :class:`TelemetryFrame` when the packet was a Motion packet (the
            control-loop tick), otherwise ``None``.
        """
        if packet is None:
            return None
        header = getattr(packet, "header", None)
        if header is None:
            return None

        if self.session_uid is not None and header.m_sessionUID != self.session_uid:
            _log.info(
                "New session (m_sessionUID %d -> %d); clearing cached state",
                self.session_uid,
                header.m_sessionUID,
            )
            self.reset()
        self.session_uid = header.m_sessionUID
        self.snapshot.header = header

        packet_id = header.m_packetId
        now = time.monotonic()

        if packet_id == P.PacketId.MOTION:
            self._motion = packet
            self._seen["motion"] = now
        elif packet_id == P.PacketId.CAR_TELEMETRY:
            self._car_telemetry = packet
            self._seen["car_telemetry"] = now
        elif packet_id == P.PacketId.LAP_DATA:
            self._lap_data = packet
            self._seen["lap_data"] = now
        elif packet_id == P.PacketId.CAR_STATUS:
            self._car_status = packet
            self._seen["car_status"] = now
        elif packet_id == P.PacketId.CAR_SETUPS:
            self._car_setup = packet
            self._seen["car_setup"] = now
        elif packet_id == P.PacketId.CAR_DAMAGE:
            self._car_damage = packet
            self._seen["car_damage"] = now
        elif packet_id == P.PacketId.PARTICIPANTS:
            self._participants = packet
            self._seen["participants"] = now
            self._cache_participants()
        elif packet_id == P.PacketId.SESSION:
            self.snapshot.session = packet.body
            self._seen["session"] = now
        elif packet_id == P.PacketId.LOBBY_INFO:
            self._lobby = packet
            self._seen["lobby"] = now
        elif packet_id == P.PacketId.EVENT:
            self.snapshot.last_event = packet
            self._seen["event"] = now
            self._handle_event(packet)
        else:
            return None

        self._resolve_player_index(header)

        # Motion is the control-loop tick: only it produces a frame.
        return self._emit_frame(now) if packet_id == P.PacketId.MOTION else None

    def process_datagram(self, data: bytes, *, strict: bool = False) -> TelemetryFrame | None:
        """Decode and consume one raw datagram.

        Convenience wrapper so the UDP receiver can be handed a single callable. A
        datagram that fails to decode is counted by the parser and dropped here.

        Args:
            data: Raw UDP payload.
            strict: Enforce exact documented packet sizes.

        Returns:
            A frame for Motion datagrams, otherwise ``None``.
        """
        from apexrl.telemetry.f1_2021.parser import F1PacketParser

        if not hasattr(self, "_parser"):
            self._parser = F1PacketParser(strict=strict)
        packet = self._parser.parse(data)
        return self.process(packet) if packet is not None else None

    # ------------------------------------------------------- player car index
    def _resolve_player_index(self, header: Any) -> None:
        """Determine which of the 22 cars the local player is driving.

        Priority is the Participants packet's ``m_yourTelemetry`` flag, which marks
        the car whose telemetry the game is sending for this client. The header's
        ``m_playerCarIndex`` is the fallback.
        """
        if self._participants is not None:
            for index, entry in enumerate(self._participants.participants):
                if int(getattr(entry, "m_yourTelemetry", 0)) == 1:
                    if self.snapshot.player_car_index != index:
                        _log.info("Player car is index %d (from Participants)", index)
                    self.snapshot.player_car_index = index
                    return
        if header.m_playerCarIndex != P.NO_CAR_INDEX:
            self.snapshot.player_car_index = int(header.m_playerCarIndex)

    @property
    def player_car_index(self) -> int:
        """Index of the player's car, defaulting to 0 before it is known."""
        return 0 if self.snapshot.player_car_index is None else self.snapshot.player_car_index

    # ------------------------------------------------------------- frame build
    def _is_stale(self, key: str, now: float) -> bool:
        last = self._seen.get(key)
        if last is None:
            return True
        return (now - last) > self.stale_after_s.get(key, 1.0)

    def _car(self, packet: Any, attribute: str) -> Any | None:
        """Index the player's car out of a per-car packet, bounds-checked.

        Args:
            packet: A decoded per-car packet, or ``None``.
            attribute: Name of the tuple attribute holding the 22 car entries.

        Returns:
            The player's entry, or ``None`` if the index is out of range.
        """
        if packet is None:
            return None
        entries = getattr(packet, attribute, None)
        if not entries:
            return None
        index = self.player_car_index
        if not 0 <= index < len(entries):
            _log.warning(
                "Player car index %d is outside the %d cars in this packet; ignoring it",
                index,
                len(entries),
            )
            return None
        return entries[index]

    def _emit_frame(self, now: float) -> TelemetryFrame:
        """Build one telemetry frame from the cached packet set."""
        reasons: list[str] = []

        car_motion = self._car(self._motion, "car_motion_data")
        player_block = getattr(self._motion, "player_block", None)
        car_telemetry = self._car(self._car_telemetry, "car_telemetry_data")
        lap_data = self._car(self._lap_data, "car_lap_data")
        car_status = self._car(self._car_status, "car_status_data")
        car_setup = self._car(self._car_setup, "car_setups")
        car_damage = self._car(self._car_damage, "car_damage_data")

        if car_motion is None or player_block is None:
            reasons.append("motion data missing for the player car")
        if self._is_stale("car_telemetry", now):
            reasons.append("car telemetry missing or stale")
        if self._is_stale("lap_data", now):
            reasons.append("lap data missing or stale")

        frame = TelemetryFrame(mode=LIVE_MODE, source="f1_2021_udp", valid=not reasons)
        if reasons:
            frame.invalid_reason = "; ".join(reasons)
            self.invalid_frames += 1

        # The Motion packet is the only one that arrives every frame, so it is the
        # natural clock for the whole fused frame.
        header = self.snapshot.header
        if header is not None:
            frame.session_time_s = float(header.m_sessionTime)

        self._fill_motion(frame, car_motion, player_block)
        self._fill_controls(frame, car_telemetry)
        self._fill_lap(frame, lap_data)
        self._fill_status(frame, car_status, now)
        self._fill_setup(frame, car_setup)
        self._fill_damage(frame, car_damage)
        self._fill_session(frame)
        self._fill_derived(frame)

        problems = self._validate(frame)
        if problems:
            prefix = [frame.invalid_reason] if frame.invalid_reason else []
            frame.invalid_reason = "; ".join(prefix + problems)
            frame.valid = False
            self.invalid_frames += 1

        self.snapshot.frame = frame
        self.frames_emitted += 1
        # `now` is the host monotonic clock read when this datagram was processed, which
        # is the honest moment to attach: it is when the data arrived, not when the frame
        # happened to be assembled. Wall-clock is added here so a recording of a live
        # session stays orderable against logs and other sessions.
        frame.host_monotonic_s = float(now)
        frame.host_unix_s = time.time()
        return frame

    # ------------------------------------------------------------ field groups
    def _fill_motion(self, frame: TelemetryFrame, car: Any, block: Any) -> None:
        """Copy position, attitude and player-only wheel data into the frame."""
        if car is not None:
            frame.world_position = (
                float(car.m_worldPositionX),
                float(car.m_worldPositionY),
                float(car.m_worldPositionZ),
            )
            frame.world_velocity = (
                float(car.m_worldVelocityX),
                float(car.m_worldVelocityY),
                float(car.m_worldVelocityZ),
            )
            frame.yaw_rad = float(car.m_yaw)
            frame.pitch_rad = float(car.m_pitch)
            frame.roll_rad = float(car.m_roll)
        if block is not None:
            frame.local_velocity = (
                float(block.m_localVelocityX),
                float(block.m_localVelocityY),
                float(block.m_localVelocityZ),
            )
            frame.angular_velocity = (
                float(block.m_angularVelocityX),
                float(block.m_angularVelocityY),
                float(block.m_angularVelocityZ),
            )
            frame.front_wheels_angle_rad = float(block.m_frontWheelsAngle)
            # F1 2021 reports these for the player's car only, in the Motion packet.
            frame.wheel_speed_kph = tuple(float(v) for v in block.m_wheelSpeed)
            frame.wheel_slip = tuple(float(v) for v in block.m_wheelSlip)
        if car is not None:
            # Linear acceleration comes from the per-car g-force, which is *not* the
            # same thing as the player block's angular acceleration. Ordering matches
            # TelemetryFrame.acceleration: (vertical, lateral, longitudinal).
            frame.acceleration = (
                float(car.m_gForceVertical),
                float(car.m_gForceLateral),
                float(car.m_gForceLongitudinal),
            )

    def _fill_controls(self, frame: TelemetryFrame, car: Any) -> None:
        """Copy speed, pedals, steering, gear and RPM into the frame."""
        if car is None:
            return
        raw_throttle = float(car.m_throttle)
        raw_brake = float(car.m_brake)
        raw_steer = float(car.m_steer)
        self.scale.observe(raw_throttle, raw_brake, raw_steer)
        frame.speed_kmh = float(car.m_speed)
        frame.throttle = raw_throttle / self.scale.throttle_divisor
        frame.brake = raw_brake / self.scale.brake_divisor
        frame.steering = raw_steer / self.scale.steer_divisor
        frame.gear = int(car.m_gear)
        frame.rpm = float(car.m_engineRPM)
        frame.clutch = int(car.m_clutch)
        frame.drs = int(car.m_drs)
        # Per-wheel surface type is a Car Telemetry field in F1 2021.
        frame.surface_types = tuple(int(v) for v in car.m_surfaceType)
        frame.extra["rev_lights_percent"] = int(car.m_revLightsPercent)
        frame.extra["brakes_temperature"] = tuple(
            int(v) for v in car.m_brakesTemperature
        )
        # Tyre temperatures, pressure and engine temperature are promoted to first-class
        # fields. They are deliberately *not* mirrored into ``extra`` any more: two
        # copies of one value can drift apart, and a recording would carry the data
        # twice. The canonical field is the only copy.
        frame.tyre_surface_temperature_c = tuple(
            int(v) for v in car.m_tyresSurfaceTemperature
        )
        frame.tyre_pressure = tuple(float(v) for v in car.m_tyresPressure)
        frame.engine_temperature_c = int(car.m_engineTemperature)
        # m_tyresInnerTemperature is the carcass temperature, which is what actually
        # degrades a tyre; the surface reading alone can look healthy while the core is
        # cooking. F1 2021 has no per-tyre status bitfield and no gear-clutch field
        # (both arrived in later titles), so those are left out rather than faked.
        frame.tyre_internal_temperature_c = tuple(
            int(v) for v in car.m_tyresInnerTemperature
        )

    def _fill_lap(self, frame: TelemetryFrame, car: Any) -> None:
        """Copy lap times, sector, pit state and lap progress into the frame."""
        if car is None:
            return
        frame.current_lap_time_s = _ms_to_s(car.m_currentLapTimeInMS) or 0.0
        frame.last_lap_time_s = _ms_to_s(car.m_lastLapTimeInMS)
        frame.current_lap_num = int(car.m_currentLapNum)
        frame.sector = max(0, min(2, int(car.m_sector) - 1))
        frame.pit_status = int(car.m_pitStatus)
        frame.lap_valid = int(car.m_currentLapInvalid) == 0
        frame.driver_status = int(car.m_driverStatus)
        # m_lapDistance is the distance into the current lap and is negative until the
        # start line is first crossed, so no integration is needed anywhere.
        frame.lap_distance_m = float(car.m_lapDistance)
        frame.total_distance_m = float(car.m_totalDistance)
        # F1 2021 reports only the first two sector times per lap; the third is
        # derived by the lap manager from the whole lap.
        frame.sector_times_s = (
            _ms_to_s(car.m_sector1TimeInMS),
            _ms_to_s(car.m_sector2TimeInMS),
            None,
        )
        frame.extra["car_position"] = int(car.m_carPosition)
        frame.extra["grid_position"] = int(car.m_gridPosition)
        frame.extra["pit_stops"] = int(car.m_numPitStops)
        frame.extra["penalties"] = int(car.m_penalties)
        frame.extra["result_status"] = int(car.m_resultStatus)
        frame.extra["in_pit_lane"] = bool(car.m_pitLaneTimerActive)

    def _fill_status(self, frame: TelemetryFrame, car: Any, now: float) -> None:
        """Copy fuel, ERS, tyre compound and DRS permission into the frame."""
        if car is None or self._is_stale("car_status", now):
            return
        frame.fuel_in_tank_kg = float(car.m_fuelInTank)
        frame.fuel_remaining_laps = float(car.m_fuelRemainingLaps)
        frame.ers_store_energy = float(car.m_ersStoreEnergy)
        frame.tyre_compound = P.TYRE_COMPOUNDS.get(
            int(car.m_actualTyreCompound), "unknown"
        )
        # Stored energy alone cannot say whether the car is harvesting or deploying, and
        # the two want opposite driving responses, so the mode is a first-class field.
        frame.ers_mode = int(car.m_ersDeployMode)
        # The compound *id* and the *visual* compound are kept here because they are
        # genuinely different from the resolved name above, not a duplicate of it.
        frame.extra["tyre_compound_id"] = int(car.m_actualTyreCompound)
        frame.extra["visual_tyre_compound"] = P.TYRE_COMPOUNDS.get(
            int(car.m_visualTyreCompound), "unknown"
        )
        frame.extra["tyres_age_laps"] = int(car.m_tyresAgeLaps)
        frame.extra["drs_allowed"] = bool(car.m_drsAllowed)
        frame.extra["drs_activation_distance_m"] = int(car.m_drsActivationDistance)
        frame.extra["ers_harvested_mguk"] = float(car.m_ersHarvestedThisLapMGUK)
        frame.extra["ers_harvested_mguh"] = float(car.m_ersHarvestedThisLapMGUH)
        frame.extra["ers_deployed"] = float(car.m_ersDeployedThisLap)
        frame.extra["fuel_capacity_kg"] = float(car.m_fuelCapacity)
        frame.extra["fuel_mix"] = int(car.m_fuelMix)
        frame.extra["front_brake_bias_pct"] = int(car.m_frontBrakeBias)
        frame.extra["max_rpm"] = int(car.m_maxRPM)
        frame.extra["max_gears"] = int(car.m_maxGears)

    def _fill_setup(self, frame: TelemetryFrame, car: Any) -> None:
        """Copy static setup values, which change only in the garage."""
        if car is None:
            return
        frame.extra["front_wing"] = int(car.m_frontWing)
        frame.extra["rear_wing"] = int(car.m_rearWing)
        frame.extra["brake_bias_setup_pct"] = int(car.m_brakeBias)
        frame.extra["ballast_kg"] = int(car.m_ballast)
        frame.extra["fuel_load_kg"] = float(car.m_fuelLoad)

    def _fill_damage(self, frame: TelemetryFrame, car: Any) -> None:
        """Summarise damage so the reward function can penalise or avoid it."""
        if car is None:
            return
        tyres_damage = tuple(int(v) for v in car.m_tyresDamage)
        brakes_damage = tuple(int(v) for v in car.m_brakesDamage)
        aero = max(
            int(car.m_frontLeftWingDamage),
            int(car.m_frontRightWingDamage),
            int(car.m_rearWingDamage),
            int(car.m_floorDamage),
            int(car.m_diffuserDamage),
            int(car.m_sidepodDamage),
        )
        power = max(
            int(car.m_gearBoxDamage),
            int(car.m_engineDamage),
            int(car.m_engineMGUHWear),
            int(car.m_engineESWear),
            int(car.m_engineCEWear),
            int(car.m_engineICEWear),
            int(car.m_engineMGUKWear),
            int(car.m_engineTCWear),
        )
        frame.damage = {
            "tyre_wear": tuple(float(v) for v in car.m_tyresWear),
            "tyre_damage": tyres_damage,
            "brakes_damage": brakes_damage,
            "aero_worst": aero,
            "power_worst": power,
            "total": int(sum(tyres_damage)) + int(sum(brakes_damage)) + aero + power,
        }
        # Tyre wear and engine damage are also first-class fields: tyre wear is what
        # decides when to pit, and engine damage is the one failure that ends a stint
        # outright. Keeping them only inside the summary dict meant an observation or
        # reward that wanted just the wear number had to reach into a nested structure.
        frame.tyre_wear = tuple(float(v) for v in car.m_tyresWear)
        frame.engine_damage = float(car.m_engineDamage)

    def _fill_session(self, frame: TelemetryFrame) -> None:
        """Copy the immutable session description into the frame."""
        if self.snapshot.session is None:
            return
        session = self.snapshot.session
        frame.track_id = int(session.m_trackId)
        frame.track_length_m = float(session.m_trackLength)
        frame.session_type = int(session.m_sessionType)
        frame.weather = int(session.m_weather)
        frame.total_laps = int(session.m_totalLaps)
        frame.extra["track_name"] = P.track_name(frame.track_id)
        # m_sessionTimeLeft is a uint16 count of *minutes*, unlike the millisecond
        # lap timers elsewhere in the protocol.
        frame.extra["session_time_left_s"] = float(session.m_sessionTimeLeft) * 60.0
        frame.extra["pit_speed_limit_kph"] = int(session.m_pitSpeedLimit)
        frame.extra["safety_car_status"] = int(session.m_safetyCarStatus)
        frame.extra["track_temperature_c"] = int(session.m_trackTemperature)
        frame.extra["air_temperature_c"] = int(session.m_airTemperature)
        frame.extra["marshal_zone_count"] = int(session.m_numMarshalZones)
        frame.extra["steering_assist"] = int(session.m_steeringAssist)
        frame.extra["braking_assist"] = int(session.m_brakingAssist)
        frame.extra["gearbox_assist"] = int(session.m_gearboxAssist)
        frame.extra["dynamic_racing_line"] = int(session.m_dynamicRacingLine)
        frame.extra["ai_difficulty"] = int(session.m_aiDifficulty)

    def _fill_derived(self, frame: TelemetryFrame) -> None:
        """Compute values that depend on more than one packet or on geometry."""
        if frame.track_length_m > 0:
            progress = frame.lap_distance_m
            if progress < 0:
                progress += frame.track_length_m
            frame.lap_percentage = min(1.0, max(0.0, progress / frame.track_length_m))
        if self.curvature_provider is not None:
            frame.curvature = self._measure_curvature(frame.world_position)

    def _measure_curvature(self, position: tuple[float, float, float]) -> float | None:
        """Ask the provider for curvature, keeping "not on the line" distinct from a straight.

        A provider returns ``None`` when the car is off the reference line, and that has to
        survive into the frame. Coercing it to ``0.0`` would report a car in the gravel as
        being on a gentle straight, which is exactly the mistake a curvature-based reward
        or a corner-speed policy would act on.
        """
        try:
            value = self.curvature_provider(*position)  # type: ignore[misc]
        except Exception:  # noqa: BLE001 - geometry must never break control
            _log.debug("Curvature provider raised; reporting unknown", exc_info=True)
            return None
        if value is None:
            return None
        try:
            number = float(value)
        except (TypeError, ValueError):
            _log.debug("Curvature provider returned %r; reporting unknown", value)
            return None
        if not math.isfinite(number):
            _log.debug("Curvature provider returned %r; reporting unknown", number)
            return None
        return number

    # --------------------------------------------------------------- validation
    def _validate(self, frame: TelemetryFrame) -> list[str]:
        """Return reasons this frame must not be used to drive the car.

        Every check corresponds to a value the environment relies on. A failure means
        disengage AI control rather than continue on data that cannot be trusted.
        """
        problems: list[str] = []
        if not 0 <= frame.speed_kmh <= MAX_PLAUSIBLE_SPEED_KMH:
            problems.append(f"implausible speed {frame.speed_kmh:.1f} km/h")
        if not 0.0 <= frame.throttle <= 1.0:
            problems.append(f"throttle out of range: {frame.throttle:.3f}")
        if not 0.0 <= frame.brake <= 1.0:
            problems.append(f"brake out of range: {frame.brake:.3f}")
        if not -1.0 <= frame.steering <= 1.0:
            problems.append(f"steering out of range: {frame.steering:.3f}")
        if not 0 <= frame.rpm <= MAX_PLAUSIBLE_RPM:
            problems.append(f"implausible rpm {frame.rpm:.0f}")
        if not 0 <= frame.track_length_m <= MAX_PLAUSIBLE_TRACK_LENGTH_M:
            problems.append(f"implausible track length {frame.track_length_m:.0f} m")
        if not all(
            math.isfinite(value)
            for value in (
                frame.speed_kmh,
                frame.throttle,
                frame.brake,
                frame.steering,
                frame.rpm,
                frame.lap_distance_m,
            )
        ):
            problems.append("non-finite control or motion value")
        return problems

    # ------------------------------------------------------------------ events
    def _handle_event(self, packet: Any) -> None:
        """Log the events the control and safety logic care about.

        Events are recorded rather than acted on. Deciding that a penalty or a
        retirement must stop control belongs to the session manager, which owns the
        session state this adapter deliberately does not keep.
        """
        detail = ""
        if packet.details is not None and hasattr(packet.details, "as_dict"):
            detail = ", ".join(
                f"{key}={value}"
                for key, value in packet.details.as_dict().items()
                if isinstance(value, (int, float)) and value
            )
        _log.info("Event: %s (%s) %s", packet.event_description, packet.event_code, detail)

    def _cache_participants(self) -> None:
        """Remember car names so the dashboard and reports can identify the player."""
        if self._participants is None:
            return
        for index, entry in enumerate(self._participants.participants):
            name = getattr(entry, "m_name", "")
            if not name:
                continue
            self.snapshot.car_names[index] = name
            if int(getattr(entry, "m_yourTelemetry", 0)) == 1:
                self.snapshot.player_name = name

    # ------------------------------------------------------------------- state
    def reset(self) -> None:
        """Drop all cached packets, e.g. when a new session starts."""
        self.snapshot = F1TelemetrySnapshot()
        self._motion = None
        self._car_telemetry = None
        self._lap_data = None
        self._car_status = None
        self._car_setup = None
        self._car_damage = None
        self._participants = None
        self._lobby = None
        self._seen.clear()

    def stats(self) -> dict[str, Any]:
        """Counters for the connection display and the session report."""
        return {
            "frames_emitted": self.frames_emitted,
            "invalid_frames": self.invalid_frames,
            "player_car_index": self.snapshot.player_car_index,
            "player_name": self.snapshot.player_name,
            "session_uid": self.session_uid,
            "control_scale": self.scale.describe(),
        }

    def describe(self) -> str:
        """One-line human-readable description of the current connection."""
        if self.snapshot.session is None:
            return "F1_2021Adapter(connected, waiting for Session packet)"
        session = self.snapshot.session
        return (
            f"F1_2021Adapter({P.track_name(int(session.m_trackId))} "
            f"id={session.m_trackId} {session.m_trackLength} m, "
            f"car {self.player_car_index}, frames={self.frames_emitted}, "
            f"invalid={self.invalid_frames})"
        )


def _ms_to_s(milliseconds: Any) -> float | None:
    """Convert an F1 millisecond time to seconds, mapping the -1 sentinel to ``None``."""
    value = int(milliseconds)
    if value < 0:
        return None
    return value / 1000.0
