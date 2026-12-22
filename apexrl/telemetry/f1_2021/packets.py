"""F1 2021 UDP packet layouts, decoded from the official specification.

Source of truth
---------------
The Codemasters / EA *F1 2021 UDP Specification* ("Data Output from F1 2021"),
published on the official Codemasters forum thread and mirrored verbatim in
community repositories. Every layout in this module is transcribed from that
document; the documented packet sizes are recorded in
:data:`DOCUMENTED_PACKET_SIZES` and are asserted against the computed layout sizes
by ``tests/test_f1_2021_packets.py``.

Wire format facts taken from the specification
---------------------------------------------
* **Little endian** ("all values are encoded using Little Endian format").
* **Packed** ("all data is packed, there is no padding used").
* ``float`` is IEEE-754 32-bit, ``double`` is 64-bit.
* ``m_packetFormat`` equals ``2021``.
* The common header is **24 bytes** and every packet body follows it.
* A maximum of **22** cars is transmitted.
* Direction vectors are ``int16`` normalised to [-1, 1] via ``value / 32767.0``.

Deliberate omissions
--------------------
F1 2021 defines exactly **twelve** packet types, ``m_packetId`` 0-11. *Tyre Sets*
(12), *Motion Ex* (13) and *EventList* (14) do **not** exist in F1 2021; they were
introduced in F1 2022 and later. They are therefore absent here rather than being
fabricated. F1 2021 also has no ``m_sessionTrackFlags`` field, so pit-lane state is
taken from ``m_pitStatus`` in the Lap Data packet.
"""

from __future__ import annotations

from dataclasses import dataclass, fields as dataclass_fields
from enum import IntEnum
from typing import Any, ClassVar, Mapping, Sequence

# --------------------------------------------------------------------------- #
# Wire primitives
# --------------------------------------------------------------------------- #

#: Size in bytes of each supported C type.
CTYPE_SIZE: Mapping[str, int] = {
    "uint8": 1,
    "int8": 1,
    "uint16": 2,
    "int16": 2,
    "uint32": 4,
    "int32": 4,
    "float": 4,
    "uint64": 8,
    "double": 8,
    "char": 1,
}

#: ``struct`` format character for each supported C type.
CTYPE_FORMAT: Mapping[str, str] = {
    "uint8": "B",
    "int8": "b",
    "uint16": "H",
    "int16": "h",
    "uint32": "I",
    "int32": "i",
    "float": "f",
    "uint64": "Q",
    "double": "d",
    "char": "c",
}

#: Python type annotation for each supported C type.
CTYPE_ANNOTATION: Mapping[str, type] = {
    "uint8": int,
    "int8": int,
    "uint16": int,
    "int16": int,
    "uint32": int,
    "int32": int,
    "float": float,
    "uint64": int,
    "double": float,
    "char": str,
}

#: Byte order prefix - the specification mandates little endian.
BYTE_ORDER = "<"

#: Length of the common packet header, in bytes.
HEADER_SIZE = 24

#: ``m_packetFormat`` value identifying an F1 2021 stream.
PACKET_FORMAT_F1_2021 = 2021

#: Maximum number of cars present in any F1 2021 UDP packet array.
MAX_CARS_IN_PACKET = 22

#: Value used by the game to mean "index not set".
NO_CAR_INDEX = 255

#: Value of ``m_secondaryPlayerCarIndex`` when there is no split-screen player.
NO_SECONDARY_PLAYER = 255


# --------------------------------------------------------------------------- #
# Declarative layout description
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class Field:
    """One field (or fixed-length array) inside a struct.

    A field is either a run of a *wire primitive* (``ctype``) or a run of a *nested
    struct* (``element``). Nested structs are what make layouts such as the Session
    packet's 21 marshal zones and 56 weather-forecast samples describable by the same
    mechanism as a scalar.

    Attributes:
        name: Attribute name on the generated dataclass.
        ctype: Key into :data:`CTYPE_SIZE` / :data:`CTYPE_FORMAT`. Ignored when
            ``element`` is given, but kept as the element's name for readability.
        count: Number of consecutive elements. ``1`` for a scalar.
        kind: ``"scalar"``, ``"array"`` or ``"string"``.
        element: Layout of a nested struct, for array-of-struct fields. ``None`` for
            primitive fields.
    """

    name: str
    ctype: str
    count: int = 1
    kind: str = "scalar"
    element: "StructSpec | None" = None

    def __post_init__(self) -> None:
        if self.kind not in {"scalar", "array", "string"}:
            raise ValueError(f"Unsupported field kind {self.kind!r} for field {self.name!r}")
        if self.kind == "array" and self.count < 1:
            raise ValueError(f"Array field {self.name!r} needs count >= 1")

        if self.element is not None:
            if self.kind != "array":
                raise ValueError(
                    f"Field {self.name!r} nests {self.element.name!r}, so it must be an array"
                )
            if self.ctype != self.element.name:
                raise ValueError(
                    f"Field {self.name!r} declares ctype {self.ctype!r} but nests "
                    f"{self.element.name!r}"
                )
            return

        if self.ctype not in CTYPE_SIZE:
            raise ValueError(f"Unsupported wire type {self.ctype!r} for field {self.name!r}")
        if self.kind == "string" and self.ctype != "char":
            raise ValueError(f"String field {self.name!r} must use the 'char' wire type")

    @property
    def is_nested(self) -> bool:
        """Whether this field is an array of nested structs."""
        return self.element is not None

    @property
    def size(self) -> int:
        """Total size of this field in bytes."""
        if self.element is not None:
            return self.element.size * self.count
        return CTYPE_SIZE[self.ctype] * self.count

    @property
    def item_count(self) -> int:
        """Number of primitive values this field contributes to a ``struct`` unpack.

        This is deliberately distinct from :attr:`size`: a field of 105 packed bytes
        is only 42 unpacked items. Mixing the two is the classic way to slice a
        decoded tuple incorrectly, so both are exposed explicitly.
        """
        if self.element is not None:
            return self.element.item_count * self.count
        return self.count

    @property
    def struct_format(self) -> str:
        """``struct`` format fragment for this field, e.g. ``"4f"`` or ``"48c"``."""
        if self.element is not None:
            return self.element.format_string[1:] * self.count
        return CTYPE_FORMAT[self.ctype] * self.count

    @property
    def annotation(self) -> Any:
        """Type annotation for the generated dataclass attribute."""
        if self.element is not None:
            # Resolved to the generated dataclass at runtime; see ELEMENT_CLASSES.
            return Any
        base = CTYPE_ANNOTATION[self.ctype]
        if self.kind == "string":
            return str
        if self.kind == "array":
            return tuple[base, ...]
        return base


@dataclass(frozen=True)
class StructSpec:
    """A packed, little-endian struct layout.

    ``StructSpec`` is the single source of truth: the generated ``struct`` format
    string, the computed byte size and the generated dataclass are all derived from
    the field list, so the parser and the size assertions can never drift apart.
    """

    name: str
    fields: tuple[Field, ...]

    @property
    def format_string(self) -> str:
        """Complete ``struct`` format string including the byte-order prefix."""
        return BYTE_ORDER + "".join(f.struct_format for f in self.fields)

    @property
    def size(self) -> int:
        """Total packed size of the struct in bytes."""
        return sum(f.size for f in self.fields)

    @property
    def item_count(self) -> int:
        """Number of primitive values a ``struct.unpack`` of this spec returns.

        For a 60-byte ``CarMotionData`` this is ``18``, not ``60``. Slicing an
        unpacked tuple must use this, never :attr:`size`.
        """
        return sum(f.item_count for f in self.fields)

    @property
    def field_names(self) -> tuple[str, ...]:
        return tuple(f.name for f in self.fields)


def _f(name: str, ctype: str, count: int = 1, kind: str = "scalar") -> Field:
    """Terse field constructor used to keep the layout tables readable."""
    return Field(name=name, ctype=ctype, count=count, kind=kind)


def _arr4(name: str, ctype: str) -> Field:
    """A 4-element array, i.e. one value per wheel in F1 telemetry."""
    return Field(name=name, ctype=ctype, count=4, kind="array")


def _nested(name: str, element: "StructSpec", count: int) -> Field:
    """An array of ``count`` copies of a nested struct."""
    return Field(
        name=name, ctype=element.name, count=count, kind="array", element=element
    )


# --------------------------------------------------------------------------- #
# Header
# --------------------------------------------------------------------------- #

HEADER_SPEC = StructSpec(
    name="PacketHeader",
    fields=(
        _f("m_packetFormat", "uint16"),
        _f("m_gameMajorVersion", "uint8"),
        _f("m_gameMinorVersion", "uint8"),
        _f("m_packetVersion", "uint8"),
        _f("m_packetId", "uint8"),
        _f("m_sessionUID", "uint64"),
        _f("m_sessionTime", "float"),
        _f("m_frameIdentifier", "uint32"),
        _f("m_playerCarIndex", "uint8"),
        _f("m_secondaryPlayerCarIndex", "uint8"),
    ),
)
assert HEADER_SPEC.size == HEADER_SIZE, (
    f"Header spec is {HEADER_SPEC.size} bytes, expected {HEADER_SIZE}"
)


# --------------------------------------------------------------------------- #
# Enumerations
# --------------------------------------------------------------------------- #


class PacketId(IntEnum):
    """``m_packetId`` values. F1 2021 defines 0-11 only."""

    MOTION = 0
    SESSION = 1
    LAP_DATA = 2
    EVENT = 3
    PARTICIPANTS = 4
    CAR_SETUPS = 5
    CAR_TELEMETRY = 6
    CAR_STATUS = 7
    FINAL_CLASSIFICATION = 8
    LOBBY_INFO = 9
    CAR_DAMAGE = 10
    SESSION_HISTORY = 11


#: Human-readable packet names, indexed by ``m_packetId``.
PACKET_NAMES: Mapping[int, str] = {
    PacketId.MOTION: "Motion",
    PacketId.SESSION: "Session",
    PacketId.LAP_DATA: "Lap Data",
    PacketId.EVENT: "Event",
    PacketId.PARTICIPANTS: "Participants",
    PacketId.CAR_SETUPS: "Car Setups",
    PacketId.CAR_TELEMETRY: "Car Telemetry",
    PacketId.CAR_STATUS: "Car Status",
    PacketId.FINAL_CLASSIFICATION: "Final Classification",
    PacketId.LOBBY_INFO: "Lobby Info",
    PacketId.CAR_DAMAGE: "Car Damage",
    PacketId.SESSION_HISTORY: "Session History",
}

#: Documented send frequency per packet, straight from the specification.
PACKET_FREQUENCIES: Mapping[int, str] = {
    PacketId.MOTION: "rate as specified in menus",
    PacketId.SESSION: "2 per second",
    PacketId.LAP_DATA: "rate as specified in menus",
    PacketId.EVENT: "when the event occurs",
    PacketId.PARTICIPANTS: "every 5 seconds",
    PacketId.CAR_SETUPS: "2 per second",
    PacketId.CAR_TELEMETRY: "rate as specified in menus",
    PacketId.CAR_STATUS: "rate as specified in menus",
    PacketId.FINAL_CLASSIFICATION: "once at the end of a race",
    PacketId.LOBBY_INFO: "two every second when in the lobby",
    PacketId.CAR_DAMAGE: "2 per second",
    PacketId.SESSION_HISTORY: "20 per second, cycling through cars",
}


class SessionType(IntEnum):
    """``m_sessionType`` - F1 2021 extended this list in 2021."""

    UNKNOWN = 0
    P1 = 1
    P2 = 2
    P3 = 3
    SHORT_P = 4
    Q1 = 5
    Q2 = 6
    Q3 = 7
    SHORT_Q = 8
    ONE_SHOT_Q = 9
    RACE = 10
    RACE_2 = 11
    RACE_3 = 12
    TIME_TRIAL = 13


class Weather(IntEnum):
    """``m_weather``."""

    CLEAR = 0
    LIGHT_CLOUD = 1
    OVERCAST = 2
    LIGHT_RAIN = 3
    HEAVY_RAIN = 4
    STORM = 5


class Formula(IntEnum):
    """``m_formula``."""

    F1_MODERN = 0
    F1_CLASSIC = 1
    F2 = 2
    F1_GENERIC = 3


class SurfaceType(IntEnum):
    """``m_surfaceType[4]`` - the surface each wheel is currently on."""

    TARMAC = 0
    RUMBLE_STRIP = 1
    CONCRETE = 2
    ROCK = 3
    GRAVEL = 4
    MUD = 5
    SAND = 6
    GRASS = 7
    WATER = 8
    COBBLESTONE = 9
    METAL = 10
    RIDGED = 11


#: Surfaces considered acceptable racing line material. Anything else is penalised.
GOOD_SURFACES = frozenset(
    {SurfaceType.TARMAC, SurfaceType.RUMBLE_STRIP, SurfaceType.COBBLESTONE, SurfaceType.RIDGED}
)

#: Grip quality per surface, best (0) to worst. The enum ids are *not* ordered by grip,
#: so severity has to be stated explicitly: ``RIDGED`` is id 11 yet grips far better than
#: ``GRASS`` at id 7. Anything ranking a surface off the racing line derives its penalty
#: from this table rather than from comparing raw ids.
SURFACE_SEVERITY: Mapping[SurfaceType, int] = {
    SurfaceType.TARMAC: 0,
    SurfaceType.RUMBLE_STRIP: 1,
    SurfaceType.RIDGED: 2,
    SurfaceType.CONCRETE: 3,
    SurfaceType.COBBLESTONE: 3,
    SurfaceType.METAL: 3,
    SurfaceType.ROCK: 4,
    SurfaceType.GRAVEL: 5,
    SurfaceType.SAND: 6,
    SurfaceType.MUD: 6,
    SurfaceType.GRASS: 7,
    SurfaceType.WATER: 8,
}

#: Severity assumed for a surface id the table does not know about.
UNKNOWN_SURFACE_SEVERITY = 8


def surface_severity(surface: int) -> int:
    """Grip rank of one surface id, where lower is better.

    Unknown ids are treated as the worst case so that a future surface added by a game
    update is handled safely rather than silently treated as tarmac.
    """
    try:
        return SURFACE_SEVERITY[SurfaceType(int(surface))]
    except (ValueError, KeyError):
        return UNKNOWN_SURFACE_SEVERITY


def worst_surface_id(surfaces: Sequence[int]) -> int:
    """Return the id of the least grippy surface in ``surfaces``.

    Ties are broken towards the larger id only so the result is deterministic; the
    severity rank is what actually decides the answer.
    """
    values = [int(s) for s in surfaces]
    if not values:
        return int(SurfaceType.TARMAC)
    return max(values, key=lambda s: (surface_severity(s), s))


class PitStatus(IntEnum):
    """``m_pitStatus`` from the Lap Data packet."""

    NONE = 0
    PITTING = 1
    IN_PIT_AREA = 2


class DriverStatus(IntEnum):
    """``m_driverStatus``."""

    IN_GARAGE = 0
    FLYING_LAP = 1
    IN_LAP = 2
    OUT_LAP = 3
    ON_TRACK = 4


class ResultStatus(IntEnum):
    """``m_resultStatus`` - values were updated for F1 2021."""

    INVALID = 0
    INACTIVE = 1
    ACTIVE = 2
    FINISHED = 3
    DID_NOT_FINISH = 4
    DISQUALIFIED = 5
    NOT_CLASSIFIED = 6
    RETIRED = 7


class SafetyCarStatus(IntEnum):
    """``m_safetyCarStatus``."""

    NO_SAFETY_CAR = 0
    FULL_SAFETY_CAR = 1
    VIRTUAL_SAFETY_CAR = 2
    FORMATION_LAP = 3


class ForecastAccuracy(IntEnum):
    """``m_forecastAccuracy`` - added in F1 2021."""

    PERFECT = 0
    APPROXIMATE = 1


class ERSDeployMode(IntEnum):
    """``m_ersDeployMode``."""

    NONE = 0
    MEDIUM = 1
    HOTLAP = 2
    OVERTAKE = 3


class FuelMix(IntEnum):
    """``m_fuelMix``."""

    LEAN = 0
    STANDARD = 1
    RICH = 2
    MAX = 3


class BrakingAssist(IntEnum):
    """``m_brakingAssist``."""

    OFF = 0
    LOW = 1
    MEDIUM = 2
    HIGH = 3


class GearboxAssist(IntEnum):
    """``m_gearboxAssist``."""

    MANUAL = 1
    MANUAL_WITH_SUGGESTION = 2
    AUTO = 3


class DynamicRacingLine(IntEnum):
    """``m_dynamicRacingLine`` assist setting."""

    OFF = 0
    CORNERS_ONLY = 1
    FULL = 2


class AssistLevel(IntEnum):
    """Shared scale for the Session packet's on/off-style assist fields.

    ``m_steeringAssist``, ``m_pitAssist``, ``m_pitReleaseAssist``, ``m_ERSAssist``
    and ``m_DRSAssist`` all use this 0/1/2 scale, unlike ``m_brakingAssist`` and
    ``m_gearboxAssist`` which have their own enumerations above.
    """

    OFF = 0
    MEDIUM = 1
    FULL = 2


#: Session packet assist fields that share :class:`AssistLevel`.
SESSION_ASSIST_FIELDS = (
    "m_steeringAssist",
    "m_pitAssist",
    "m_pitReleaseAssist",
    "m_ERSAssist",
    "m_DRSAssist",
)


class FIAFlag(IntEnum):
    """``m_vehicleFiaFlags``. Note ``-1`` means invalid/unknown."""

    NONE = 0
    GREEN = 1
    BLUE = 2
    YELLOW = 3
    RED = 4


class EventCode(str):
    """``m_eventStringCode`` values, already decoded from four ASCII bytes."""


#: Event string codes from the specification's "Event String Codes" table.
EVENT_CODES: Mapping[str, str] = {
    "SSTA": "Session Started",
    "SEND": "Session Ended",
    "FTLP": "Fastest Lap",
    "RTMT": "Retirement",
    "DRSE": "DRS enabled",
    "DRSD": "DRS disabled",
    "TMPT": "Team mate in pits",
    "CHQF": "Chequered flag",
    "RCWN": "Race Winner",
    "PENA": "Penalty Issued",
    "SPTP": "Speed Trap Triggered",
    "STLG": "Start lights",
    "LGOT": "Lights out",
    "DTSV": "Drive through served",
    "SGSV": "Stop go served",
    "FLBK": "Flashback",
    "BUTN": "Button status",
}

#: Event codes that carry no additional payload.
EVENTS_WITHOUT_DETAILS = frozenset({"SSTA", "SEND", "DRSE", "DRSD", "CHQF", "LGOT"})

#: Penalty type ids, from the specification's "Penalty types" appendix.
PENALTY_TYPES: Mapping[int, str] = {
    0: "Drive through",
    1: "Stop Go",
    2: "Grid penalty",
    3: "Penalty reminder",
    4: "Time penalty",
    5: "Warning",
    6: "Disqualified",
    7: "Removed from formation lap",
    8: "Parked too long timer",
    9: "Tyre regulations",
    10: "This lap invalidated",
    11: "This and next lap invalidated",
    12: "This lap invalidated without reason",
    13: "This and next lap invalidated without reason",
    14: "This and previous lap invalidated",
    15: "This and previous lap invalidated without reason",
    16: "Retired",
    17: "Black flag timer",
}

#: Infringement type ids, from the specification's "Infringement types" appendix.
INFRINGEMENT_TYPES: Mapping[int, str] = {
    0: "Blocking by slow driving",
    1: "Blocking by wrong way driving",
    2: "Reversing off the start line",
    3: "Big Collision",
    4: "Small Collision",
    5: "Collision failed to hand back position single",
    6: "Collision failed to hand back position multiple",
    7: "Corner cutting gained time",
    8: "Corner cutting overtake single",
    9: "Corner cutting overtake multiple",
    10: "Crossed pit exit lane",
    11: "Ignoring blue flags",
    12: "Ignoring yellow flags",
    13: "Ignoring drive through",
    14: "Too many drive throughs",
    15: "Drive through reminder serve within n laps",
    16: "Drive through reminder serve this lap",
    17: "Pit lane speeding",
    18: "Parked for too long",
    19: "Ignoring tyre regulations",
    20: "Too many penalties",
    21: "Multiple warnings",
    22: "Approaching disqualification",
    23: "Tyre regulations select single",
    24: "Tyre regulations select multiple",
    25: "Lap invalidated corner cutting",
    26: "Lap invalidated running wide",
    27: "Corner cutting ran wide gained time minor",
    28: "Corner cutting ran wide gained time significant",
    29: "Corner cutting ran wide gained time extreme",
    30: "Lap invalidated wall riding",
    31: "Lap invalidated flashback used",
    32: "Lap invalidated reset to track",
    33: "Blocking the pitlane",
    34: "Jump start",
    35: "Safety car to car collision",
    36: "Safety car illegal overtake",
    37: "Safety car exceeding allowed pace",
    38: "Virtual safety car exceeding allowed pace",
    39: "Formation lap below allowed speed",
    40: "Retired mechanical failure",
    41: "Retired terminally damaged",
    42: "Safety car falling too far back",
    43: "Black flag timer",
    44: "Unserved stop go penalty",
    45: "Unserved drive through penalty",
    46: "Engine component change",
    47: "Gearbox change",
    48: "League grid penalty",
    49: "Retry penalty",
    50: "Illegal time gain",
    51: "Mandatory pitstop",
}

#: Button flag bits, from the specification's "Button flags" appendix. These arrive
#: in the Event packet (code "BUTN") in F1 2021, not in Car Telemetry.
BUTTON_FLAGS: Mapping[int, str] = {
    0x00000001: "Cross or A",
    0x00000002: "Triangle or Y",
    0x00000004: "Circle or B",
    0x00000008: "Square or X",
    0x00000010: "D-pad Left",
    0x00000020: "D-pad Right",
    0x00000040: "D-pad Up",
    0x00000080: "D-pad Down",
    0x00000100: "Options or Menu",
    0x00000200: "L1 or LB",
    0x00000400: "R1 or RB",
    0x00000800: "L2 or LT",
    0x00001000: "R2 or RT",
    0x00002000: "Left Stick Click",
    0x00004000: "Right Stick Click",
    0x00008000: "Right Stick Left",
    0x00010000: "Right Stick Right",
    0x00020000: "Right Stick Up",
    0x00040000: "Right Stick Down",
    0x00080000: "Special",
}

#: Track ids 0-29, from the specification's "Track IDs" appendix. Imola (27),
#: Portimao (28) and Jeddah (29) were added for the 2021 season.
TRACK_IDS: Mapping[int, str] = {
    0: "Melbourne",
    1: "Paul Ricard",
    2: "Shanghai",
    3: "Sakhir (Bahrain)",
    4: "Catalunya",
    5: "Monaco",
    6: "Montreal",
    7: "Silverstone",
    8: "Hockenheim",
    9: "Hungaroring",
    10: "Spa",
    11: "Monza",
    12: "Singapore",
    13: "Suzuka",
    14: "Abu Dhabi",
    15: "Texas",
    16: "Brazil",
    17: "Austria",
    18: "Sochi",
    19: "Mexico",
    20: "Baku (Azerbaijan)",
    21: "Sakhir Short",
    22: "Silverstone Short",
    23: "Texas Short",
    24: "Suzuka Short",
    25: "Hanoi",
    26: "Zandvoort",
    27: "Imola",
    28: "Portimao",
    29: "Jeddah",
}

#: Tyre compound ids as reported by ``m_actualTyreCompound``.
TYRE_COMPOUNDS: Mapping[int, str] = {
    7: "Intermediates",
    8: "Wet",
    9: "Dry (Classic)",
    10: "Wet (Classic)",
    11: "Super Soft (F2)",
    12: "Soft (F2)",
    13: "Medium (F2)",
    14: "Hard (F2)",
    15: "Wet (F2)",
    16: "C5",
    17: "C4",
    18: "C3",
    19: "C2",
    20: "C1",
}


def track_name(track_id: int | None) -> str:
    """Resolve a ``m_trackId`` to a human-readable track name.

    Args:
        track_id: Raw track id; ``-1`` means unknown.

    Returns:
        The track name, or ``"Unknown"`` / ``"Unknown (-7)"`` for unmapped ids.
    """
    if track_id is None or track_id < 0:
        return "Unknown"
    return TRACK_IDS.get(int(track_id), f"Unknown ({int(track_id)})")


def surface_name(surface_id: int | None) -> str:
    """Resolve a ``m_surfaceType`` value to a human-readable surface name."""
    if surface_id is None:
        return "Unknown"
    try:
        return SurfaceType(int(surface_id)).name.replace("_", " ").title()
    except ValueError:
        return f"Unknown ({int(surface_id)})"


def button_names(flags: int) -> list[str]:
    """Decode an ``m_buttonStatus`` bitmask into the list of held buttons."""
    return [name for bit, name in BUTTON_FLAGS.items() if flags & bit]


# --------------------------------------------------------------------------- #
# Packet 0 - Motion
# --------------------------------------------------------------------------- #

CAR_MOTION_DATA_SPEC = StructSpec(
    name="CarMotionData",
    fields=(
        _f("m_worldPositionX", "float"),
        _f("m_worldPositionY", "float"),
        _f("m_worldPositionZ", "float"),
        _f("m_worldVelocityX", "float"),
        _f("m_worldVelocityY", "float"),
        _f("m_worldVelocityZ", "float"),
        _f("m_worldForwardDirX", "int16"),
        _f("m_worldForwardDirY", "int16"),
        _f("m_worldForwardDirZ", "int16"),
        _f("m_worldRightDirX", "int16"),
        _f("m_worldRightDirY", "int16"),
        _f("m_worldRightDirZ", "int16"),
        _f("m_gForceLateral", "float"),
        _f("m_gForceLongitudinal", "float"),
        _f("m_gForceVertical", "float"),
        _f("m_yaw", "float"),
        _f("m_pitch", "float"),
        _f("m_roll", "float"),
    ),
)

MOTION_SPEC = StructSpec(
    name="PacketMotionData",
    fields=(
        _nested("m_carMotionData", CAR_MOTION_DATA_SPEC, MAX_CARS_IN_PACKET),
    ),
)
# The player-car-only block follows the per-car array and is described separately
# because it is not a homogeneous struct.
MOTION_PLAYER_BLOCK_FIELDS: tuple[Field, ...] = (
    _arr4("m_suspensionPosition", "float"),
    _arr4("m_suspensionVelocity", "float"),
    _arr4("m_suspensionAcceleration", "float"),
    _arr4("m_wheelSpeed", "float"),
    _arr4("m_wheelSlip", "float"),
    _f("m_localVelocityX", "float"),
    _f("m_localVelocityY", "float"),
    _f("m_localVelocityZ", "float"),
    _f("m_angularVelocityX", "float"),
    _f("m_angularVelocityY", "float"),
    _f("m_angularVelocityZ", "float"),
    _f("m_angularAccelerationX", "float"),
    _f("m_angularAccelerationY", "float"),
    _f("m_angularAccelerationZ", "float"),
    _f("m_frontWheelsAngle", "float"),
)

#: Divisor converting a normalised ``int16`` direction value to a float in [-1, 1].
DIRECTION_DIVISOR = 32767.0

#: Wheel array ordering used by every F1 telemetry wheel field: RL, RR, FL, FR.
WHEEL_ORDER = ("RL", "RR", "FL", "FR")

#: Zero-based index of each wheel within an F1 wheel array.
WHEEL_INDEX = {name: idx for idx, name in enumerate(WHEEL_ORDER)}


# --------------------------------------------------------------------------- #
# Packet 1 - Session
# --------------------------------------------------------------------------- #

MARSHAL_ZONE_SPEC = StructSpec(
    name="MarshalZone",
    fields=(
        _f("m_zoneStart", "float"),
        _f("m_zoneFlag", "int8"),
    ),
)

WEATHER_FORECAST_SAMPLE_SPEC = StructSpec(
    name="WeatherForecastSample",
    fields=(
        _f("m_sessionType", "uint8"),
        _f("m_timeOffset", "uint8"),
        _f("m_weather", "uint8"),
        _f("m_trackTemperature", "int8"),
        _f("m_trackTemperatureChange", "int8"),
        _f("m_airTemperature", "int8"),
        _f("m_airTemperatureChange", "int8"),
        _f("m_rainPercentage", "uint8"),
    ),
)

SESSION_SPEC = StructSpec(
    name="PacketSessionData",
    fields=(
        _f("m_weather", "uint8"),
        _f("m_trackTemperature", "int8"),
        _f("m_airTemperature", "int8"),
        _f("m_totalLaps", "uint8"),
        _f("m_trackLength", "uint16"),
        _f("m_sessionType", "uint8"),
        _f("m_trackId", "int8"),
        _f("m_formula", "uint8"),
        _f("m_sessionTimeLeft", "uint16"),
        _f("m_sessionDuration", "uint16"),
        _f("m_pitSpeedLimit", "uint8"),
        _f("m_gamePaused", "uint8"),
        _f("m_isSpectating", "uint8"),
        _f("m_spectatorCarIndex", "uint8"),
        _f("m_sliProNativeSupport", "uint8"),
        _f("m_numMarshalZones", "uint8"),
        _nested("m_marshalZones", MARSHAL_ZONE_SPEC, 21),
        _f("m_safetyCarStatus", "uint8"),
        _f("m_networkGame", "uint8"),
        _f("m_numWeatherForecastSamples", "uint8"),
        _nested("m_weatherForecastSamples", WEATHER_FORECAST_SAMPLE_SPEC, 56),
        _f("m_forecastAccuracy", "uint8"),
        _f("m_aiDifficulty", "uint8"),
        _f("m_seasonLinkIdentifier", "uint32"),
        _f("m_weekendLinkIdentifier", "uint32"),
        _f("m_sessionLinkIdentifier", "uint32"),
        _f("m_pitStopWindowIdealLap", "uint8"),
        _f("m_pitStopWindowLatestLap", "uint8"),
        _f("m_pitStopRejoinPosition", "uint8"),
        _f("m_steeringAssist", "uint8"),
        _f("m_brakingAssist", "uint8"),
        _f("m_gearboxAssist", "uint8"),
        _f("m_pitAssist", "uint8"),
        _f("m_pitReleaseAssist", "uint8"),
        _f("m_ERSAssist", "uint8"),
        _f("m_DRSAssist", "uint8"),
        _f("m_dynamicRacingLine", "uint8"),
        _f("m_dynamicRacingLineType", "uint8"),
    ),
)


# --------------------------------------------------------------------------- #
# Packet 2 - Lap Data
# --------------------------------------------------------------------------- #

LAP_DATA_SPEC = StructSpec(
    name="LapData",
    fields=(
        _f("m_lastLapTimeInMS", "uint32"),
        _f("m_currentLapTimeInMS", "uint32"),
        _f("m_sector1TimeInMS", "uint16"),
        _f("m_sector2TimeInMS", "uint16"),
        _f("m_lapDistance", "float"),
        _f("m_totalDistance", "float"),
        _f("m_safetyCarDelta", "float"),
        _f("m_carPosition", "uint8"),
        _f("m_currentLapNum", "uint8"),
        _f("m_pitStatus", "uint8"),
        _f("m_numPitStops", "uint8"),
        _f("m_sector", "uint8"),
        _f("m_currentLapInvalid", "uint8"),
        _f("m_penalties", "uint8"),
        _f("m_warnings", "uint8"),
        _f("m_numUnservedDriveThroughPens", "uint8"),
        _f("m_numUnservedStopGoPens", "uint8"),
        _f("m_gridPosition", "uint8"),
        _f("m_driverStatus", "uint8"),
        _f("m_resultStatus", "uint8"),
        _f("m_pitLaneTimerActive", "uint8"),
        _f("m_pitLaneTimeInLaneInMS", "uint16"),
        _f("m_pitStopTimerInMS", "uint16"),
        _f("m_pitStopShouldServePen", "uint8"),
    ),
)


# --------------------------------------------------------------------------- #
# Packet 3 - Event
# --------------------------------------------------------------------------- #

EVENT_DETAILS_SPECS: Mapping[str, StructSpec] = {
    "FTLP": StructSpec(
        "FastestLap",
        (
            _f("vehicleIdx", "uint8"),
            _f("lapTime", "float"),
        ),
    ),
    "RTMT": StructSpec("Retirement", (_f("vehicleIdx", "uint8"),)),
    "TMPT": StructSpec("TeamMateInPits", (_f("vehicleIdx", "uint8"),)),
    "RCWN": StructSpec("RaceWinner", (_f("vehicleIdx", "uint8"),)),
    "PENA": StructSpec(
        "Penalty",
        (
            _f("penaltyType", "uint8"),
            _f("infringementType", "uint8"),
            _f("vehicleIdx", "uint8"),
            _f("otherVehicleIdx", "uint8"),
            _f("time", "uint8"),
            _f("lapNum", "uint8"),
            _f("placesGained", "uint8"),
        ),
    ),
    "SPTP": StructSpec(
        "SpeedTrap",
        (
            _f("vehicleIdx", "uint8"),
            _f("speed", "float"),
            _f("overallFastestInSession", "uint8"),
            _f("driverFastestInSession", "uint8"),
        ),
    ),
    "STLG": StructSpec("StartLights", (_f("numLights", "uint8"),)),
    "DTSV": StructSpec("DriveThroughPenaltyServed", (_f("vehicleIdx", "uint8"),)),
    "SGSV": StructSpec("StopGoPenaltyServed", (_f("vehicleIdx", "uint8"),)),
    "FLBK": StructSpec(
        "Flashback",
        (
            _f("flashbackFrameIdentifier", "uint32"),
            _f("flashbackSessionTime", "float"),
        ),
    ),
    "BUTN": StructSpec("Buttons", (_f("m_buttonStatus", "uint32"),)),
}

#: The union in the specification is sized by its largest member (Flashback, 8 bytes),
#: which is why every Event packet is 36 bytes regardless of the code.
EVENT_DETAILS_UNION_SIZE = 8

#: ``SSTA``/``SEND``/``DRSE``/``DRSD``/``CHQF``/``LGOT`` carry no details.
EVENT_DETAILS_NONE = "None"


# --------------------------------------------------------------------------- #
# Packet 4 - Participants
# --------------------------------------------------------------------------- #

PARTICIPANT_DATA_SPEC = StructSpec(
    name="ParticipantData",
    fields=(
        _f("m_aiControlled", "uint8"),
        _f("m_driverId", "uint8"),
        _f("m_networkId", "uint8"),
        _f("m_teamId", "uint8"),
        _f("m_myTeam", "uint8"),
        _f("m_raceNumber", "uint8"),
        _f("m_nationality", "uint8"),
        _f("m_name", "char", 48, "string"),
        _f("m_yourTelemetry", "uint8"),
    ),
)


# --------------------------------------------------------------------------- #
# Packet 5 - Car Setups
# --------------------------------------------------------------------------- #

CAR_SETUP_DATA_SPEC = StructSpec(
    name="CarSetupData",
    fields=(
        _f("m_frontWing", "uint8"),
        _f("m_rearWing", "uint8"),
        _f("m_onThrottle", "uint8"),
        _f("m_offThrottle", "uint8"),
        _f("m_frontCamber", "float"),
        _f("m_rearCamber", "float"),
        _f("m_frontToe", "float"),
        _f("m_rearToe", "float"),
        _f("m_frontSuspension", "uint8"),
        _f("m_rearSuspension", "uint8"),
        _f("m_frontAntiRollBar", "uint8"),
        _f("m_rearAntiRollBar", "uint8"),
        _f("m_frontSuspensionHeight", "uint8"),
        _f("m_rearSuspensionHeight", "uint8"),
        _f("m_brakePressure", "uint8"),
        _f("m_brakeBias", "uint8"),
        _f("m_rearLeftTyrePressure", "float"),
        _f("m_rearRightTyrePressure", "float"),
        _f("m_frontLeftTyrePressure", "float"),
        _f("m_frontRightTyrePressure", "float"),
        _f("m_ballast", "uint8"),
        _f("m_fuelLoad", "float"),
    ),
)


# --------------------------------------------------------------------------- #
# Packet 6 - Car Telemetry
# --------------------------------------------------------------------------- #

CAR_TELEMETRY_DATA_SPEC = StructSpec(
    name="CarTelemetryData",
    fields=(
        _f("m_speed", "uint16"),
        _f("m_throttle", "float"),
        _f("m_steer", "float"),
        _f("m_brake", "float"),
        _f("m_clutch", "uint8"),
        _f("m_gear", "int8"),
        _f("m_engineRPM", "uint16"),
        _f("m_drs", "uint8"),
        _f("m_revLightsPercent", "uint8"),
        _f("m_revLightsBitValue", "uint16"),
        _arr4("m_brakesTemperature", "uint16"),
        _arr4("m_tyresSurfaceTemperature", "uint8"),
        _arr4("m_tyresInnerTemperature", "uint8"),
        _f("m_engineTemperature", "uint16"),
        _arr4("m_tyresPressure", "float"),
        _arr4("m_surfaceType", "uint8"),
    ),
)

#: The three trailing fields of the Car Telemetry packet, after the car array.
CAR_TELEMETRY_TRAILER_SPEC = StructSpec(
    name="PacketCarTelemetryTrailer",
    fields=(
        _f("m_mfdPanelIndex", "uint8"),
        _f("m_mfdPanelIndexSecondaryPlayer", "uint8"),
        _f("m_suggestedGear", "int8"),
    ),
)


# --------------------------------------------------------------------------- #
# Packet 7 - Car Status
# --------------------------------------------------------------------------- #

CAR_STATUS_DATA_SPEC = StructSpec(
    name="CarStatusData",
    fields=(
        _f("m_tractionControl", "uint8"),
        _f("m_antiLockBrakes", "uint8"),
        _f("m_fuelMix", "uint8"),
        _f("m_frontBrakeBias", "uint8"),
        _f("m_pitLimiterStatus", "uint8"),
        _f("m_fuelInTank", "float"),
        _f("m_fuelCapacity", "float"),
        _f("m_fuelRemainingLaps", "float"),
        _f("m_maxRPM", "uint16"),
        _f("m_idleRPM", "uint16"),
        _f("m_maxGears", "uint8"),
        _f("m_drsAllowed", "uint8"),
        _f("m_drsActivationDistance", "uint16"),
        _f("m_actualTyreCompound", "uint8"),
        _f("m_visualTyreCompound", "uint8"),
        _f("m_tyresAgeLaps", "uint8"),
        _f("m_vehicleFiaFlags", "int8"),
        _f("m_ersStoreEnergy", "float"),
        _f("m_ersDeployMode", "uint8"),
        _f("m_ersHarvestedThisLapMGUK", "float"),
        _f("m_ersHarvestedThisLapMGUH", "float"),
        _f("m_ersDeployedThisLap", "float"),
        _f("m_networkPaused", "uint8"),
    ),
)


# --------------------------------------------------------------------------- #
# Packet 8 - Final Classification
# --------------------------------------------------------------------------- #

# NOTE: ``m_totalRaceTime`` is a 64-bit double in the F1 2021 Final Classification
# packet. Verified by byte arithmetic: 24 + 1 + 22 * 37 == 839, the size documented
# in the specification. Treating it as a float yields 751 bytes and breaks parsing.
FINAL_CLASSIFICATION_DATA_SPEC = StructSpec(
    name="FinalClassificationData",
    fields=(
        _f("m_position", "uint8"),
        _f("m_numLaps", "uint8"),
        _f("m_gridPosition", "uint8"),
        _f("m_points", "uint8"),
        _f("m_numPitStops", "uint8"),
        _f("m_resultStatus", "uint8"),
        _f("m_bestLapTimeInMS", "uint32"),
        _f("m_totalRaceTime", "double"),
        _f("m_penaltiesTime", "uint8"),
        _f("m_numPenalties", "uint8"),
        _f("m_numTyreStints", "uint8"),
        Field("m_tyreStintsActual", "uint8", 8, "array"),
        Field("m_tyreStintsVisual", "uint8", 8, "array"),
    ),
)


# --------------------------------------------------------------------------- #
# Packet 9 - Lobby Info
# --------------------------------------------------------------------------- #

LOBBY_INFO_DATA_SPEC = StructSpec(
    name="LobbyInfoData",
    fields=(
        _f("m_aiControlled", "uint8"),
        _f("m_teamId", "uint8"),
        _f("m_nationality", "uint8"),
        _f("m_name", "char", 48, "string"),
        _f("m_carNumber", "uint8"),
        _f("m_readyStatus", "uint8"),
    ),
)


# --------------------------------------------------------------------------- #
# Packet 10 - Car Damage
# --------------------------------------------------------------------------- #

CAR_DAMAGE_DATA_SPEC = StructSpec(
    name="CarDamageData",
    fields=(
        _arr4("m_tyresWear", "float"),
        _arr4("m_tyresDamage", "uint8"),
        _arr4("m_brakesDamage", "uint8"),
        _f("m_frontLeftWingDamage", "uint8"),
        _f("m_frontRightWingDamage", "uint8"),
        _f("m_rearWingDamage", "uint8"),
        _f("m_floorDamage", "uint8"),
        _f("m_diffuserDamage", "uint8"),
        _f("m_sidepodDamage", "uint8"),
        _f("m_drsFault", "uint8"),
        _f("m_gearBoxDamage", "uint8"),
        _f("m_engineDamage", "uint8"),
        _f("m_engineMGUHWear", "uint8"),
        _f("m_engineESWear", "uint8"),
        _f("m_engineCEWear", "uint8"),
        _f("m_engineICEWear", "uint8"),
        _f("m_engineMGUKWear", "uint8"),
        _f("m_engineTCWear", "uint8"),
    ),
)


# --------------------------------------------------------------------------- #
# Packet 11 - Session History
# --------------------------------------------------------------------------- #

#: Bit flags in ``m_lapValidBitFlags``.
LAP_VALID_FLAG_LAP = 0x01
LAP_VALID_FLAG_SECTOR1 = 0x02
LAP_VALID_FLAG_SECTOR2 = 0x04
LAP_VALID_FLAG_SECTOR3 = 0x08

LAP_HISTORY_DATA_SPEC = StructSpec(
    name="LapHistoryData",
    fields=(
        _f("m_lapTimeInMS", "uint32"),
        _f("m_sector1TimeInMS", "uint16"),
        _f("m_sector2TimeInMS", "uint16"),
        _f("m_sector3TimeInMS", "uint16"),
        _f("m_lapValidBitFlags", "uint8"),
    ),
)

TYRE_STINT_HISTORY_DATA_SPEC = StructSpec(
    name="TyreStintHistoryData",
    fields=(
        _f("m_endLap", "uint8"),
        _f("m_tyreActualCompound", "uint8"),
        _f("m_tyreVisualCompound", "uint8"),
    ),
)


# --------------------------------------------------------------------------- #
# Documented packet sizes and derived total sizes
# --------------------------------------------------------------------------- #

#: Total packet sizes in bytes exactly as printed in the F1 2021 specification
#: ("Size: `N bytes`"), including the 24-byte header.
DOCUMENTED_PACKET_SIZES: Mapping[int, int] = {
    PacketId.MOTION: 1464,
    PacketId.SESSION: 625,
    PacketId.LAP_DATA: 970,
    PacketId.EVENT: 36,
    PacketId.PARTICIPANTS: 1257,
    PacketId.CAR_SETUPS: 1102,
    PacketId.CAR_TELEMETRY: 1347,
    PacketId.CAR_STATUS: 1058,
    PacketId.FINAL_CLASSIFICATION: 839,
    PacketId.LOBBY_INFO: 1191,
    PacketId.CAR_DAMAGE: 882,
    PacketId.SESSION_HISTORY: 1155,
}

#: Number of cars transmitted in each packet. All arrays are sized to the maximum
#: of 22 regardless of how many cars are actually on track.
_CARS = MAX_CARS_IN_PACKET


def _sized(spec: StructSpec, count: int) -> int:
    """Total bytes for ``count`` consecutive copies of ``spec``."""
    return spec.size * count


#: Bytes of header present in every packet.
HEADER_BYTES = HEADER_SIZE

#: Bytes of per-car body, derived from the struct specs.
MOTION_CAR_BYTES = _sized(CAR_MOTION_DATA_SPEC, _CARS)
MOTION_PLAYER_BLOCK_BYTES = sum(f.size for f in MOTION_PLAYER_BLOCK_FIELDS)
SESSION_MARSHAL_ZONE_BYTES = _sized(MARSHAL_ZONE_SPEC, 21)
SESSION_FORECAST_BYTES = _sized(WEATHER_FORECAST_SAMPLE_SPEC, 56)
LAP_DATA_CAR_BYTES = _sized(LAP_DATA_SPEC, _CARS)
PARTICIPANT_CAR_BYTES = _sized(PARTICIPANT_DATA_SPEC, _CARS)
CAR_SETUP_CAR_BYTES = _sized(CAR_SETUP_DATA_SPEC, _CARS)
CAR_TELEMETRY_CAR_BYTES = _sized(CAR_TELEMETRY_DATA_SPEC, _CARS)
CAR_STATUS_CAR_BYTES = _sized(CAR_STATUS_DATA_SPEC, _CARS)
FINAL_CLASSIFICATION_CAR_BYTES = _sized(FINAL_CLASSIFICATION_DATA_SPEC, _CARS)
LOBBY_INFO_CAR_BYTES = _sized(LOBBY_INFO_DATA_SPEC, _CARS)
CAR_DAMAGE_CAR_BYTES = _sized(CAR_DAMAGE_DATA_SPEC, _CARS)
LAP_HISTORY_BYTES = _sized(LAP_HISTORY_DATA_SPEC, 100)
TYRE_STINT_HISTORY_BYTES = _sized(TYRE_STINT_HISTORY_DATA_SPEC, 8)

#: Computed total size of every packet, header included. Asserted against
#: :data:`DOCUMENTED_PACKET_SIZES` in ``tests/test_f1_2021_packets.py`` - a
#: disagreement means the transcription above is wrong.
COMPUTED_PACKET_SIZES: Mapping[int, int] = {
    # 22 x CarMotionData, then the player-car-only block.
    PacketId.MOTION: HEADER_BYTES + MOTION_CAR_BYTES + MOTION_PLAYER_BLOCK_BYTES,
    # SESSION_SPEC.size already contains its 21 marshal zones and 56 forecast samples.
    PacketId.SESSION: HEADER_BYTES + SESSION_SPEC.size,
    PacketId.LAP_DATA: HEADER_BYTES + LAP_DATA_CAR_BYTES,
    # 24-byte header + 4-byte event code + 8-byte union (sized by Flashback).
    PacketId.EVENT: HEADER_BYTES + 4 + EVENT_DETAILS_UNION_SIZE,
    PacketId.PARTICIPANTS: HEADER_BYTES + 1 + PARTICIPANT_CAR_BYTES,
    PacketId.CAR_SETUPS: HEADER_BYTES + CAR_SETUP_CAR_BYTES,
    PacketId.CAR_TELEMETRY: HEADER_BYTES
    + CAR_TELEMETRY_CAR_BYTES
    + CAR_TELEMETRY_TRAILER_SPEC.size,
    PacketId.CAR_STATUS: HEADER_BYTES + CAR_STATUS_CAR_BYTES,
    PacketId.FINAL_CLASSIFICATION: HEADER_BYTES + 1 + FINAL_CLASSIFICATION_CAR_BYTES,
    PacketId.LOBBY_INFO: HEADER_BYTES + 1 + LOBBY_INFO_CAR_BYTES,
    PacketId.CAR_DAMAGE: HEADER_BYTES + CAR_DAMAGE_CAR_BYTES,
    # 7 scalars, then 100 lap-history entries and 8 tyre-stint entries.
    PacketId.SESSION_HISTORY: HEADER_BYTES
    + 7
    + LAP_HISTORY_BYTES
    + TYRE_STINT_HISTORY_BYTES,
}

#: Body spec of the Motion packet's player-car-only block.
MOTION_PLAYER_BLOCK = StructSpec(
    name="MotionPlayerBlock", fields=MOTION_PLAYER_BLOCK_FIELDS
)


# --------------------------------------------------------------------------- #
# Generated dataclasses
# --------------------------------------------------------------------------- #


@dataclass
class _SpecBase:
    """Mixin giving generated structs access to their originating spec."""

    #: Populated on each generated subclass.
    SPEC: ClassVar[StructSpec | None] = None

    def as_dict(self) -> dict[str, Any]:
        """Return this struct as a plain dictionary of its own fields."""
        out: dict[str, Any] = {}
        for f in dataclass_fields(self):
            value = getattr(self, f.name)
            if isinstance(value, tuple):
                out[f.name] = list(value)
            else:
                out[f.name] = value
        return out

    def get(self, name: str, default: Any = None) -> Any:
        """Dict-style accessor for a field."""
        return getattr(self, name, default)


def _make_struct_class(spec: StructSpec) -> type:
    """Build a dataclass for ``spec`` so fields can never drift from the layout."""
    namespace: dict[str, Any] = {
        "__doc__": f"Decoded {spec.name}. Packed little-endian, {spec.size} bytes.",
        "SPEC": spec,
        "__annotations__": {f.name: f.annotation for f in spec.fields},
    }
    cls = dataclass(type(spec.name, (_SpecBase,), namespace))
    return cls


def _make_element_class(spec: StructSpec) -> type:
    """Build the dataclass used for one element of a repeated struct field."""
    fields = tuple(
        Field(f.name, f.ctype, f.count, f.kind, f.element) for f in spec.fields
    )
    flat = StructSpec(name=spec.name, fields=fields)
    namespace: dict[str, Any] = {
        "__doc__": f"One {spec.name} entry.",
        "SPEC": flat,
        "__annotations__": {f.name: f.annotation for f in flat.fields},
    }
    return dataclass(type(spec.name, (_SpecBase,), namespace))


#: Header dataclass.
PacketHeader = _make_struct_class(HEADER_SPEC)

#: Per-entry dataclasses, used inside the repeated packet arrays.
CarMotionData = _make_element_class(CAR_MOTION_DATA_SPEC)
MarshalZone = _make_element_class(MARSHAL_ZONE_SPEC)
WeatherForecastSample = _make_element_class(WEATHER_FORECAST_SAMPLE_SPEC)
LapData = _make_element_class(LAP_DATA_SPEC)
ParticipantData = _make_element_class(PARTICIPANT_DATA_SPEC)
CarSetupData = _make_element_class(CAR_SETUP_DATA_SPEC)
CarTelemetryData = _make_element_class(CAR_TELEMETRY_DATA_SPEC)
CarStatusData = _make_element_class(CAR_STATUS_DATA_SPEC)
FinalClassificationData = _make_element_class(FINAL_CLASSIFICATION_DATA_SPEC)
LobbyInfoData = _make_element_class(LOBBY_INFO_DATA_SPEC)
CarDamageData = _make_element_class(CAR_DAMAGE_DATA_SPEC)
LapHistoryData = _make_element_class(LAP_HISTORY_DATA_SPEC)
TyreStintHistoryData = _make_element_class(TYRE_STINT_HISTORY_DATA_SPEC)
MotionPlayerBlock = _make_element_class(
    StructSpec("MotionPlayerBlock", MOTION_PLAYER_BLOCK_FIELDS)
)

#: Event detail dataclasses, keyed by event code.
EVENT_DETAIL_CLASSES: Mapping[str, type] = {
    code: _make_element_class(spec) for code, spec in EVENT_DETAILS_SPECS.items()
}

#: Trailer dataclass for the Car Telemetry packet.
PacketCarTelemetryTrailer = _make_element_class(CAR_TELEMETRY_TRAILER_SPEC)

#: Body dataclass for the Session packet. Like every other packet body this is a real
#: class rather than a dict, so the adapter can read ``session.m_trackId`` and the
#: nested marshal zones arrive as :class:`MarshalZone` instances.
PacketSessionData = _make_element_class(SESSION_SPEC)

#: Generated dataclass for each nested struct layout, keyed by ``StructSpec.name``.
#: The parser uses this to turn an array-of-struct field into real objects.
ELEMENT_CLASSES: Mapping[str, type] = {
    spec.name: cls
    for spec, cls in (
        (CAR_MOTION_DATA_SPEC, CarMotionData),
        (MARSHAL_ZONE_SPEC, MarshalZone),
        (WEATHER_FORECAST_SAMPLE_SPEC, WeatherForecastSample),
        (LAP_DATA_SPEC, LapData),
        (PARTICIPANT_DATA_SPEC, ParticipantData),
        (CAR_SETUP_DATA_SPEC, CarSetupData),
        (CAR_TELEMETRY_DATA_SPEC, CarTelemetryData),
        (CAR_STATUS_DATA_SPEC, CarStatusData),
        (FINAL_CLASSIFICATION_DATA_SPEC, FinalClassificationData),
        (LOBBY_INFO_DATA_SPEC, LobbyInfoData),
        (CAR_DAMAGE_DATA_SPEC, CarDamageData),
        (LAP_HISTORY_DATA_SPEC, LapHistoryData),
        (TYRE_STINT_HISTORY_DATA_SPEC, TyreStintHistoryData),
        (SESSION_SPEC, PacketSessionData),
    )
}
ELEMENT_CLASSES = {**ELEMENT_CLASSES, **EVENT_DETAIL_CLASSES}


def struct_size(packet_id: int) -> int:
    """Total wire size of ``packet_id`` in bytes, header included.

    Args:
        packet_id: An ``m_packetId`` value.

    Returns:
        The computed size, or ``0`` for an unknown packet id.
    """
    return COMPUTED_PACKET_SIZES.get(packet_id, 0)


def is_known_packet(packet_id: int) -> bool:
    """Whether ``packet_id`` is one of the twelve F1 2021 packet types."""
    return packet_id in DOCUMENTED_PACKET_SIZES
