"""Synthetic timetable adapter (fixtures/timetable.json, SIMULATED).

Resolves the trip form ``{trainNo, from, to, departureDate, departureTime}`` to
scheduled leg times for ``POST /api/trips``:

- ``schedDep`` = the user's ``departureDate`` + ``departureTime`` at the
  boarding stop (IST, +05:30);
- ``schedArr`` = ``schedDep`` + the train's scheduled running time between the
  two stops from the fixture's stop offsets.

Leg 2's scheduled departure must be after leg 1's scheduled arrival at the
change station; ``leg1.to``, ``leg2.from`` and ``changeStation`` must all name
the same station. Validation failures raise ``UnknownTripInput(field, code,
message)`` which the API maps to HTTP 422 ``{field, code, message}``.

The fixture is synthetic demo data (no real timetable / NTES data). Timings
come from the timetable when a leg is not live.
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from datetime import date as date_cls
from typing import Any

from app.adapters.errors import UnknownTripInput
from app.engine import ist_parts, ist_to_epoch
from app.fixtures import fixtures_dir

DATE_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
TIME_RE = re.compile(r"^(\d{2}):(\d{2})$")


def load_timetable() -> dict[str, Any]:
    with (fixtures_dir() / "timetable.json").open("r", encoding="utf-8") as handle:
        return json.load(handle)


def station_record(code: str | None) -> dict[str, Any] | None:
    if not isinstance(code, str) or not code.strip():
        return None
    stations = load_timetable().get("stations", {})
    return stations.get(code.strip().upper())


def _normalise_train_no(value: str) -> str:
    raw = value.strip().upper()
    if raw.isdigit():
        return raw.zfill(5)
    return raw


def find_train(value: str) -> dict[str, Any] | None:
    """Look up a train by number (preferred) or by name, case-insensitive."""
    if not isinstance(value, str) or not value.strip():
        return None
    wanted = _normalise_train_no(value)
    wanted_name = value.strip().lower()
    for train in load_timetable().get("trains", []):
        if _normalise_train_no(str(train.get("trainNo", ""))) == wanted:
            return train
    for train in load_timetable().get("trains", []):
        if str(train.get("name", "")).strip().lower() == wanted_name:
            return train
    return None


def _parse_date(value: Any) -> tuple[int, int, int] | None:
    if not isinstance(value, str):
        return None
    match = DATE_RE.match(value.strip())
    if not match:
        return None
    year, month, day = (int(part) for part in match.groups())
    try:
        date_cls(year, month, day)
    except ValueError:
        return None
    return year, month, day


def _parse_time(value: Any) -> tuple[int, int] | None:
    if not isinstance(value, str):
        return None
    match = TIME_RE.match(value.strip())
    if not match:
        return None
    hour, minute = (int(part) for part in match.groups())
    if hour > 23 or minute > 59:
        return None
    return hour, minute


def _epoch(date_parts: tuple[int, int, int], time_parts: tuple[int, int]) -> float:
    return ist_to_epoch(date_parts[0], date_parts[1], date_parts[2], time_parts[0], time_parts[1])


def _date_str(epoch: float) -> str:
    parts = ist_parts(epoch)
    return f"{parts.year:04d}-{parts.month:02d}-{parts.day:02d}"


def _time_str(epoch: float) -> str:
    parts = ist_parts(epoch)
    return f"{parts.hour:02d}:{parts.minute:02d}"


def _arr_offset(stop: Mapping[str, Any]) -> float:
    value = stop.get("arrOffsetMin")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    value = stop.get("depOffsetMin")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    return 0.0


def _dep_offset(stop: Mapping[str, Any]) -> float:
    value = stop.get("depOffsetMin")
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    return _arr_offset(stop)


def _route_duration_min(train: Mapping[str, Any], from_code: str, to_code: str, field: str) -> float:
    stops = list(train.get("stops", []))
    codes = [str(stop.get("code", "")).upper() for stop in stops]
    if from_code not in codes or to_code not in codes:
        raise UnknownTripInput(
            field,
            "STATION_NOT_ON_ROUTE",
            f"Train {train.get('trainNo')} does not run from {from_code} to {to_code}.",
        )
    start = codes.index(from_code)
    end = codes.index(to_code)
    if start >= end:
        raise UnknownTripInput(
            field,
            "STATION_NOT_ON_ROUTE",
            f"Train {train.get('trainNo')} reaches {to_code} before {from_code}.",
        )
    duration = _arr_offset(stops[end]) - _dep_offset(stops[start])
    if duration <= 0:
        raise UnknownTripInput(
            field,
            "STATION_NOT_ON_ROUTE",
            f"Train {train.get('trainNo')} has no usable running time from {from_code} to {to_code}.",
        )
    return duration


def _clean(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def _short(value: Any, limit: int = 40) -> str:
    text = str(value).strip()
    return text if len(text) <= limit else text[:limit] + "…"


def _same(a: str, b: str) -> bool:
    return a.strip().upper() == b.strip().upper()


def resolve_trip(payload: Any, now: float) -> dict[str, Any]:
    """Validate and resolve a ``POST /api/trips`` payload against the timetable."""
    if not isinstance(payload, Mapping):
        raise UnknownTripInput(
            "body", "INVALID_BODY", "Send a JSON object with legs and changeStation."
        )
    legs_raw = payload.get("legs")
    if not isinstance(legs_raw, list) or len(legs_raw) != 2:
        raise UnknownTripInput(
            "legs", "TWO_LEGS_REQUIRED", "A Fog Mode trip needs exactly two legs."
        )
    leg_in = [leg if isinstance(leg, Mapping) else {} for leg in legs_raw]

    train1 = _clean(leg_in[0].get("trainNo"))
    train2 = _clean(leg_in[1].get("trainNo"))
    from1 = _clean(leg_in[0].get("from"))
    change = _clean(payload.get("changeStation"))
    to2 = _clean(leg_in[1].get("to"))

    if not train1:
        raise UnknownTripInput(
            "legs[0].trainNo", "MISSING_TRAIN", "Enter the first train number or name, e.g. 12952."
        )
    if not train2:
        raise UnknownTripInput(
            "legs[1].trainNo", "MISSING_TRAIN", "Enter the second train number or name, e.g. 12002."
        )
    if _normalise_train_no(train1) == _normalise_train_no(train2):
        raise UnknownTripInput(
            "legs[1].trainNo",
            "SAME_TRAIN",
            "Both legs are the same train. Enter the connecting train.",
        )
    if not from1:
        raise UnknownTripInput(
            "legs[0].from",
            "MISSING_STATION",
            "Enter the station where you board the first train, e.g. GZB.",
        )
    if not change:
        raise UnknownTripInput(
            "changeStation",
            "MISSING_STATION",
            "Enter the station where you change trains, e.g. NDLS.",
        )
    if not to2:
        raise UnknownTripInput(
            "legs[1].to", "MISSING_STATION", "Enter your destination station, e.g. BPL."
        )
    if _same(from1, change):
        raise UnknownTripInput(
            "changeStation",
            "SAME_STATION",
            "Origin and change station can't be the same station.",
        )
    if _same(change, to2):
        raise UnknownTripInput(
            "legs[1].to", "SAME_STATION", "Change and destination can't be the same station."
        )

    date1_raw = _clean(leg_in[0].get("departureDate"))
    time1_raw = _clean(leg_in[0].get("departureTime"))
    date2_raw = _clean(leg_in[1].get("departureDate"))
    time2_raw = _clean(leg_in[1].get("departureTime"))

    date1 = _parse_date(date1_raw)
    if date1 is None:
        raise UnknownTripInput(
            "legs[0].departureDate",
            "INVALID_DATE",
            "Enter the first train's date as YYYY-MM-DD.",
        )
    time1 = _parse_time(time1_raw)
    if time1 is None:
        raise UnknownTripInput(
            "legs[0].departureTime",
            "INVALID_TIME",
            "Enter the first train's departure time as HH:MM (24-hour).",
        )
    date2 = _parse_date(date2_raw)
    if date2 is None:
        raise UnknownTripInput(
            "legs[1].departureDate",
            "INVALID_DATE",
            "Enter the second train's date as YYYY-MM-DD.",
        )
    time2 = _parse_time(time2_raw)
    if time2 is None:
        raise UnknownTripInput(
            "legs[1].departureTime",
            "INVALID_TIME",
            "Enter the second train's departure time as HH:MM (24-hour).",
        )

    now_ist = ist_parts(now)
    today = (now_ist.year, now_ist.month, now_ist.day)
    if date1 < today:
        raise UnknownTripInput(
            "legs[0].departureDate",
            "PAST_DATE",
            "That date is in the past. Check the date on your ticket.",
        )
    if date2 < today:
        raise UnknownTripInput(
            "legs[1].departureDate",
            "PAST_DATE",
            "That date is in the past. Check the date on your ticket.",
        )

    timetable = load_timetable()
    stations = timetable.get("stations", {})

    train1_rec = find_train(train1)
    if train1_rec is None:
        raise UnknownTripInput(
            "legs[0].trainNo",
            "UNKNOWN_TRAIN",
            f"Train {_short(train1)} is not in the timetable. Try a seeded demo train, e.g. 12952.",
        )
    train2_rec = find_train(train2)
    if train2_rec is None:
        raise UnknownTripInput(
            "legs[1].trainNo",
            "UNKNOWN_TRAIN",
            f"Train {_short(train2)} is not in the timetable. Try a seeded demo train, e.g. 12002.",
        )

    from1_up = from1.upper()
    change_up = change.upper()
    to2_up = to2.upper()
    if from1_up not in stations:
        raise UnknownTripInput(
            "legs[0].from", "UNKNOWN_STATION", "That station isn't in our list. Try the code, e.g. NDLS."
        )
    if change_up not in stations:
        raise UnknownTripInput(
            "changeStation",
            "UNKNOWN_STATION",
            "That station isn't in our list. Try the code, e.g. NDLS.",
        )
    if to2_up not in stations:
        raise UnknownTripInput(
            "legs[1].to", "UNKNOWN_STATION", "That station isn't in our list. Try the code, e.g. BPL."
        )

    to1 = _clean(leg_in[0].get("to"))
    from2 = _clean(leg_in[1].get("from"))
    if not _same(to1, change_up):
        raise UnknownTripInput(
            "legs[0].to",
            "CHANGE_MISMATCH",
            f"Leg 1 must arrive at the change station {change_up}.",
        )
    if not _same(from2, change_up):
        raise UnknownTripInput(
            "legs[1].from",
            "CHANGE_MISMATCH",
            f"Leg 2 must depart from the change station {change_up}.",
        )

    duration1 = _route_duration_min(train1_rec, from1_up, change_up, "legs[0].trainNo")
    duration2 = _route_duration_min(train2_rec, change_up, to2_up, "legs[1].trainNo")

    sched_dep1 = _epoch(date1, time1)
    sched_arr1 = sched_dep1 + duration1 * 60
    sched_dep2 = _epoch(date2, time2)
    sched_arr2 = sched_dep2 + duration2 * 60
    if sched_dep2 <= sched_arr1:
        raise UnknownTripInput(
            "legs[1].departureTime",
            "LEG2_BEFORE_LEG1",
            "Leg 2 departs before leg 1 arrives. Swap the legs or check the dates and times.",
        )

    train1_no = str(train1_rec.get("trainNo", _normalise_train_no(train1)))
    train2_no = str(train2_rec.get("trainNo", _normalise_train_no(train2)))
    candidates = next_services_after(change_up, to2_up, sched_dep2, exclude_train_no=train2_no)

    leg1 = {
        "trainNo": train1_no,
        "name": train1_rec.get("name"),
        "category": train1_rec.get("category"),
        "from": from1_up,
        "to": change_up,
        "departureDate": date1_raw,
        "departureTime": time1_raw,
        "arrivalDate": _date_str(sched_arr1),
        "arrivalTime": _time_str(sched_arr1),
        "schedDep": sched_dep1,
        "schedArr": sched_arr1,
        "platform": None,
        "platformTentative": False,
    }
    leg2 = {
        "trainNo": train2_no,
        "name": train2_rec.get("name"),
        "category": train2_rec.get("category"),
        "from": change_up,
        "to": to2_up,
        "departureDate": date2_raw,
        "departureTime": time2_raw,
        "arrivalDate": _date_str(sched_arr2),
        "arrivalTime": _time_str(sched_arr2),
        "schedDep": sched_dep2,
        "schedArr": sched_arr2,
        "platform": None,
        "platformTentative": False,
    }
    return {
        "legs": [leg1, leg2],
        "changeStation": change_up,
        "changeStationName": str(stations[change_up].get("name") or change_up),
        "candidates": candidates,
        "lastService": len(candidates) == 0,
    }


def next_services_after(
    change_station: str,
    to_station: str,
    after_epoch: float,
    exclude_train_no: str | None = None,
    limit: int = 6,
) -> list[dict[str, Any]]:
    """Later trains on ``change_station -> to_station`` departing after ``after_epoch``.

    Clock times come from the fixture's ``nextServices`` map, anchored to the
    IST calendar date of ``after_epoch`` and rolled to the next day when the
    clock time has already passed.
    """
    timetable = load_timetable()
    key = f"{change_station.strip().upper()}>{to_station.strip().upper()}"
    entries = (timetable.get("nextServices") or {}).get(key) or []
    anchor = ist_parts(after_epoch)
    excluded = _normalise_train_no(exclude_train_no) if exclude_train_no else None
    out: list[dict[str, Any]] = []
    for entry in entries:
        if not isinstance(entry, Mapping):
            continue
        clock = _parse_time(entry.get("dep"))
        if clock is None:
            continue
        train_no = _normalise_train_no(str(entry.get("trainNo", "")))
        if not train_no or (excluded is not None and train_no == excluded):
            continue
        dep = ist_to_epoch(anchor.year, anchor.month, anchor.day, clock[0], clock[1])
        if dep <= after_epoch + 120:
            dep += 86400  # IST has no DST; a fixed day is exact.
        out.append({"trainNo": train_no, "schedDep": dep})
    out.sort(key=lambda item: (item["schedDep"], item["trainNo"]))
    return out[: max(0, int(limit))]


__all__ = [
    "find_train",
    "load_timetable",
    "next_services_after",
    "resolve_trip",
    "station_record",
]
