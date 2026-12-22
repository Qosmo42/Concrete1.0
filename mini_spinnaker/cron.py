"""Five-field UTC cron parser and matcher (minutes, hours, day-of-month, month, day-of-week)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from .errors import ValidationError


class CronError(ValidationError):
    code = "CRON_ERROR"


def _parse_field(text: str, lo: int, hi: int, name: str, *, day_of_week: bool = False) -> frozenset[int]:
    if not text:
        raise CronError(f"cron {name} field must not be empty")
    result: set[int] = set()
    for item in text.split(","):
        if not item:
            raise CronError(f"cron {name} field has an empty list item")
        step = 1
        base = item
        if "/" in item:
            base, step_raw = item.split("/", 1)
            if not step_raw.isdigit() or int(step_raw) <= 0:
                raise CronError(f"cron {name} step must be a positive integer")
            step = int(step_raw)
        if base == "*":
            low, high = lo, hi
        elif "-" in base:
            parts = base.split("-", 1)
            if not parts[0].isdigit() or not parts[1].isdigit():
                raise CronError(f"cron {name} range must be numeric")
            low, high = int(parts[0]), int(parts[1])
            if low > high:
                raise CronError(f"cron {name} range start must be <= end")
            if low < lo or high > hi:
                raise CronError(f"cron {name} value out of range {lo}-{hi}")
        else:
            if not base.isdigit():
                raise CronError(f"cron {name} value must be numeric or '*'")
            low = high = int(base)
            if low < lo or low > hi:
                raise CronError(f"cron {name} value out of range {lo}-{hi}")
            if "/" in item:
                high = hi
        for value in range(low, high + 1, step):
            result.add(value)
    if not result:
        raise CronError(f"cron {name} field matched no values")
    if day_of_week and 7 in result:
        result.discard(7)
        result.add(0)
    return frozenset(result)


@dataclass(frozen=True)
class CronSchedule:
    expression: str
    minutes: frozenset[int]
    hours: frozenset[int]
    days_of_month: frozenset[int]
    months: frozenset[int]
    days_of_week: frozenset[int]
    dom_is_star: bool
    dow_is_star: bool

    @classmethod
    def parse(cls, expression: str) -> "CronSchedule":
        if not isinstance(expression, str):
            raise CronError("cron expression must be a string")
        fields = expression.split()
        if len(fields) != 5:
            raise CronError(
                "cron expression must have 5 fields: minute hour day-of-month month day-of-week"
            )
        minute, hour, dom, month, dow = fields
        return cls(
            expression=" ".join(fields),
            minutes=_parse_field(minute, 0, 59, "minute"),
            hours=_parse_field(hour, 0, 23, "hour"),
            days_of_month=_parse_field(dom, 1, 31, "day-of-month"),
            months=_parse_field(month, 1, 12, "month"),
            days_of_week=_parse_field(dow, 0, 7, "day-of-week", day_of_week=True),
            dom_is_star=dom == "*",
            dow_is_star=dow == "*",
        )

    def matches(self, dt: datetime) -> bool:
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        else:
            dt = dt.astimezone(timezone.utc)
        if dt.minute not in self.minutes or dt.hour not in self.hours:
            return False
        if dt.month not in self.months:
            return False
        dom_match = dt.day in self.days_of_month
        # Python weekday(): Monday=0..Sunday=6; cron uses Sunday=0..Saturday=6.
        cron_dow = (dt.weekday() + 1) % 7
        dow_match = cron_dow in self.days_of_week
        if self.dom_is_star and self.dow_is_star:
            return True
        if self.dom_is_star:
            return dow_match
        if self.dow_is_star:
            return dom_match
        return dom_match or dow_match

    @staticmethod
    def minute_key(dt: datetime) -> str:
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        else:
            dt = dt.astimezone(timezone.utc)
        return dt.strftime("%Y-%m-%dT%H:%M")


def parse_cron(expression: str) -> CronSchedule:
    return CronSchedule.parse(expression)
