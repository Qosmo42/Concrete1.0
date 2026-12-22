"""Synthetic F1 2021 packet builders for tests and offline validation.

Packing is driven by the declarative layout tables rather than by hand-written
argument orders. A test therefore cannot accidentally assert against a field that
does not exist, and every packet produced here is exactly the documented size for
its type - which is itself part of what the tests assert.
"""

from __future__ import annotations

import struct
from typing import Any, Mapping, Sequence

from apexrl.telemetry.f1_2021 import packets as P

#: Default value for each wire primitive, used for any field a caller does not set.
_ZERO: Mapping[str, Any] = {
    "uint8": 0,
    "int8": 0,
    "uint16": 0,
    "int16": 0,
    "uint32": 0,
    "int32": 0,
    "uint64": 0,
    "float": 0.0,
    "double": 0.0,
    "char": b"",
}


def _flat_primitives(
    spec: P.StructSpec, values: Mapping[str, Any] | None = None
) -> list[Any]:
    """Flatten ``spec``'s fields into the primitive list ``struct.pack`` wants.

    Args:
        spec: Layout to flatten.
        values: Field overrides. Missing fields take a type-appropriate zero.

    Returns:
        A flat list of primitives, in wire order, exactly ``spec.size / width`` long.
    """
    values = values or {}
    flat: list[Any] = []
    for f in spec.fields:
        given = values.get(f.name)
        flat.extend(_flat_field(f, given))
    return flat


def _flat_field(f: P.Field, given: Any) -> list[Any]:
    """Flatten a single field, honouring its declared element count."""
    if f.is_nested:
        element = f.element
        assert element is not None
        # f.size is measured in bytes, but the caller needs one primitive per struct
        # item, so the padding budget comes from the element's own item count.
        items_per_element = element.item_count
        items: list[Any]
        if given is None:
            items = [{}] * f.count
        elif isinstance(given, Mapping):
            items = [given]
        else:
            items = list(given)
        chunk: list[Any] = []
        for item in items[: f.count]:
            chunk.extend(
                _flat_primitives(element, item if isinstance(item, Mapping) else {})
            )
        # Pad a short run with zeros so the declared count is always honoured.
        budget = items_per_element * f.count
        while len(chunk) < budget:
            chunk.append(0.0)
        return chunk[:budget]

    if f.kind == "string":
        raw = given if given is not None else b""
        if isinstance(raw, str):
            raw = raw.encode("utf-8", errors="replace")
        raw = raw[: f.count].ljust(f.count, b"\x00")
        # struct's 'c' format wants one single-byte object per character.
        return [bytes((byte,)) for byte in raw]

    default = _ZERO.get(f.ctype, 0)
    if f.kind == "array":
        if given is None:
            return [default] * f.count
        if isinstance(given, (int, float)):
            return [given] * f.count
        seq = list(given)[: f.count]
        seq.extend([default] * (f.count - len(seq)))
        return seq

    return [default if given is None else given]



def pack_struct(spec: P.StructSpec, values: Mapping[str, Any] | None = None) -> bytes:
    """Pack one struct from field values, using the spec's own format string.

    Args:
        spec: Layout describing the struct.
        values: Field overrides keyed by field name.

    Returns:
        Exactly ``spec.size`` bytes.
    """
    data = struct.pack(spec.format_string, *_flat_primitives(spec, values))
    if len(data) != spec.size:  # pragma: no cover - guards the tables themselves
        raise AssertionError(
            f"{spec.name} packed to {len(data)} bytes but declares {spec.size}"
        )
    return data


def build_header(
    packet_id: int,
    *,
    packet_format: int = P.PACKET_FORMAT_F1_2021,
    game_major: int = 1,
    game_minor: int = 21,
    session_uid: int = 0xDEADBEEF,
    frame_identifier: int = 0,
    player_car_index: int = 0,
    secondary_player_car_index: int = P.NO_SECONDARY_PLAYER,
    session_time: float = 0.0,
) -> bytes:
    """Pack a 24-byte F1 2021 common header.

    Note there is no ``m_frameId``: that field was added in F1 2022. F1 2021 carries
    ``m_frameIdentifier`` (a uint32) instead.
    """
    return pack_struct(
        P.HEADER_SPEC,
        {
            "m_packetFormat": packet_format,
            "m_gameMajorVersion": game_major,
            "m_gameMinorVersion": game_minor,
            "m_packetVersion": 1,
            "m_packetId": packet_id,
            "m_sessionUID": session_uid,
            "m_frameIdentifier": frame_identifier,
            "m_playerCarIndex": player_car_index,
            "m_secondaryPlayerCarIndex": secondary_player_car_index,
            "m_sessionTime": round(float(session_time), 3),
        },
    )


def _repeat(spec: P.StructSpec, values: Mapping[str, Any], count: int) -> bytes:
    """Pack ``count`` identical copies of a struct, overriding entry 0."""
    out: list[bytes] = []
    for i in range(count):
        if i == 0:
            out.append(pack_struct(spec, values))
        else:
            out.append(pack_struct(spec, None))
    return b"".join(out)


# --------------------------------------------------------------------------- #
# Per-packet builders
# --------------------------------------------------------------------------- #


def build_motion_packet(
    *,
    packet_id: int = P.PacketId.MOTION,
    player_car_index: int = 0,
    session_time: float = 0.0,
    speed: float = 250.0,
    position: tuple[float, float, float] = (100.0, 5.0, -300.0),
    local_velocity: tuple[float, float, float] = (69.4, 0.4, 12.0),
    acceleration: tuple[float, float, float] = (0.4, 0.2, 0.1),
    yaw: float = 0.3,
    wheel_speed: Sequence[float] = (68.0, 68.0, 70.0, 70.0),
    wheel_slip: Sequence[float] = (0.05, 0.05, 0.04, 0.04),
    **header: Any,
) -> bytes:
    """Assemble a complete 1464-byte Motion packet.

    F1 2021 puts per-wheel speed and slip in the *player* block, not per car, so a
    Motion packet only carries the player's wheel data.
    """
    car = {
        "m_worldPositionX": position[0],
        "m_worldPositionY": position[1],
        "m_worldPositionZ": position[2],
        "m_worldVelocityX": 69.4,
        "m_worldVelocityY": 0.4,
        "m_worldVelocityZ": 12.0,
        "m_worldForwardDirX": 32767,
        "m_worldForwardDirY": 0,
        "m_worldForwardDirZ": 0,
        "m_worldRightDirX": 0,
        "m_worldRightDirY": 0,
        "m_worldRightDirZ": 32767,
        "m_gForceLateral": acceleration[1],
        "m_gForceLongitudinal": acceleration[2],
        "m_gForceVertical": acceleration[0],
        "m_yaw": yaw,
        "m_pitch": 0.01,
        "m_roll": -0.02,
    }
    block = {
        "m_suspensionPosition": (0.0, 0.05, 0.05, 0.0),
        "m_suspensionVelocity": (0.0, 0.0, 0.0, 0.0),
        "m_suspensionAcceleration": (0.0, 0.0, 0.0, 0.0),
        "m_wheelSpeed": tuple(wheel_speed),
        "m_wheelSlip": tuple(wheel_slip),
        "m_localVelocityX": local_velocity[0],
        "m_localVelocityY": local_velocity[1],
        "m_localVelocityZ": local_velocity[2],
        "m_angularVelocityX": 0.10,
        "m_angularVelocityY": 0.05,
        "m_angularVelocityZ": 0.01,
        "m_angularAccelerationX": 0.5,
        "m_angularAccelerationY": 0.2,
        "m_angularAccelerationZ": 0.1,
        "m_frontWheelsAngle": 0.05,
    }
    return (
        build_header(
            packet_id,
            player_car_index=player_car_index,
            session_time=session_time,
            **header,
        )
        + _repeat(P.CAR_MOTION_DATA_SPEC, car, P.MAX_CARS_IN_PACKET)
        + pack_struct(P.MOTION_PLAYER_BLOCK, block)
    )


def build_session_packet(
    *,
    packet_id: int = P.PacketId.SESSION,
    track_id: int = 7,
    track_length: int = 5303,
    total_laps: int = 5,
    session_type: int = int(P.SessionType.RACE),
    weather: int = int(P.Weather.CLEAR),
    **header: Any,
) -> bytes:
    """Assemble a complete 625-byte Session packet."""
    body = {
        "m_weather": weather,
        "m_trackTemperature": 30,
        "m_airTemperature": 25,
        "m_totalLaps": total_laps,
        "m_trackLength": track_length,
        "m_sessionType": session_type,
        "m_trackId": track_id,
        "m_formula": int(P.Formula.F1_MODERN),
        "m_sessionTimeLeft": 300,
        "m_sessionDuration": 120,
        "m_pitSpeedLimit": 80,
        "m_numMarshalZones": 11,
        "m_marshalZones": [
            {"m_zoneStart": float(i * 250), "m_zoneFlag": 0} for i in range(21)
        ],
        "m_safetyCarStatus": int(P.SafetyCarStatus.NO_SAFETY_CAR),
        "m_numWeatherForecastSamples": 8,
        "m_weatherForecastSamples": [
            {
                "m_sessionType": session_type,
                "m_timeOffset": i,
                "m_weather": weather,
                "m_trackTemperature": 30,
                "m_airTemperature": 25,
            }
            for i in range(56)
        ],
        "m_forecastAccuracy": int(P.ForecastAccuracy.APPROXIMATE),
        "m_aiDifficulty": 100,
        "m_pitStopWindowIdealLap": 3,
        "m_pitStopWindowLatestLap": 5,
        "m_pitStopRejoinPosition": 20,
        "m_steeringAssist": int(P.AssistLevel.FULL),
        "m_brakingAssist": int(P.BrakingAssist.OFF),
        "m_gearboxAssist": int(P.GearboxAssist.MANUAL),
        "m_pitAssist": int(P.AssistLevel.OFF),
        "m_pitReleaseAssist": int(P.AssistLevel.OFF),
        "m_ERSAssist": int(P.AssistLevel.OFF),
        "m_DRSAssist": int(P.AssistLevel.OFF),
        "m_dynamicRacingLine": int(P.DynamicRacingLine.OFF),
    }
    return build_header(packet_id, **header) + pack_struct(P.SESSION_SPEC, body)


def build_lap_data_packet(
    *,
    packet_id: int = P.PacketId.LAP_DATA,
    last_lap_ms: int = 92_500,
    current_lap_ms: int = 41_200,
    sector1_ms: int = 28_100,
    sector2_ms: int = 32_400,
    lap_distance_m: float = 1200.5,
    total_distance_m: float = 5300.0,
    car_position: int = 5,
    current_lap_num: int = 3,
    pit_status: int = int(P.PitStatus.NONE),
    sector: int = 2,
    driver_status: int = int(P.DriverStatus.ON_TRACK),
    **header: Any,
) -> bytes:
    """Assemble a complete 970-byte Lap Data packet."""
    first = {
        "m_lastLapTimeInMS": last_lap_ms,
        "m_currentLapTimeInMS": current_lap_ms,
        "m_sector1TimeInMS": sector1_ms,
        "m_sector2TimeInMS": sector2_ms,
        "m_lapDistance": lap_distance_m,
        "m_totalDistance": total_distance_m,
        "m_safetyCarDelta": 3.4,
        "m_carPosition": car_position,
        "m_currentLapNum": current_lap_num,
        "m_pitStatus": pit_status,
        "m_numPitStops": 1,
        "m_sector": sector,
        "m_currentLapInvalid": 0,
        "m_penalties": 0,
        "m_warnings": 0,
        "m_gridPosition": 3,
        "m_driverStatus": driver_status,
        "m_resultStatus": int(P.ResultStatus.ACTIVE),
        "m_pitLaneTimerActive": 0,
        "m_pitLaneTimeInLaneInMS": 0,
        "m_pitStopTimerInMS": 0,
        "m_pitStopShouldServePen": 0,
    }
    return build_header(packet_id, **header) + _repeat(
        P.LAP_DATA_SPEC, first, P.MAX_CARS_IN_PACKET
    )


def build_event_packet(
    *,
    event_code: str = "RTMT",
    event_detail: Mapping[str, Any] | None = None,
    packet_id: int = P.PacketId.EVENT,
    **header: Any,
) -> bytes:
    """Assemble a complete 36-byte Event packet.

    Events without details still occupy the 8-byte detail union, which is padded
    with zeros exactly as the game does.
    """
    code = event_code.encode("ascii", errors="replace")[:4].ljust(4, b"\x00")
    if event_code in P.EVENTS_WITHOUT_DETAILS:
        detail = b"\x00" * P.EVENT_DETAILS_UNION_SIZE
    else:
        spec = P.EVENT_DETAILS_SPECS[event_code]
        packed = pack_struct(spec, event_detail)
        detail = packed.ljust(P.EVENT_DETAILS_UNION_SIZE, b"\x00")
    return build_header(packet_id, **header) + code + detail


def build_participants_packet(
    *,
    packet_id: int = P.PacketId.PARTICIPANTS,
    num_active_cars: int = 20,
    names: Sequence[str] = ("PLAYER", "RIVAL"),
    **header: Any,
) -> bytes:
    """Assemble a complete 1257-byte Participants packet."""
    entries = [
        {
            "m_aiControlled": 0,
            "m_driverId": 1,
            "m_networkId": 0,
            "m_teamId": 0,
            "m_myTeam": 0,
            "m_raceNumber": 44 + i,
            "m_nationality": 1,
            "m_name": names[i] if i < len(names) else f"CAR{i:02d}",
            "m_yourTelemetry": 1 if i == 0 else 0,
        }
        for i in range(P.MAX_CARS_IN_PACKET)
    ]
    return (
        build_header(packet_id, **header)
        + struct.pack("B", num_active_cars)
        + b"".join(pack_struct(P.PARTICIPANT_DATA_SPEC, e) for e in entries)
    )


def build_car_setups_packet(
    *,
    packet_id: int = P.PacketId.CAR_SETUPS,
    front_wing: int = 8,
    rear_wing: int = 8,
    brake_bias: int = 56,
    fuel_load: float = 92.5,
    **header: Any,
) -> bytes:
    """Assemble a complete 1102-byte Car Setups packet.

    F1 2021's CarSetups packet does not carry a tyre compound; the live compound
    comes from Car Status instead.
    """
    first = {
        "m_frontWing": front_wing,
        "m_rearWing": rear_wing,
        "m_frontCamber": -3.2,
        "m_rearCamber": -1.8,
        "m_frontToe": 0.1,
        "m_rearToe": 0.15,
        "m_frontSuspension": 4,
        "m_rearSuspension": 5,
        "m_frontAntiRollBar": 6,
        "m_rearAntiRollBar": 4,
        "m_brakeBias": brake_bias,
        "m_rearLeftTyrePressure": 22.5,
        "m_rearRightTyrePressure": 22.6,
        "m_frontLeftTyrePressure": 22.7,
        "m_frontRightTyrePressure": 22.8,
        "m_ballast": 5,
        "m_fuelLoad": fuel_load,
    }
    return build_header(packet_id, **header) + _repeat(
        P.CAR_SETUP_DATA_SPEC, first, P.MAX_CARS_IN_PACKET
    )


def build_car_telemetry_packet(
    *,
    packet_id: int = P.PacketId.CAR_TELEMETRY,
    speed_kph: int = 251,
    throttle: float = 100.0,
    brake: float = 0.0,
    steer: float = 15.0,
    clutch: int = 0,
    gear: int = 5,
    engine_rpm: int = 11_000,
    drs: int = 1,
    surface_type: Sequence[int] = (2, 2, 2, 2),
    mfd_panel_index: int = 0,
    suggested_gear: int = 5,
    tyres_surface_temperature: Sequence[int] = (60, 60, 62, 62),
    tyres_inner_temperature: Sequence[int] = (70, 70, 72, 72),
    tyres_pressure: Sequence[float] = (22.5, 22.5, 22.6, 22.6),
    engine_temperature: int = 105,
    **header: Any,
) -> bytes:
    """Assemble a complete 1347-byte Car Telemetry packet.

    F1 2021 sends throttle, brake and steer as ``float`` fields whose documented
    ranges are 0-100 and -100..100, which is why they are floats on the wire.
    """
    first = {
        "m_speed": speed_kph,
        "m_throttle": throttle,
        "m_steer": steer,
        "m_brake": brake,
        "m_clutch": clutch,
        "m_gear": gear,
        "m_engineRPM": engine_rpm,
        "m_drs": drs,
        "m_revLightsPercent": 70,
        "m_brakesTemperature": (500, 510, 520, 530),
        "m_tyresSurfaceTemperature": tuple(int(v) for v in tyres_surface_temperature),
        "m_tyresInnerTemperature": tuple(int(v) for v in tyres_inner_temperature),
        "m_engineTemperature": engine_temperature,
        "m_tyresPressure": tuple(float(v) for v in tyres_pressure),
        "m_surfaceType": tuple(int(s) for s in surface_type),
    }
    trailer = {
        "m_mfdPanelIndex": mfd_panel_index,
        "m_mfdPanelIndexSecondaryPlayer": 0,
        "m_suggestedGear": suggested_gear,
    }
    return (
        build_header(packet_id, **header)
        + _repeat(P.CAR_TELEMETRY_DATA_SPEC, first, P.MAX_CARS_IN_PACKET)
        + pack_struct(P.CAR_TELEMETRY_TRAILER_SPEC, trailer)
    )


def build_car_status_packet(
    *,
    packet_id: int = P.PacketId.CAR_STATUS,
    drs_allowed: int = 1,
    fuel_in_tank: float = 92.5,
    fuel_remaining_laps: float = 4.8,
    tyre_compound: int = 18,
    visual_tyre_compound: int = 18,
    tyres_age_laps: int = 4,
    ers_store_energy: float = 3_800_000.0,
    ers_deploy_mode: int = int(P.ERSDeployMode.MEDIUM),
    front_brake_bias: int = 56,
    **header: Any,
) -> bytes:
    """Assemble a complete 1058-byte Car Status packet."""
    first = {
        "m_tractionControl": int(P.BrakingAssist.OFF),
        "m_antiLockBrakes": 0,
        "m_fuelMix": int(P.FuelMix.STANDARD),
        "m_frontBrakeBias": front_brake_bias,
        "m_pitLimiterStatus": 0,
        "m_fuelInTank": fuel_in_tank,
        "m_fuelCapacity": 110.0,
        "m_fuelRemainingLaps": fuel_remaining_laps,
        "m_maxRPM": 13_000,
        "m_idleRPM": 4_000,
        "m_maxGears": 8,
        "m_drsAllowed": drs_allowed,
        "m_drsActivationDistance": 512,
        "m_actualTyreCompound": tyre_compound,
        "m_visualTyreCompound": visual_tyre_compound,
        "m_tyresAgeLaps": tyres_age_laps,
        "m_vehicleFiaFlags": -1,
        "m_ersStoreEnergy": ers_store_energy,
        "m_ersDeployMode": ers_deploy_mode,
        "m_ersHarvestedThisLapMGUK": 120_000.0,
        "m_ersHarvestedThisLapMGUH": 200_000.0,
        "m_ersDeployedThisLap": 180_000.0,
        "m_networkPaused": 0,
    }
    return build_header(packet_id, **header) + _repeat(
        P.CAR_STATUS_DATA_SPEC, first, P.MAX_CARS_IN_PACKET
    )


def build_final_classification_packet(
    *,
    packet_id: int = P.PacketId.FINAL_CLASSIFICATION,
    num_cars: int = 20,
    position: int = 1,
    num_laps: int = 5,
    points: int = 25,
    best_lap_ms: int = 92_413,
    total_race_time: float = 5482.913,
    **header: Any,
) -> bytes:
    """Assemble a complete 839-byte Final Classification packet.

    ``m_totalRaceTime`` is the packet's only ``double``, which is why an
    integer-sized layout cannot reproduce these bytes.
    """
    first = {
        "m_position": position,
        "m_numLaps": num_laps,
        "m_gridPosition": 3,
        "m_points": points,
        "m_numPitStops": 1,
        "m_resultStatus": int(P.ResultStatus.FINISHED),
        "m_bestLapTimeInMS": best_lap_ms,
        "m_totalRaceTime": total_race_time,
        "m_penaltiesTime": 0,
        "m_numPenalties": 0,
        "m_numTyreStints": 2,
        "m_tyreStintsActual": [18] * 8,
        "m_tyreStintsVisual": [18] * 8,
    }
    return (
        build_header(packet_id, **header)
        + struct.pack("B", num_cars)
        + _repeat(P.FINAL_CLASSIFICATION_DATA_SPEC, first, P.MAX_CARS_IN_PACKET)
    )


def build_lobby_info_packet(
    *,
    packet_id: int = P.PacketId.LOBBY_INFO,
    num_players: int = 1,
    **header: Any,
) -> bytes:
    """Assemble a complete 1191-byte Lobby Info packet."""
    first = {
        "m_aiControlled": 0,
        "m_teamId": 0,
        "m_nationality": 1,
        "m_name": "PLAYER",
        "m_carNumber": 44,
        "m_readyStatus": 0,
    }
    return (
        build_header(packet_id, **header)
        + struct.pack("B", num_players)
        + _repeat(P.LOBBY_INFO_DATA_SPEC, first, P.MAX_CARS_IN_PACKET)
    )


def build_car_damage_packet(
    *,
    packet_id: int = P.PacketId.CAR_DAMAGE,
    engine_damage: int = 3,
    floor_damage: int = 2,
    rear_wing_damage: int = 1,
    tyres_wear: Sequence[float] = (12.0, 12.5, 11.0, 11.5),
    **header: Any,
) -> bytes:
    """Assemble a complete 882-byte Car Damage packet."""
    first = {
        "m_tyresWear": tuple(float(v) for v in tyres_wear),
        "m_tyresDamage": (1, 0, 1, 0),
        "m_brakesDamage": (2, 2, 1, 1),
        "m_frontLeftWingDamage": 0,
        "m_frontRightWingDamage": 0,
        "m_rearWingDamage": rear_wing_damage,
        "m_floorDamage": floor_damage,
        "m_diffuserDamage": 0,
        "m_sidepodDamage": 1,
        "m_drsFault": 0,
        "m_gearBoxDamage": 0,
        "m_engineDamage": engine_damage,
    }
    return build_header(packet_id, **header) + _repeat(
        P.CAR_DAMAGE_DATA_SPEC, first, P.MAX_CARS_IN_PACKET
    )


def build_session_history_packet(
    *,
    packet_id: int = P.PacketId.SESSION_HISTORY,
    car_index: int = 0,
    num_laps: int = 3,
    num_tyre_stints: int = 2,
    best_lap_lap_num: int = 3,
    lap_times_ms: Sequence[int] = (95_100, 93_400, 92_413),
    **header: Any,
) -> bytes:
    """Assemble a complete 1155-byte Session History packet."""
    laps = []
    for i in range(100):
        lap_ms = lap_times_ms[i] if i < len(lap_times_ms) else 0
        laps.append(
            {
                "m_lapTimeInMS": lap_ms,
                "m_sector1TimeInMS": lap_ms // 3 if lap_ms else 0,
                "m_sector2TimeInMS": lap_ms // 3 if lap_ms else 0,
                "m_sector3TimeInMS": lap_ms // 3 if lap_ms else 0,
                "m_lapValidBitFlags": 0b1111 if lap_ms else 0,
            }
        )
    stints = [
        {
            "m_endLap": 2,
            "m_tyreActualCompound": 18,
            "m_tyreVisualCompound": 18,
        }
        for _ in range(8)
    ]
    head = struct.pack(
        "7B",
        car_index,
        num_laps,
        num_tyre_stints,
        best_lap_lap_num,
        3,
        2,
        1,
    )
    return (
        build_header(packet_id, **header)
        + head
        + b"".join(pack_struct(P.LAP_HISTORY_DATA_SPEC, lap) for lap in laps)
        + b"".join(
            pack_struct(P.TYRE_STINT_HISTORY_DATA_SPEC, stint) for stint in stints
        )
    )


#: Builders keyed by packet id, for tests that iterate every packet type.
PACKET_BUILDERS = {
    P.PacketId.MOTION: build_motion_packet,
    P.PacketId.SESSION: build_session_packet,
    P.PacketId.LAP_DATA: build_lap_data_packet,
    P.PacketId.EVENT: build_event_packet,
    P.PacketId.PARTICIPANTS: build_participants_packet,
    P.PacketId.CAR_SETUPS: build_car_setups_packet,
    P.PacketId.CAR_TELEMETRY: build_car_telemetry_packet,
    P.PacketId.CAR_STATUS: build_car_status_packet,
    P.PacketId.FINAL_CLASSIFICATION: build_final_classification_packet,
    P.PacketId.LOBBY_INFO: build_lobby_info_packet,
    P.PacketId.CAR_DAMAGE: build_car_damage_packet,
    P.PacketId.SESSION_HISTORY: build_session_history_packet,
}


def build_all_packets(**kwargs: Any) -> dict[int, bytes]:
    """Build one example datagram for every F1 2021 packet type.

    Returns:
        Mapping from packet id to a correctly sized datagram.
    """
    return {pid: builder(**kwargs) for pid, builder in PACKET_BUILDERS.items()}
