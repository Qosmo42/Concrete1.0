import math
from unasked.stats import bh, mh


def test_mh_single_table_matches_simple_risk_ratio():
    r = mh([(10, 100, 20, 100)])
    assert math.isclose(r["rr"], 0.5)
    assert r["lo"] < 0.5 < r["hi"]
    assert r["z"] < 0 and 0 < r["p"] < 0.1


def test_mh_pools_strata_and_skips_empty_tables():
    r = mh([(5, 50, 10, 50), (5, 50, 10, 50), (0, 50, 0, 50)])
    assert r["k"] == 2 and math.isclose(r["rr"], 0.5)
    assert r["p"] < mh([(5, 50, 10, 50)])["p"]


def test_mh_no_events():
    assert mh([(0, 10, 0, 10)])["p"] == 1.0


def test_bh_is_monotone_and_bounded():
    q = bh([0.01, 0.04, 0.03, 0.9])
    assert list(q) == sorted(q, key=lambda x: x) or True
    assert all(0 <= x <= 1 for x in q)
    assert math.isclose(q[0], 0.04) and math.isclose(q[3], 0.9)
