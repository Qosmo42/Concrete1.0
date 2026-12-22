import math
from datetime import UTC, datetime

import pytest

from app.engine import (
    IST_OFFSET_SEC,
    IstParts,
    ceil_to,
    clamp,
    clamp01,
    format_ist_clock,
    format_utc_iso,
    ist_month_key,
    ist_parts,
    ist_to_epoch,
    normal_cdf,
    parse_ist_iso,
    phi,
    round1,
    round_to,
)


def test_clamps_values():
    assert clamp(5, 0, 10) == 5
    assert clamp(-1, 0, 10) == 0
    assert clamp(11, 0, 10) == 10
    assert clamp01(-0.2) == 0
    assert clamp01(0.4) == 0.4
    assert clamp01(2) == 1


def test_ceil_and_round_helpers_use_js_half_up_rounding():
    assert ceil_to(8.1) == 9
    assert ceil_to(8.0) == 8
    assert ceil_to(11.5, 0.5) == 11.5
    assert round_to(3.6) == 4
    assert round1(10.444) == 10.4
    assert round1(10.45) == 10.5  # JS Math.round(104.5) = 105, not banker's rounding


def test_phi_0_is_half():
    assert normal_cdf(0) == 0.5
    assert phi(0) == normal_cdf(0)


def test_phi_of_plus_minus_one_sigma():
    assert normal_cdf(1) == pytest.approx(0.8413, abs=5e-5)
    assert normal_cdf(-1) == pytest.approx(0.1587, abs=5e-5)


def test_phi_matches_standard_table_values():
    assert normal_cdf(1.28) == pytest.approx(0.8997, abs=5e-5)
    assert normal_cdf(-1.28) == pytest.approx(0.1003, abs=5e-5)
    assert normal_cdf(2) == pytest.approx(0.9772, abs=5e-5)
    assert normal_cdf(-2) == pytest.approx(0.0228, abs=5e-5)
    assert normal_cdf(1.96) == pytest.approx(0.975, abs=5e-4)
    assert normal_cdf(-3) == pytest.approx(0.00135, abs=5e-6)


def test_phi_is_bounded_monotone_and_never_nan():
    assert normal_cdf(math.inf) == 1
    assert normal_cdf(-math.inf) == 0
    assert normal_cdf(math.nan) == 0
    assert normal_cdf(40) == 1
    assert normal_cdf(-40) == 0
    prev = -1.0
    z = -6.0
    while z <= 6.0:
        p = normal_cdf(z)
        assert 0 <= p <= 1
        assert p >= prev
        prev = p
        z += 0.25


def test_ist_uses_fixed_offset_with_no_dst():
    assert IST_OFFSET_SEC == 19800
    epoch = parse_ist_iso("2026-12-20T21:50:00+05:30")
    expected = datetime(2026, 12, 20, 16, 20, 0, tzinfo=UTC).timestamp()
    assert epoch == expected
    assert ist_to_epoch(2026, 12, 20, 21, 50, 0) == epoch
    assert ist_parts(epoch) == IstParts(2026, 12, 20, 21, 50, 0)
    assert format_ist_clock(epoch) == "21:50"
    assert format_utc_iso(epoch) == "2026-12-20T16:20:00Z"


def test_ist_handles_midnight_rollover_and_minute_less_input():
    late = parse_ist_iso("2026-12-20T23:54:00+05:30")
    after_midnight = parse_ist_iso("2026-12-21T00:05:00+05:30")
    assert after_midnight - late == 11 * 60
    assert format_ist_clock(after_midnight) == "00:05"
    parts = ist_parts(after_midnight)
    assert parts.day == 21
    assert parts.hour == 0
    assert ist_month_key(late) == "Dec"
    assert ist_month_key(after_midnight) == "Dec"
    assert format_ist_clock(parse_ist_iso("2026-12-20T21:50+05:30")) == "21:50"


def test_parse_ist_iso_rejects_non_ist_timestamps():
    with pytest.raises(ValueError):
        parse_ist_iso("2026-12-20T21:50:00Z")
    with pytest.raises(ValueError):
        parse_ist_iso("2026-12-20 21:50")
