"""Bounds-checked decoder for F1 2021 UDP packets.

Design
------
Parsing is driven by the declarative :class:`~apexrl.telemetry.f1_2021.packets.StructSpec`
tables, so there is exactly one description of each layout. Every read goes through
:class:`BinaryReader`, which refuses to read past the end of the datagram and raises
:class:`PacketParseError` rather than returning garbage. A malformed or truncated
packet therefore degrades into a logged, counted error instead of silently
corrupting the agent's observations.
"""

from __future__ import annotations

import struct
from typing import Any

from apexrl.telemetry.f1_2021 import packets as P
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)


class PacketParseError(ValueError):
    """Raised when a datagram cannot be decoded as a valid F1 2021 packet."""

    def __init__(self, message: str, *, packet_id: int | None = None, offset: int | None = None):
        super().__init__(message)
        self.packet_id = packet_id
        self.offset = offset


class BinaryReader:
    """Little-endian sequential reader over a fixed byte buffer.

    The reader is intentionally strict: a short read is an error, never a partial
    value. This is what allows the whole telemetry path to be trusted.
    """

    __slots__ = ("_data", "_offset", "_len")

    def __init__(self, data: bytes, offset: int = 0):
        self._data = data
        self._offset = offset
        self._len = len(data)

    @property
    def offset(self) -> int:
        """Current read position."""
        return self._offset

    @property
    def remaining(self) -> int:
        """Bytes left to read."""
        return self._len - self._offset

    def _require(self, count: int, what: str) -> int:
        if self.remaining < count:
            raise PacketParseError(
                f"Truncated packet: need {count} bytes for {what} at offset "
                f"{self._offset}, only {self.remaining} available",
                offset=self._offset,
            )
        start = self._offset
        self._offset += count
        return start

    def unpack(self, fmt: str, what: str) -> tuple[Any, ...]:
        """Unpack a ``struct`` format string at the current position."""
        size = struct.calcsize(P.BYTE_ORDER + fmt)
        start = self._require(size, what)
        return struct.unpack_from(P.BYTE_ORDER + fmt, self._data, start)

    def read_struct(self, spec: P.StructSpec) -> dict[str, Any]:
        """Read one instance of ``spec`` into a plain dict.

        String fields are decoded as UTF-8 with trailing NULs removed, array fields
        become tuples, and array-of-struct fields become tuples of generated
        dataclasses. The result is deliberately a dict so a single generic code path
        can build the generated classes afterwards.
        """
        values = self.unpack(spec.format_string[1:], spec.name)
        return _decode_fields(spec, values)

    def read_struct_array(
        self, spec: P.StructSpec, count: int, element_class: type
    ) -> tuple[Any, ...]:
        """Read ``count`` copies of ``spec`` as instances of ``element_class``."""
        # One unpack for the whole run is markedly faster than count small unpacks
        # and keeps the offset arithmetic trivial. The stride is the element's item
        # count, never its byte size.
        values = self.unpack(spec.format_string[1:] * count, f"{count} x {spec.name}")
        stride = spec.item_count
        return tuple(
            _build(element_class, spec, values[i * stride : (i + 1) * stride])
            for i in range(count)
        )


def _decode_string(chars: tuple[bytes, ...]) -> str:
    """Decode a fixed-length C ``char`` array into a clean Python string."""
    raw = b"".join(chars)
    null = raw.find(b"\x00")
    if null >= 0:
        raw = raw[:null]
    # F1 truncates long names with U+2026; decoding must never raise on odd bytes.
    return raw.decode("utf-8", errors="replace").strip()


def _decode_fields(spec: P.StructSpec, values: tuple[Any, ...]) -> dict[str, Any]:
    """Map a flat tuple of unpacked values onto ``spec``'s field names.

    This is the single place where wire order becomes named data, used both for
    plain-dict decoding and for building the generated dataclasses. Nested
    array-of-struct fields are recursively decoded, so the Session packet's marshal
    zones and weather forecasts come out as real objects.
    """
    out: dict[str, Any] = {}
    index = 0
    for f in spec.fields:
        # The slice width is the number of unpacked items the field occupies, which
        # is not f.count for an array-of-struct field and never f.size.
        width = f.item_count
        chunk = values[index : index + width]
        index += width
        if f.is_nested:
            element = f.element
            assert element is not None  # guaranteed by Field.__post_init__
            element_class = P.ELEMENT_CLASSES[element.name]
            stride = element.item_count
            out[f.name] = tuple(
                _build(element_class, element, chunk[i * stride : (i + 1) * stride])
                for i in range(f.count)
            )
        elif f.kind == "string":
            out[f.name] = _decode_string(chunk)
        elif f.kind == "array":
            out[f.name] = tuple(chunk)
        else:
            out[f.name] = chunk[0]
    return out


def _build(cls: type, spec: P.StructSpec, values: tuple[Any, ...]) -> Any:
    """Instantiate a generated dataclass from a flat tuple of unpacked values."""
    return cls(**_decode_fields(spec, values))


# --------------------------------------------------------------------------- #
# Header
# --------------------------------------------------------------------------- #


def parse_header(data: bytes) -> P.PacketHeader:
    """Decode the 24-byte common header.

    Args:
        data: At least :data:`packets.HEADER_SIZE` bytes.

    Returns:
        The populated :class:`packets.PacketHeader`.

    Raises:
        PacketParseError: If ``data`` is too short to contain a header.
    """
    reader = BinaryReader(data)
    header = _build(P.PacketHeader, P.HEADER_SPEC, reader.unpack(P.HEADER_SPEC.format_string[1:], "header"))
    return header  # type: ignore[return-value]


# --------------------------------------------------------------------------- #
# Per-packet decoders
# --------------------------------------------------------------------------- #


class _MotionPacket:
    __slots__ = ("header", "car_motion_data", "player_block")

    def __init__(self, header, car_motion_data, player_block):
        self.header = header
        self.car_motion_data = car_motion_data
        self.player_block = player_block


class _SessionPacket:
    __slots__ = ("header", "body")

    def __init__(self, header, body):
        self.header = header
        self.body = body


class _LapDataPacket:
    __slots__ = ("header", "car_lap_data")

    def __init__(self, header, car_lap_data):
        self.header = header
        self.car_lap_data = car_lap_data


class _EventPacket:
    __slots__ = ("header", "event_code", "event_description", "details", "details_name")

    def __init__(self, header, event_code, event_description, details, details_name):
        self.header = header
        self.event_code = event_code
        self.event_description = event_description
        self.details = details
        self.details_name = details_name


class _ParticipantsPacket:
    __slots__ = ("header", "num_active_cars", "participants")

    def __init__(self, header, num_active_cars, participants):
        self.header = header
        self.num_active_cars = num_active_cars
        self.participants = participants


class _CarSetupsPacket:
    __slots__ = ("header", "car_setups")

    def __init__(self, header, car_setups):
        self.header = header
        self.car_setups = car_setups


class _CarTelemetryPacket:
    __slots__ = ("header", "car_telemetry_data", "mfd_panel_index", "mfd_panel_index_secondary", "suggested_gear")

    def __init__(self, header, car_telemetry_data, mfd_panel_index, mfd_panel_index_secondary, suggested_gear):
        self.header = header
        self.car_telemetry_data = car_telemetry_data
        self.mfd_panel_index = mfd_panel_index
        self.mfd_panel_index_secondary = mfd_panel_index_secondary
        self.suggested_gear = suggested_gear


class _CarStatusPacket:
    __slots__ = ("header", "car_status_data")

    def __init__(self, header, car_status_data):
        self.header = header
        self.car_status_data = car_status_data


class _FinalClassificationPacket:
    __slots__ = ("header", "num_cars", "classification_data")

    def __init__(self, header, num_cars, classification_data):
        self.header = header
        self.num_cars = num_cars
        self.classification_data = classification_data


class _LobbyInfoPacket:
    __slots__ = ("header", "num_players", "lobby_players")

    def __init__(self, header, num_players, lobby_players):
        self.header = header
        self.num_players = num_players
        self.lobby_players = lobby_players


class _CarDamagePacket:
    __slots__ = ("header", "car_damage_data")

    def __init__(self, header, car_damage_data):
        self.header = header
        self.car_damage_data = car_damage_data


class _SessionHistoryPacket:
    __slots__ = (
        "header",
        "car_index",
        "num_laps",
        "num_tyre_stints",
        "best_lap_time_lap_num",
        "best_sector1_lap_num",
        "best_sector2_lap_num",
        "best_sector3_lap_num",
        "lap_history_data",
        "tyre_stints_history_data",
    )

    def __init__(self, **kwargs):
        for key, value in kwargs.items():
            setattr(self, key, value)

    def lap_is_valid(self, index: int, sector: int | None = None) -> bool:
        """Whether a lap-history entry is flagged valid.

        Args:
            index: Position in :attr:`lap_history_data`.
            sector: ``0``/``1``/``2`` for sector 1/2/3, or ``None`` for the whole lap.
        """
        if not 0 <= index < len(self.lap_history_data):
            return False
        flags = self.lap_history_data[index].m_lapValidBitFlags
        if sector is None:
            return bool(flags & P.LAP_VALID_FLAG_LAP)
        bit = (P.LAP_VALID_FLAG_SECTOR1, P.LAP_VALID_FLAG_SECTOR2, P.LAP_VALID_FLAG_SECTOR3)[sector]
        return bool(flags & bit)


class _UnknownPacket:
    """Placeholder for a packet id that F1 2021 does not define."""

    __slots__ = ("header", "packet_id", "raw_length")

    def __init__(self, header, packet_id, raw_length):
        self.header = header
        self.packet_id = packet_id
        self.raw_length = raw_length


def _decode_motion(reader: BinaryReader, header: P.PacketHeader) -> _MotionPacket:
    cars = reader.read_struct_array(
        P.CAR_MOTION_DATA_SPEC, P.MAX_CARS_IN_PACKET, P.CarMotionData
    )
    block = reader.read_struct(P.MOTION_PLAYER_BLOCK)
    return _MotionPacket(header, cars, P.MotionPlayerBlock(**block))


def _decode_session(reader: BinaryReader, header: P.PacketHeader) -> _SessionPacket:
    # The body is a generated dataclass like every other packet body. Nested marshal
    # zones and weather forecasts are decoded into their element classes by the
    # generic field decoder, so no special handling is needed here.
    values = reader.unpack(P.SESSION_SPEC.format_string[1:], P.SESSION_SPEC.name)
    return _SessionPacket(header, _build(P.PacketSessionData, P.SESSION_SPEC, values))


def _decode_lap_data(reader: BinaryReader, header: P.PacketHeader) -> _LapDataPacket:
    cars = reader.read_struct_array(P.LAP_DATA_SPEC, P.MAX_CARS_IN_PACKET, P.LapData)
    return _LapDataPacket(header, cars)


def _decode_event(reader: BinaryReader, header: P.PacketHeader) -> _EventPacket:
    code_bytes = reader.unpack("4c", "event code")
    code = _decode_string(code_bytes)
    description = P.EVENT_CODES.get(code, "Unknown event")
    remainder = reader.remaining

    if code in P.EVENTS_WITHOUT_DETAILS:
        reader._offset += min(remainder, P.EVENT_DETAILS_UNION_SIZE)
        return _EventPacket(header, code, description, None, P.EVENT_DETAILS_NONE)

    spec = P.EVENT_DETAILS_SPECS.get(code)
    if spec is None:
        # Unknown event code. The union is still 8 bytes on the wire; skip it and
        # report the code so the caller can log it.
        reader._offset += min(remainder, P.EVENT_DETAILS_UNION_SIZE)
        return _EventPacket(header, code, description, None, "Unrecognised")

    if remainder < spec.size:
        raise PacketParseError(
            f"Event {code!r} needs {spec.size} detail bytes, {remainder} available",
            packet_id=P.PacketId.EVENT,
        )
    raw = reader.unpack(spec.format_string[1:], f"event {code} details")
    details = _build(P.EVENT_DETAIL_CLASSES[code], spec, raw)
    # Consume any padding out to the full union size.
    reader._offset += max(0, P.EVENT_DETAILS_UNION_SIZE - spec.size)
    return _EventPacket(header, code, description, details, spec.name)


def _decode_participants(reader: BinaryReader, header: P.PacketHeader) -> _ParticipantsPacket:
    num_active = reader.unpack("B", "num active cars")[0]
    cars = reader.read_struct_array(
        P.PARTICIPANT_DATA_SPEC, P.MAX_CARS_IN_PACKET, P.ParticipantData
    )
    return _ParticipantsPacket(header, num_active, cars)


def _decode_car_setups(reader: BinaryReader, header: P.PacketHeader) -> _CarSetupsPacket:
    cars = reader.read_struct_array(P.CAR_SETUP_DATA_SPEC, P.MAX_CARS_IN_PACKET, P.CarSetupData)
    return _CarSetupsPacket(header, cars)


def _decode_car_telemetry(reader: BinaryReader, header: P.PacketHeader) -> _CarTelemetryPacket:
    cars = reader.read_struct_array(
        P.CAR_TELEMETRY_DATA_SPEC, P.MAX_CARS_IN_PACKET, P.CarTelemetryData
    )
    trailer = reader.unpack(P.CAR_TELEMETRY_TRAILER_SPEC.format_string[1:], "car telemetry trailer")
    return _CarTelemetryPacket(
        header,
        cars,
        trailer[0],
        trailer[1],
        trailer[2],
    )


def _decode_car_status(reader: BinaryReader, header: P.PacketHeader) -> _CarStatusPacket:
    cars = reader.read_struct_array(P.CAR_STATUS_DATA_SPEC, P.MAX_CARS_IN_PACKET, P.CarStatusData)
    return _CarStatusPacket(header, cars)


def _decode_final_classification(
    reader: BinaryReader, header: P.PacketHeader
) -> _FinalClassificationPacket:
    num_cars = reader.unpack("B", "num cars")[0]
    cars = reader.read_struct_array(
        P.FINAL_CLASSIFICATION_DATA_SPEC, P.MAX_CARS_IN_PACKET, P.FinalClassificationData
    )
    return _FinalClassificationPacket(header, num_cars, cars)


def _decode_lobby_info(reader: BinaryReader, header: P.PacketHeader) -> _LobbyInfoPacket:
    num_players = reader.unpack("B", "num players")[0]
    cars = reader.read_struct_array(P.LOBBY_INFO_DATA_SPEC, P.MAX_CARS_IN_PACKET, P.LobbyInfoData)
    return _LobbyInfoPacket(header, num_players, cars)


def _decode_car_damage(reader: BinaryReader, header: P.PacketHeader) -> _CarDamagePacket:
    cars = reader.read_struct_array(P.CAR_DAMAGE_DATA_SPEC, P.MAX_CARS_IN_PACKET, P.CarDamageData)
    return _CarDamagePacket(header, cars)


def _decode_session_history(reader: BinaryReader, header: P.PacketHeader) -> _SessionHistoryPacket:
    scalars = reader.unpack("7B", "session history scalars")
    laps = reader.read_struct_array(P.LAP_HISTORY_DATA_SPEC, 100, P.LapHistoryData)
    stints = reader.read_struct_array(
        P.TYRE_STINT_HISTORY_DATA_SPEC, 8, P.TyreStintHistoryData
    )
    return _SessionHistoryPacket(
        header=header,
        car_index=scalars[0],
        num_laps=scalars[1],
        num_tyre_stints=scalars[2],
        best_lap_time_lap_num=scalars[3],
        best_sector1_lap_num=scalars[4],
        best_sector2_lap_num=scalars[5],
        best_sector3_lap_num=scalars[6],
        lap_history_data=laps,
        tyre_stints_history_data=stints,
    )


#: Dispatch table from packet id to decoder. Each takes (reader, header).
_DECODERS = {
    P.PacketId.MOTION: _decode_motion,
    P.PacketId.SESSION: _decode_session,
    P.PacketId.LAP_DATA: _decode_lap_data,
    P.PacketId.EVENT: _decode_event,
    P.PacketId.PARTICIPANTS: _decode_participants,
    P.PacketId.CAR_SETUPS: _decode_car_setups,
    P.PacketId.CAR_TELEMETRY: _decode_car_telemetry,
    P.PacketId.CAR_STATUS: _decode_car_status,
    P.PacketId.FINAL_CLASSIFICATION: _decode_final_classification,
    P.PacketId.LOBBY_INFO: _decode_lobby_info,
    P.PacketId.CAR_DAMAGE: _decode_car_damage,
    P.PacketId.SESSION_HISTORY: _decode_session_history,
}


def decode_packet(data: bytes, *, strict: bool = True) -> Any:
    """Decode one F1 2021 datagram.

    Args:
        data: The raw UDP payload.
        strict: When ``True`` (default) a packet whose length does not match the
            documented size for its type raises :class:`PacketParseError`. When
            ``False`` the packet is decoded as far as the data allows.

    Returns:
        A typed packet object, or :class:`_UnknownPacket` for a packet id outside
        the F1 2021 range (for example a F1 2022+ stream on the same port).

    Raises:
        PacketParseError: If the data is too short for a header, reports an
            unexpected ``m_packetFormat``, is truncated, or fails a strict size check.
    """
    if len(data) < P.HEADER_SIZE:
        raise PacketParseError(
            f"Datagram of {len(data)} bytes is shorter than the {P.HEADER_SIZE}-byte F1 2021 header"
        )

    header = parse_header(data)

    if header.m_packetFormat != P.PACKET_FORMAT_F1_2021:
        raise PacketParseError(
            f"Unexpected m_packetFormat {header.m_packetFormat}; this parser implements "
            f"F1 2021 (m_packetFormat {P.PACKET_FORMAT_F1_2021}). A different value usually "
            "means the game is set to a different telemetry format version.",
            packet_id=header.m_packetId,
        )

    decoder = _DECODERS.get(header.m_packetId)
    if decoder is None:
        # Not an F1 2021 packet type. Tyre Sets (12), Motion Ex (13) and EventList
        # (14) exist from F1 2022 onwards, so their arrival here means the game is
        # not running the 2021 format.
        _log.warning(
            "Received packet id %d with m_packetFormat %d, which is not an F1 2021 "
            "packet type (0-11). F1 2022+ adds ids 12-14. Ignoring this packet.",
            header.m_packetId,
            header.m_packetFormat,
        )
        return _UnknownPacket(header, header.m_packetId, len(data))

    expected = P.DOCUMENTED_PACKET_SIZES[header.m_packetId]
    if len(data) != expected:
        message = (
            f"{P.PACKET_NAMES[header.m_packetId]} packet is {len(data)} bytes, "
            f"expected {expected}"
        )
        if strict:
            raise PacketParseError(message, packet_id=header.m_packetId)
        _log.warning("%s; decoding leniently", message)
        if len(data) < expected:
            raise PacketParseError(message, packet_id=header.m_packetId)

    reader = BinaryReader(data, P.HEADER_SIZE)
    packet = decoder(reader, header)

    expected_offset = expected
    if reader.offset != expected_offset:
        _log.warning(
            "%s packet consumed %d bytes, expected %d; layout and spec disagree",
            P.PACKET_NAMES[header.m_packetId],
            reader.offset,
            expected_offset,
        )
    return packet


class F1PacketParser:
    """Stateful wrapper around :func:`decode_packet` with error accounting.

    The UDP stream is lossy and may contain noise, so the parser never raises to its
    caller by default. It records what happened and returns ``None`` for a packet it
    could not decode, which keeps the control loop alive.
    """

    def __init__(self, *, strict: bool = False, validate_format: bool = True):
        """
        Args:
            strict: Enforce exact documented packet sizes.
            validate_format: Reject datagrams whose ``m_packetFormat`` is not 2021.
        """
        self.strict = strict
        self.validate_format = validate_format
        self.packets_decoded = 0
        self.packets_failed = 0
        self.last_error: str | None = None
        self.packet_id_counts: dict[int, int] = {}
        self.game_versions: set[tuple[int, int]] = set()
        self.session_uids: set[int] = set()

    def parse(self, data: bytes) -> Any | None:
        """Decode a datagram, returning ``None`` on failure.

        Args:
            data: Raw UDP payload.

        Returns:
            The decoded packet, or ``None`` when it could not be decoded.
        """
        if not self.validate_format and len(data) >= P.HEADER_SIZE:
            # Peek the format so a mismatched stream can still be inspected.
            raw_format = struct.unpack_from(P.BYTE_ORDER + "H", data, 0)[0]
            if raw_format != P.PACKET_FORMAT_F1_2021:
                self._fail(
                    f"m_packetFormat {raw_format} != {P.PACKET_FORMAT_F1_2021} "
                    "(validation disabled; returning None)"
                )
                return None
        try:
            packet = decode_packet(data, strict=self.strict)
        except PacketParseError as exc:
            self._fail(str(exc), exc.packet_id)
            return None

        header = packet.header
        self.packets_decoded += 1
        self.packet_id_counts[header.m_packetId] = (
            self.packet_id_counts.get(header.m_packetId, 0) + 1
        )
        self.game_versions.add((header.m_gameMajorVersion, header.m_gameMinorVersion))
        if len(self.session_uids) < 8:
            self.session_uids.add(header.m_sessionUID)
        return packet

    def _fail(self, message: str, packet_id: int | None = None) -> None:
        self.packets_failed += 1
        self.last_error = message
        if packet_id is not None:
            self.packet_id_counts.setdefault(packet_id, 0)
        # Log the first few failures at warning level, then go quiet so a broken
        # stream cannot flood the console.
        if self.packets_failed <= 5:
            _log.warning("Packet decode failed: %s", message)
        elif self.packets_failed == 6:
            _log.warning("Further packet decode failures will be logged at debug level only")

    @property
    def success_rate(self) -> float:
        """Fraction of received datagrams that decoded successfully."""
        total = self.packets_decoded + self.packets_failed
        return self.packets_decoded / total if total else 0.0

    def stats(self) -> dict[str, Any]:
        """Summary counters for the connection display and the dashboard."""
        return {
            "decoded": self.packets_decoded,
            "failed": self.packets_failed,
            "success_rate": self.success_rate,
            "by_packet": {
                P.PACKET_NAMES.get(pid, f"Unknown({pid})"): count
                for pid, count in sorted(self.packet_id_counts.items())
            },
            "game_versions": [f"{maj}.{mino}" for maj, mino in sorted(self.game_versions)],
            "last_error": self.last_error,
        }
