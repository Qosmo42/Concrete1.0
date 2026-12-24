from dtest import case, close, eq, run, sol

@case
def revenue_weighted_not_simple():
    lines = [{"cost": 1.0, "retail": 10.0, "qty": 1}, {"cost": 900.0, "retail": 1000.0, "qty": 1}]
    close(sol().writer_gp_pct(lines), 109 / 1010 * 100, 0.006)

@case
def qty_weighting():
    lines = [{"cost": 5.0, "retail": 10.0, "qty": 3}, {"cost": 80.0, "retail": 100.0, "qty": 1}]
    close(sol().writer_gp_pct(lines), 35 / 130 * 100, 0.006)

@case
def excludes_zero_retail_and_zero_qty():
    lines = [{"cost": 5.0, "retail": 0.0, "qty": 1}, {"cost": 5.0, "retail": 10.0, "qty": 0}, {"cost": 6.0, "retail": 10.0, "qty": 2}]
    close(sol().writer_gp_pct(lines), 40.0, 0.006)

@case
def empty_returns_none():
    eq(sol().writer_gp_pct([]), None)

@case
def all_excluded_returns_none():
    eq(sol().writer_gp_pct([{"cost": 1.0, "retail": -2.0, "qty": 1}]), None)

@case
def rounded_two_decimals():
    v = sol().writer_gp_pct([{"cost": 2.0, "retail": 3.0, "qty": 1}])
    eq(v, 33.33)

@case
def negative_gp_allowed():
    close(sol().writer_gp_pct([{"cost": 12.0, "retail": 10.0, "qty": 1}]), -20.0, 0.006)

run()
