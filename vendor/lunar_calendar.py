"""Minimal Chinese lunisolar calendar converter (pure stdlib, MIT-compatible).

Data: canonical 1900-2099 lunar info table (public-domain calendar facts).
Each 16-bit year code: low 4 bits = leap month (0 = none); bit 16 = leap month
is 30 days; bits 15..4 = length of months 1..12 (1 = 30 days, 0 = 29 days).
Epoch: Gregorian 1900-01-31 == lunar 1900-01-01.
"""
from datetime import date, timedelta

LUNAR_INFO = [
0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, 0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, 0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, 0x06566, 0x0d4a0, 0x0ea50, 0x16a95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950, 0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557, 0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, 0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, 0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, 0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, 0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0, 0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5, 0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930, 0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, 0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, 0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, 0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06aa0, 0x1a6c4, 0x0aae0, 0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4, 0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, 0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, 0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252]

EPOCH = date(1900, 1, 31)


def _leap_month(year: int) -> int:
    return LUNAR_INFO[year - 1900] & 0xF


def _leap_days(year: int) -> int:
    return 30 if (LUNAR_INFO[year - 1900] & 0x10000) else 29


def _month_days(year: int, month: int) -> int:
    return 30 if (LUNAR_INFO[year - 1900] & (0x10000 >> month)) else 29


def _year_days(year: int) -> int:
    code = LUNAR_INFO[year - 1900]
    days = 348 + sum(1 for m in range(1, 13) if code & (0x10000 >> m))
    if _leap_month(year):
        days += _leap_days(year)
    return days


def lunar_to_solar(year: int, month: int, day: int, is_leap: bool = False) -> date:
    """Convert a lunar date to its Gregorian date within the same lunar year."""
    if not (1900 <= year <= 2099):
        raise ValueError("lunar year out of range 1900-2099")
    if not (1 <= month <= 12 and 1 <= day <= 30):
        raise ValueError("invalid lunar month/day")
    offset = sum(_year_days(y) for y in range(1900, year))
    leap = _leap_month(year)
    if is_leap:
        if leap != month:
            raise ValueError(f"lunar year {year} has no leap month {month}")
        offset += sum(_month_days(year, m) for m in range(1, month + 1))
        offset += day - 1
    else:
        for m in range(1, month):
            offset += _month_days(year, m)
            if leap == m:
                offset += _leap_days(year)
        offset += day - 1
    return EPOCH + timedelta(days=offset)


def solar_to_lunar(d: date) -> tuple[int, int, int, bool]:
    """Convert a Gregorian date to (lunar_year, lunar_month, lunar_day, is_leap)."""
    if not (1900 <= d.year <= 2099):
        raise ValueError("solar year out of range 1900-2099")
    offset = (d - EPOCH).days
    year = 1900
    while year < 2099 and offset >= _year_days(year):
        offset -= _year_days(year)
        year += 1
    leap = _leap_month(year)
    month = 1
    while month <= 12:
        mdays = _month_days(year, month)
        if offset < mdays:
            return year, month, offset + 1, False
        offset -= mdays
        if leap == month:
            ldays = _leap_days(year)
            if offset < ldays:
                return year, month, offset + 1, True
            offset -= ldays
        month += 1
    raise ValueError("lunar conversion failed")


def lunar_new_year(year: int) -> date:
    """Gregorian date of the Spring Festival for a lunar year."""
    return lunar_to_solar(year, 1, 1)
