"""Tests for the F1 2021 wire format, parser and adapter.

These tests are the contract for the telemetry layer. They run with no game and no
network, which is the whole point: the byte layouts are verified against the
specification's documented packet sizes, and the fusion logic is verified against
synthetic packets built from the same declarative tables the parser reads.
"""

from __future__ import annotations

import dataclasses
import socket
import struct
import time
from typing import Callable

import pytest

from apexrl.telemetry.base import TelemetryFrame
from apexrl.telemetry.f1_2021 import packets as P
from apexrl.telemetry.f1_2021 import synthetic as S
from apexrl.telemetry.f1_2021.adapter import ControlScale, F1_2021Adapter
from apexrl.telemetry.udp_receiver import UdpTelemetryReceiver
from apexrl.telemetry.f1_2021.parser import (
    BinaryReader,
    F1PacketParser,
    PacketParseError,
    decode_packet,
    parse_header,
)

# --------------------------------------------------------------------------- #
# Layout tables
# --------------------------------------------------------------------------- #


def test_f1_2021_has_only_twelve_packet_ids():
    """F1 2022 added ids 12-14; they must not appear as F1 2021 packets."""
    assert sorted(int(pid) for pid in P.DOCUMENTED_PACKET_SIZES) == list(range(12))
    assert not P.is_known_packet(12)
    assert not P.is_known_packet(13)
    assert not P.is_known_packet(14)


def test_header_is_24_bytes_little_endian():
    assert P.HEADER_SIZE == 24
    assert P.HEADER_SPEC.size == 24
    assert P.BYTE_ORDER == "<"


@pytest.mark.parametrize("packet_id,expected", sorted(P.DOCUMENTED_PACKET_SIZES.items()))
def test_computed_packet_size_matches_specification(packet_id, expected):
    """The declarative tables must reproduce every documented packet size exactly."""
    assert P.COMPUTED_PACKET_SIZES[packet_id] == expected
    assert P.struct_size(packet_id) == expected


def test_session_body_is_625_minus_header():
    assert P.SESSION_SPEC.size == 625 - 24


def test_final_classification_total_race_time_is_eight_byte_double():
    """An integer layout cannot produce the spec's 839-byte classification packet."""
    fields = {f.name: f for f in P.FINAL_CLASSIFICATION_DATA_SPEC.fields}
    assert fields["m_totalRaceTime"].ctype == "double"
    assert fields["m_totalRaceTime"].size == 8


def test_session_has_no_track_flags_field():
    """m_sessionTrackFlags is F1 2022+; F1 2021 pit state comes from Lap Data."""
    assert "m_sessionTrackFlags" not in P.SESSION_SPEC.field_names
    assert "m_pitStatus" in P.LAP_DATA_SPEC.field_names


def test_session_history_has_no_tyre_stint_age():
    """F1 2022 added m_tyreStintsAge; the 1155-byte 2021 packet has no such field."""
    assert "m_tyreStintsAge" not in P.TYRE_STINT_HISTORY_DATA_SPEC.field_names
    assert P.TYRE_STINT_HISTORY_DATA_SPEC.size == 3


def test_item_count_is_distinct_from_byte_size():
    """Guards the classic bug of slicing an unpacked tuple by byte count."""
    car = P.CAR_MOTION_DATA_SPEC
    assert car.size == 60
    assert car.item_count == 18
    assert car.item_count < car.size
    assert P.MARSHAL_ZONE_SPEC.size == 5
    assert P.MARSHAL_ZONE_SPEC.item_count == 2


def test_nested_session_arrays_are_described_not_faked():
    """Marshal zones and forecasts are real nested structs, not raw numbers."""
    fields = {f.name: f for f in P.SESSION_SPEC.fields}
    zones = fields["m_marshalZones"]
    assert zones.is_nested
    assert zones.count == 21
    assert zones.size == 21 * 5
    assert zones.item_count == 21 * 2
    assert "MarshalZone" in P.ELEMENT_CLASSES


def test_wheel_order_is_rl_rr_fl_fr():
    assert P.WHEEL_ORDER == ("RL", "RR", "FL", "FR")
    assert P.WHEEL_INDEX["FL"] == 2


def test_surface_ids_are_not_ordered_by_grip():
    """RIDGED is id 11 but grips far better than GRASS at id 7."""
    assert int(P.SurfaceType.RIDGED) > int(P.SurfaceType.GRASS)
    assert P.surface_severity(int(P.SurfaceType.RIDGED)) < P.surface_severity(
        int(P.SurfaceType.GRASS)
    )
    assert P.surface_severity(int(P.SurfaceType.TARMAC)) == 0
    assert P.surface_severity(int(P.SurfaceType.WATER)) > P.surface_severity(
        int(P.SurfaceType.GRAVEL)
    )


@pytest.mark.parametrize(
    "surfaces,expected",
    [
        ((0, 0, 0, 0), int(P.SurfaceType.TARMAC)),
        ((0, 0, 11, 0), int(P.SurfaceType.RIDGED)),
        ((0, 0, 4, 0), int(P.SurfaceType.GRAVEL)),
        ((0, 0, 8, 1), int(P.SurfaceType.WATER)),
        ((), int(P.SurfaceType.TARMAC)),
    ],
)
def test_worst_surface_uses_grip_rank_not_max_id(surfaces, expected):
    assert P.worst_surface_id(surfaces) == expected


def test_unknown_surface_id_is_treated_as_worst_case():
    """A surface added by a future game update must not read as tarmac."""
    assert P.surface_severity(99) == P.UNKNOWN_SURFACE_SEVERITY
    assert P.worst_surface_id((0, 0, 99, 0)) == 99


# --------------------------------------------------------------------------- #
# Synthetic packets
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("packet_id,builder", sorted(S.PACKET_BUILDERS.items()))
def test_synthetic_packet_is_exactly_the_documented_size(packet_id, builder):
    data = builder()
    assert len(data) == P.DOCUMENTED_PACKET_SIZES[packet_id]


@pytest.mark.parametrize("packet_id,builder", sorted(S.PACKET_BUILDERS.items()))
def test_synthetic_packet_decodes(packet_id, builder):
    packet = decode_packet(builder(), strict=True)
    assert packet.header.m_packetId == packet_id
    assert packet.header.m_packetFormat == P.PACKET_FORMAT_F1_2021


def test_all_twelve_packet_types_build_and_decode():
    packets = S.build_all_packets()
    assert set(packets) == set(P.DOCUMENTED_PACKET_SIZES)
    for packet_id, data in packets.items():
        assert len(data) == P.DOCUMENTED_PACKET_SIZES[packet_id]
        assert decode_packet(data, strict=True) is not None


# --------------------------------------------------------------------------- #
# Header and parser behaviour
# --------------------------------------------------------------------------- #


def test_parse_header_round_trips():
    header = parse_header(
        S.build_header(P.PacketId.MOTION, frame_identifier=42, session_uid=7)
    )
    assert header.m_packetFormat == 2021
    assert header.m_packetId == P.PacketId.MOTION
    assert header.m_frameIdentifier == 42
    assert header.m_sessionUID == 7


def test_f1_2021_header_has_no_frame_id():
    """m_frameId is an F1 2022+ field; assuming it shifts every later header field."""
    assert "m_frameId" not in P.HEADER_SPEC.field_names
    assert "m_frameIdentifier" in P.HEADER_SPEC.field_names


def test_truncated_datagram_raises_rather_than_returning_garbage():
    data = S.build_motion_packet()
    with pytest.raises(PacketParseError, match="shorter than"):
        decode_packet(data[:12])
    with pytest.raises(PacketParseError, match="expected 1464"):
        decode_packet(data[: P.HEADER_SIZE + 10], strict=True)


def test_binary_reader_refuses_to_read_past_the_end():
    """The bounds check is the last line of defence for any future layout change."""
    # An Event packet body is 12 bytes, so a 601-byte Session read must be refused.
    reader = BinaryReader(S.build_event_packet(), offset=P.HEADER_SIZE)
    assert reader.remaining == 12
    with pytest.raises(PacketParseError, match="Truncated packet"):
        reader.read_struct(P.SESSION_SPEC)


def test_wrong_packet_format_is_rejected_with_a_useful_message():
    data = S.build_motion_packet(packet_format=2023)
    with pytest.raises(PacketParseError, match="m_packetFormat 2023"):
        decode_packet(data)


def test_f1_2022_packet_id_is_reported_as_unknown_not_parsed():
    """A F1 2022 stream on the same port must not be silently mis-decoded."""
    header = bytearray(S.build_header(12))
    struct.pack_into("<H", header, 6, 12)
    body = bytes(header) + b"\x00" * (P.DOCUMENTED_PACKET_SIZES[0] - 24)
    packet = decode_packet(body)
    assert type(packet).__name__ == "_UnknownPacket"
    assert packet.packet_id == 12


def test_strict_mode_rejects_a_wrong_sized_packet():
    data = S.build_motion_packet() + b"\x00\x00"
    with pytest.raises(PacketParseError, match="expected 1464"):
        decode_packet(data, strict=True)
    # Lenient mode still decodes the documented prefix.
    assert decode_packet(data, strict=False) is not None


def test_event_without_details_is_padded_to_the_union_size():
    packet = decode_packet(S.build_event_packet(event_code="SSTA"))
    assert packet.event_code == "SSTA"
    assert packet.details is None


@pytest.mark.parametrize("event_code", sorted(P.EVENT_DETAILS_SPECS))
def test_event_with_details_decodes_its_struct(event_code):
    packet = decode_packet(S.build_event_packet(event_code=event_code))
    assert packet.event_code == event_code
    assert packet.details is not None
    assert type(packet.details) is P.EVENT_DETAIL_CLASSES[event_code]


def test_motion_player_block_decodes_wheels_and_local_velocity():
    packet = decode_packet(
        S.build_motion_packet(wheel_speed=(1.0, 2.0, 3.0, 4.0), local_velocity=(50.0, 0.0, 0.0))
    )
    assert len(packet.car_motion_data) == 22
    assert packet.player_block.m_wheelSpeed == (1.0, 2.0, 3.0, 4.0)
    assert packet.player_block.m_localVelocityX == pytest.approx(50.0)


def test_session_body_is_a_dataclass_with_nested_arrays():
    """Every packet body is a class, so the adapter can read attributes off it."""
    packet = decode_packet(S.build_session_packet(track_id=7, track_length=5303))
    body = packet.body
    assert isinstance(body, P.PacketSessionData)
    assert body.m_trackId == 7
    assert body.m_trackLength == 5303
    assert len(body.m_marshalZones) == 21
    assert isinstance(body.m_marshalZones[0], P.ELEMENT_CLASSES["MarshalZone"])
    assert len(body.m_weatherForecastSamples) == 56
    assert isinstance(body.m_weatherForecastSamples[0], P.WeatherForecastSample)
    assert P.track_name(7) == "Silverstone"


def test_participant_names_are_decoded_and_truncated():
    packet = decode_packet(
        S.build_participants_packet(names=["A" * 80, "B"])
    )
    # The game truncates long names; the decoder must not raise and must strip NULs.
    assert len(packet.participants[0].m_name) == 48
    assert packet.participants[1].m_name == "B"
    assert packet.num_active_cars == 20


def test_parser_accumulates_statistics_and_survives_bad_packets():
    parser = F1PacketParser(strict=True)
    assert parser.parse(S.build_motion_packet()) is not None
    assert parser.parse(b"\x00\x01\x02") is None
    assert parser.packets_decoded == 1
    assert parser.packets_failed == 1
    assert parser.success_rate == pytest.approx(0.5)
    assert "Motion" in parser.stats()["by_packet"]
    assert parser.last_error


def test_parser_tracks_game_version_and_session():
    parser = F1PacketParser()
    parser.parse(S.build_motion_packet(game_major=1, game_minor=21))
    parser.parse(S.build_motion_packet(game_major=1, game_minor=23, session_uid=99))
    assert "1.21" in parser.stats()["game_versions"]
    assert 99 in parser.session_uids


# --------------------------------------------------------------------------- #
# Control scale calibration
# --------------------------------------------------------------------------- #


def test_control_scale_defaults_to_the_documented_percent_range():
    scale = ControlScale()
    for _ in range(100):
        scale.observe(100.0, 0.0, 30.0)
    assert scale.throttle_divisor == 100.0
    assert scale.describe().startswith("ControlScale(percent")


def test_control_scale_detects_normalised_inputs():
    scale = ControlScale()
    for _ in range(100):
        scale.observe(0.8, 0.1, 0.2)
    assert scale.throttle_divisor == 1.0
    assert "normalized" in scale.describe()


def test_control_scale_can_be_forced():
    assert ControlScale(forced="normalized").throttle_divisor == 1.0
    assert ControlScale(forced="percent").throttle_divisor == 100.0


# --------------------------------------------------------------------------- #
# Adapter
# --------------------------------------------------------------------------- #


def _feed(adapter, **kwargs):
    """Push the packets needed for a valid frame, returning the emitted frame.

    Each builder accepts different overrides, so ``kwargs`` is filtered to the
    parameters that builder actually declares.
    """
    for builder in (
        S.build_session_packet,
        S.build_participants_packet,
        S.build_lap_data_packet,
        S.build_car_telemetry_packet,
        S.build_car_status_packet,
        S.build_car_damage_packet,
    ):
        adapter.process_datagram(builder(**_accepted(builder, kwargs)))
    return adapter.process_datagram(S.build_motion_packet(**_accepted(S.build_motion_packet, kwargs)))


def _accepted(builder, kwargs):
    """Subset of ``kwargs`` that ``builder`` accepts, plus the shared header keys."""
    import inspect

    parameters = inspect.signature(builder).parameters
    shared = {"session_uid", "player_car_index", "packet_id", "session_time"}
    return {k: v for k, v in kwargs.items() if k in parameters or k in shared}


def test_adapter_fuses_packets_into_a_valid_frame():
    adapter = F1_2021Adapter(control_scale="percent")
    frame = _feed(adapter)

    assert frame is not None
    assert frame.valid, frame.invalid_reason
    assert frame.mode == "LIVE"
    assert frame.source == "f1_2021_udp"
    assert frame.track_id == 7
    assert frame.track_length_m == 5303
    assert frame.speed_kmh == 251
    assert frame.throttle == pytest.approx(1.0)
    assert frame.brake == pytest.approx(0.0)
    assert frame.steering == pytest.approx(0.15)
    assert frame.gear == 5
    assert frame.current_lap_num == 3
    assert frame.lap_distance_m == pytest.approx(1200.5)
    assert frame.tyre_compound == "C3"
    assert frame.lap_percentage == pytest.approx(1200.5 / 5303, rel=1e-3)
    assert adapter.frames_emitted == 1


def test_adapter_reads_wheel_data_from_the_correct_f1_2021_sources():
    """F1 2021 has no per-car wheel data; speed/slip come from the player block."""
    adapter = F1_2021Adapter(control_scale="percent")
    frame = _feed(
        adapter,
        wheel_speed=(1.0, 2.0, 3.0, 4.0),
        wheel_slip=(0.1, 0.2, 0.3, 0.4),
        surface_type=(0, 0, 4, 0),
    )
    assert frame.wheel_speed_kph == (1.0, 2.0, 3.0, 4.0)
    # Wheel slip rides on the wire as float32, so compare within single precision.
    assert frame.wheel_slip == pytest.approx((0.1, 0.2, 0.3, 0.4), abs=1e-6)
    assert frame.surface_types == (0, 0, 4, 0)
    assert frame.on_racing_surface is False
    assert frame.worst_surface() == int(P.SurfaceType.GRAVEL)
    assert frame.worst_surface_severity() == 5


def test_adapter_promotes_driving_relevant_health_fields_out_of_extra():
    """Tyre temperature/wear, engine health and ERS mode are first-class fields.

    These used to live only inside ``frame.extra`` or the nested ``damage`` summary,
    which meant an observation vector or reward term that wanted a single number had
    to reach into a stringly-typed structure.
    """
    adapter = F1_2021Adapter(control_scale="percent")
    frame = _feed(
        adapter,
        tyres_surface_temperature=(80, 81, 82, 83),
        tyres_inner_temperature=(95, 96, 97, 98),
        tyres_pressure=(21.0, 21.1, 21.2, 21.3),
        engine_temperature=110,
        tyres_wear=(30.5, 31.25, 29.75, 28.0),
        engine_damage=7,
        ers_deploy_mode=2,
    )

    assert frame.tyre_surface_temperature_c == (80, 81, 82, 83)
    assert frame.tyre_internal_temperature_c == (95, 96, 97, 98)
    assert frame.engine_temperature_c == 110
    assert frame.ers_mode == 2
    assert frame.engine_damage == pytest.approx(7.0)
    # m_tyresWear is fractional on the wire, so it must not be truncated to an int.
    assert frame.tyre_wear == pytest.approx((30.5, 31.25, 29.75, 28.0))
    # Tyre pressure is a float32 field, so it round-trips within single precision.
    assert frame.tyre_pressure == pytest.approx((21.0, 21.1, 21.2, 21.3), abs=1e-4)
    # The promoted values must not also be mirrored into extra: two copies of one value
    # can drift apart, and a recording would carry the data twice.
    assert "tyres_surface_temperature" not in frame.extra
    assert "tyres_pressure" not in frame.extra
    assert "engine_temperature" not in frame.extra
    assert "ers_deploy_mode" not in frame.extra
    # The compound id and visual compound are genuinely different from the resolved
    # name, so they stay in extra.
    assert frame.extra["tyre_compound_id"] == 18
    assert frame.extra["visual_tyre_compound"] == "C3"
    assert frame.damage["tyre_wear"] == pytest.approx((30.5, 31.25, 29.75, 28.0))


def test_health_fields_default_to_safe_neutral_values():
    """A frame with no packets must expose neutral values, never raise or guess.

    Defaults are all-zero/zeroed tuples rather than ``None`` so a consumer can do
    arithmetic on them without a None check, and so a partially-populated frame from a
    racing start is still safe to use.
    """
    frame = TelemetryFrame()

    assert frame.tyre_surface_temperature_c == (0, 0, 0, 0)
    assert frame.tyre_internal_temperature_c == (0, 0, 0, 0)
    assert frame.tyre_wear == (0.0, 0.0, 0.0, 0.0)
    assert frame.tyre_pressure == (0.0, 0.0, 0.0, 0.0)
    assert frame.engine_damage == 0.0
    assert frame.engine_temperature_c == 0.0
    assert frame.ers_mode == 0


def test_missing_health_packets_leave_health_fields_at_defaults():
    """If the status/damage packets never arrive, health fields must stay neutral.

    Telemetry arrives at different rates per packet type, so a frame can be emitted
    before the Car Status or Car Damage packet has been seen. The adapter must not
    fabricate values in that window.
    """
    adapter = F1_2021Adapter(control_scale="percent")
    adapter.process_datagram(S.build_session_packet())
    adapter.process_datagram(S.build_participants_packet())
    adapter.process_datagram(S.build_lap_data_packet())
    adapter.process_datagram(S.build_car_telemetry_packet())
    frame = adapter.process_datagram(S.build_motion_packet())

    assert frame is not None
    # Car Telemetry did arrive, so its fields are populated.
    assert frame.tyre_surface_temperature_c == (60, 60, 62, 62)
    # Car Status and Car Damage did not, so these stay neutral instead of guessing.
    assert frame.tyre_wear == (0.0, 0.0, 0.0, 0.0)
    assert frame.engine_damage == 0.0
    assert frame.ers_mode == 0
    assert frame.tyre_compound == "unknown"


def test_frame_omits_health_fields_that_f1_2021_cannot_supply():
    """F1 2021 has no tyre status bitfield, tyre life or gear-clutch field.

    Those arrived in later titles. Modelling them as always-zero fields would imply the
    car reports them, so they must be absent from the dataclass entirely.
    """
    field_names = {f.name for f in dataclasses.fields(TelemetryFrame)}

    assert "tyre_status" not in field_names
    assert "tyre_life_remaining_laps" not in field_names
    assert "gear_clutch" not in field_names


def test_adapter_resolves_the_player_car_from_participants():
    adapter = F1_2021Adapter(control_scale="percent")
    frame = _feed(adapter, player_car_index=5)
    assert adapter.player_car_index == 0  # m_yourTelemetry marks car 0
    assert frame.speed_kmh == 251


def test_adapter_marks_frame_invalid_when_required_packets_are_missing():
    adapter = F1_2021Adapter(control_scale="percent")
    frame = adapter.process_datagram(S.build_motion_packet())
    assert frame is not None
    assert not frame.valid
    assert "car telemetry missing or stale" in frame.invalid_reason
    assert "lap data missing or stale" in frame.invalid_reason
    assert adapter.invalid_frames == 1


def test_adapter_marks_frame_invalid_on_implausible_values():
    adapter = F1_2021Adapter(control_scale="percent")
    frame = _feed(adapter, speed_kph=900)
    assert not frame.valid
    assert "implausible speed" in frame.invalid_reason


def test_adapter_marks_frame_invalid_when_stale_inputs_expire():
    adapter = F1_2021Adapter(control_scale="percent", stale_after_s={"car_telemetry": 0.0})
    _feed(adapter)
    frame = adapter.process_datagram(S.build_motion_packet(session_time=1.0))
    assert not frame.valid
    assert "stale" in frame.invalid_reason


def test_adapter_resets_on_a_new_session():
    adapter = F1_2021Adapter(control_scale="percent")
    _feed(adapter, session_uid=1)
    assert adapter.snapshot.session is not None
    adapter.process_datagram(S.build_session_packet(session_uid=2))
    assert adapter.session_uid == 2
    assert adapter.snapshot.frame is None


def test_adapter_uses_the_injected_curvature_provider():
    adapter = F1_2021Adapter(control_scale="percent", curvature_provider=lambda x, y, z: 0.0125)
    frame = _feed(adapter)
    assert frame.curvature == pytest.approx(0.0125)


def test_adapter_survives_a_broken_curvature_provider():
    def broken(x, y, z):
        raise RuntimeError("geometry is not loaded")

    adapter = F1_2021Adapter(control_scale="percent", curvature_provider=broken)
    frame = _feed(adapter)
    # Unknown, not zero: a provider that failed is not evidence of a straight.
    assert frame.curvature is None
    assert frame.valid


def test_a_provider_reporting_the_car_off_the_line_reaches_the_frame_as_none():
    # A curvature provider says None when the car is not on the reference line. Flattening
    # that to 0.0 would report a car in the gravel as being on a gentle straight, which is
    # the mistake a curvature-based reward or corner-speed policy would act on.
    adapter = F1_2021Adapter(control_scale="percent", curvature_provider=lambda x, y, z: None)
    frame = _feed(adapter)
    assert frame.curvature is None
    assert frame.valid


@pytest.mark.parametrize("bad", [float("nan"), float("inf"), "not a number"])
def test_a_non_finite_or_unusable_curvature_reaches_the_frame_as_none(bad):
    adapter = F1_2021Adapter(control_scale="percent", curvature_provider=lambda x, y, z: bad)
    frame = _feed(adapter)
    assert frame.curvature is None
    assert frame.valid


def test_a_frame_has_no_curvature_until_a_provider_is_configured():
    # The default is None rather than 0.0 so that "no geometry loaded" cannot be mistaken
    # for a measured straight by anything downstream.
    assert _feed(F1_2021Adapter(control_scale="percent")).curvature is None


def test_adapter_accumulates_damage_summary():
    adapter = F1_2021Adapter(control_scale="percent")
    frame = _feed(adapter, engine_damage=7, floor_damage=5, rear_wing_damage=3)
    assert frame.damage["power_worst"] == 7
    assert frame.damage["aero_worst"] == 5
    assert frame.damage["total"] > 0


def test_adapter_reports_track_name_and_weather():
    adapter = F1_2021Adapter(control_scale="percent")
    frame = _feed(adapter, track_id=0, weather=int(P.Weather.HEAVY_RAIN))
    assert frame.extra["track_name"] == "Melbourne"
    assert frame.weather == int(P.Weather.HEAVY_RAIN)
    assert frame.session_type == int(P.SessionType.RACE)


def test_adapter_acceleration_comes_from_gforce_not_angular_acceleration():
    """Regression: the player block's angular acceleration leaked into the linear field."""
    adapter = F1_2021Adapter(control_scale="percent")
    frame = _feed(adapter, acceleration=(0.4, 0.2, 0.1))
    # TelemetryFrame.acceleration is (vertical, lateral, longitudinal) in g.
    assert frame.acceleration == pytest.approx((0.4, 0.2, 0.1), abs=1e-6)
    assert frame.lateral_g == pytest.approx(0.2, abs=1e-6)
    assert frame.longitudinal_g == pytest.approx(0.1, abs=1e-6)
    # The player block's own angular channels must still be reported separately.
    assert frame.angular_velocity == pytest.approx((0.1, 0.05, 0.01), abs=1e-6)
    assert frame.acceleration != pytest.approx(frame.angular_velocity, abs=1e-3)


def test_adapter_takes_the_session_clock_from_the_motion_header():
    adapter = F1_2021Adapter(control_scale="percent")
    frame = _feed(adapter, session_time=12.5)
    assert frame.session_time_s == pytest.approx(12.5, abs=1e-3)


def test_adapter_converts_session_time_left_from_minutes_not_milliseconds():
    """m_sessionTimeLeft is a uint16 minute count; 300 min is 18000 s, not 0.3 s."""
    adapter = F1_2021Adapter(control_scale="percent")
    frame = _feed(adapter, session_time_left_minutes=300)
    assert frame.extra["session_time_left_s"] == 18000.0


def test_adapter_describe_and_stats_do_not_raise_before_a_session():
    adapter = F1_2021Adapter()
    assert "waiting for Session" in adapter.describe()
    assert adapter.stats()["frames_emitted"] == 0


# --------------------------------------------------------------------------- #
# UDP transport
# --------------------------------------------------------------------------- #


def _wait_for(predicate: Callable[[], bool], timeout_s: float = 5.0, poll_s: float = 0.01) -> bool:
    """Poll ``predicate`` until true or the timeout expires."""
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(poll_s)
    return predicate()


def test_receiver_does_not_mistake_non_motion_packets_for_failures():
    """A healthy F1 2021 stream is 1 Motion packet in 12; the rest are not errors."""
    adapter = F1_2021Adapter(control_scale="percent")
    _feed(adapter)
    receiver = UdpTelemetryReceiver("127.0.0.1", 0, adapter.process_datagram)
    try:
        # Port 0 asks the OS for a free port; bound_port reports what it gave us.
        receiver.start()
        assert receiver.bound_port > 0
        sender = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        for data in S.build_all_packets().values():
            sender.sendto(data, (receiver.ip, receiver.bound_port))
        sender.close()

        assert receiver.wait_for_frames(1, timeout_s=5.0), "no frame was published"
        # The frame is published on the Motion packet, which is not the last to arrive,
        # so wait for the whole datagram set before asserting exact counts.
        _wait_for(lambda: receiver.stats.packets_received == 12, timeout_s=5.0)
        stats = receiver.stats
        assert stats.parse_failures == 0
        # One Motion packet publishes a frame; the other eleven are ignored, not failed.
        assert stats.frames_published == 1
        assert stats.datagrams_ignored == 11
        assert receiver.buffer.latest is not None
    finally:
        receiver.close()


def test_receiver_survives_a_parse_callable_that_raises():
    calls: list[int] = []

    def flaky(payload: bytes):
        calls.append(1)
        if len(calls) == 1:
            raise ValueError("boom")
        return TelemetryFrame(speed_kmh=1.0)

    receiver = UdpTelemetryReceiver("127.0.0.1", 0, flaky)
    try:
        receiver.start()
        sender = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        for _ in range(3):
            sender.sendto(b"x" * 8, (receiver.ip, receiver.bound_port))
        sender.close()

        assert receiver.wait_for_frames(1, timeout_s=5.0)
        assert receiver.stats.parse_failures == 1
        assert receiver.stats.packets_received >= 2
    finally:
        receiver.close()
