from datetime import datetime, timezone

import pytest

from mini_spinnaker.cron import CronError, CronSchedule, parse_cron


def dt(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


def test_basic_wildcards_and_exact_match():
    every = parse_cron("* * * * *")
    assert every.matches(dt("2026-12-20T14:03:00"))
    assert every.matches(dt("2030-01-01T00:00:00"))

    exact = parse_cron("5 14 * * *")
    assert exact.matches(dt("2026-12-20T14:05:59"))
    assert not exact.matches(dt("2026-12-20T14:04:00"))
    assert not exact.matches(dt("2026-12-20T15:05:00"))


def test_lists_ranges_and_steps():
    schedule = parse_cron("0,15,30-40/5 9-17/2 * * *")
    assert schedule.minutes == frozenset({0, 15, 30, 35, 40})
    assert schedule.hours == frozenset({9, 11, 13, 15, 17})
    assert schedule.matches(dt("2026-12-20T11:35:00"))
    assert not schedule.matches(dt("2026-12-20T10:15:00"))

    stepped_every_minute = parse_cron("*/15 * * * *")
    assert stepped_every_minute.minutes == frozenset({0, 15, 30, 45})


def test_numeric_range_with_step_starts_at_value():
    schedule = parse_cron("5/20 * * * *")
    assert schedule.minutes == frozenset({5, 25, 45})


def test_day_of_month_and_day_of_week_semantics():
    dom_only = parse_cron("0 0 15 * *")
    assert dom_only.matches(dt("2026-12-15T00:00:00"))
    assert not dom_only.matches(dt("2026-12-16T00:00:00"))

    dow_only = parse_cron("0 0 * * 1")  # Monday
    assert dow_only.matches(dt("2026-12-21T00:00:00"))  # Monday
    assert not dow_only.matches(dt("2026-12-22T00:00:00"))

    both = parse_cron("0 0 15 * 1")  # 15th OR Monday
    assert both.matches(dt("2026-12-15T00:00:00"))  # Tuesday the 15th
    assert both.matches(dt("2026-12-21T00:00:00"))  # Monday the 21st
    assert not both.matches(dt("2026-12-22T00:00:00"))

    sunday_zero = parse_cron("0 0 * * 0")
    sunday_seven = parse_cron("0 0 * * 7")
    assert sunday_zero.matches(dt("2026-12-20T00:00:00"))
    assert sunday_seven.matches(dt("2026-12-20T00:00:00"))


def test_timezone_conversion_and_minute_key():
    schedule = parse_cron("30 9 * * *")
    # 14:30 in UTC+5 is 09:30 UTC
    plus5 = datetime.fromisoformat("2026-12-20T14:30:00").replace(
        tzinfo=timezone(__import__("datetime").timedelta(hours=5))
    )
    assert schedule.matches(plus5)
    assert CronSchedule.minute_key(plus5) == "2026-12-20T09:30"


@pytest.mark.parametrize(
    "bad",
    [
        "* * * *",
        "* * * * * *",
        "60 * * * *",
        "* 24 * * *",
        "* * 0 * *",
        "* * 32 * *",
        "* * * 13 *",
        "* * * * 8",
        "5-2 * * * *",
        "*/0 * * * *",
        "1,,2 * * * *",
        "abc * * * *",
        "* * ? * *",
    ],
)
def test_invalid_cron_expressions(bad):
    with pytest.raises(CronError):
        parse_cron(bad)
