from datetime import datetime, timezone
from zoneinfo import ZoneInfo

FMT = "%Y-%m-%d %H:%M"
TZ = ZoneInfo("America/Chicago")


def _local(s):
    dt = datetime.strptime(s, FMT).replace(tzinfo=TZ, fold=0)
    back = dt.astimezone(timezone.utc).astimezone(TZ)
    if back.replace(tzinfo=None) != dt.replace(tzinfo=None):
        raise ValueError(f"nonexistent local time: {s}")
    return dt.astimezone(timezone.utc)


def shift_hours(clock_in, clock_out):
    a, b = _local(clock_in), _local(clock_out)
    if b <= a:
        raise ValueError("clock_out must be after clock_in")
    return round((b - a).total_seconds() / 3600, 2)
