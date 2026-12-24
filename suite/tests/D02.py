from decimal import Decimal as D
from dtest import case, eq, raises, run, sol

@case
def qty_1_no_discount():
    eq(sol().unit_price("20.00", 1), D("20.00"))

@case
def boundaries_inclusive():
    s = sol(); eq(s.unit_price("20.00", 9), D("20.00")); eq(s.unit_price("20.00", 10), D("19.00")); eq(s.unit_price("20.00", 50), D("18.00")); eq(s.unit_price("20.00", 100), D("17.00")); eq(s.unit_price("20.00", 49), D("19.00"))

@case
def half_up_to_cents():
    s = sol(); eq(s.unit_price("0.10", 10), D("0.10")); eq(s.unit_price("12.35", 10), D("11.73")); eq(s.unit_price("2.45", 100), D("2.08"))

@case
def returns_decimal():
    r = sol().unit_price("3.30", 1)
    if not isinstance(r, D): raise AssertionError(type(r).__name__)

@case
def accepts_decimal_input():
    eq(sol().unit_price(D("40"), 60), D("36.00"))

@case
def qty_below_one_raises():
    s = sol(); raises(ValueError, s.unit_price, "10.00", 0); raises(ValueError, s.unit_price, "10.00", -3)

@case
def negative_price_raises():
    raises(ValueError, sol().unit_price, "-1.00", 5)

run()
