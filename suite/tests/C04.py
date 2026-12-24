from decimal import Decimal as D
from dtest import case, eq, raises, run, sol

@case
def band_boundaries():
    s = sol()
    for c, b in [("0", "0-10"), ("$10.00", "0-10"), ("10.01", "10.01-50"), ("$50.00", "10.01-50"), ("50.01", "50.01-100"),
                 ("100.00", "50.01-100"), ("100.01", "100.01-500"), ("$1,000.00", "500.01+"), ("500.01", "500.01+")]:
        eq(s.band_for(c), b, c)

@case
def band_rounds_to_cents_half_up():
    s = sol(); eq(s.band_for("10.004"), "0-10"); eq(s.band_for("10.005"), "10.01-50"); eq(s.band_for("50.005"), "50.01-100")

@case
def band_accepts_decimal_and_int():
    s = sol(); eq(s.band_for(D("75.5")), "50.01-100"); eq(s.band_for(7), "0-10")

@case
def band_negative_none():
    eq(sol().band_for("-0.01"), None)

@case
def band_invalid_raises():
    s = sol(); raises(ValueError, s.band_for, "abc"); raises(ValueError, s.band_for, "")

ROWS = [
    {"cost": "$4.00", "retail": "$10.00", "qty": "2"},
    {"cost": "6.50", "retail": "9.99", "qty": "1"},
    {"cost": "$40.00", "retail": "$70.00", "qty": "3"},
    {"cost": "45.00", "retail": "0", "qty": "1"},
    {"cost": "$1,250.00", "retail": "$1,500.00", "qty": "1"},
]

@case
def summary_totals():
    r = sol().summarize(ROWS)
    b = r["bands"]
    eq(sorted(b), ["0-10", "10.01-50", "500.01+"])
    eq(b["0-10"]["lines"], 2); eq(b["0-10"]["retail"], D("29.99")); eq(b["0-10"]["gp"], D("15.49"))
    eq(b["10.01-50"]["retail"], D("210.00")); eq(b["10.01-50"]["gp"], D("90.00"))

@case
def summary_weighted_pct():
    b = sol().summarize(ROWS)["bands"]
    eq(b["0-10"]["gp_pct"], D("51.65")); eq(b["10.01-50"]["gp_pct"], D("42.86")); eq(b["500.01+"]["gp_pct"], D("16.67"))

@case
def summary_skipped():
    r = sol().summarize(ROWS); eq(r["skipped"], 1); eq(r["bands"]["10.01-50"]["lines"], 1)

@case
def summary_decimal_types():
    b = sol().summarize(ROWS)["bands"]["0-10"]
    for k in ("retail", "gp", "gp_pct"):
        if not isinstance(b[k], D): raise AssertionError(f"{k} is {type(b[k]).__name__}")

@case
def summary_empty():
    eq(sol().summarize([]), {"bands": {}, "skipped": 0})

run()
