"""DQ07, implausible spikes. Called by build_warehouse.py after sql/050.

For every lease-county-product series, take the filed reports with volume
above zero, in month order. Each report is compared with the median of the
series' previous 12 such reports (a count of reports, so the window can span
more than 12 calendar months when a lease skips months). It is flagged when its
volume is more than 10 times that median. At least 6 previous reports are
required, so a lease's first reports are never judged against a baseline that
does not exist yet.

Flag only: nothing is removed. Flags go to stg.spike_flag (joined into the fact
as spike_flag) and dq.flag, with one summary row in dq.rule_result.

This rule is in pandas rather than T-SQL because T-SQL has no windowed median
(PERCENTILE_CONT cannot take a ROWS frame); a set-based T-SQL version would
need a self-join of each report to its previous 12, which was not attempted.
"""
import warnings

import pandas as pd

THRESHOLD = 10.0
WINDOW = 12
MIN_PRIOR = 6

warnings.filterwarnings("ignore", message="pandas only supports SQLAlchemy")


def run(conn, run_id, log=print):
    cur = conn.cursor()
    counties = [r[0] for r in cur.execute("SELECT DISTINCT county_no FROM stg.series_span ORDER BY county_no").fetchall()]
    evaluated = with_baseline = 0
    flags = []
    for county_no in counties:
        df = pd.read_sql(
            "SELECT lease_id, product_code, cycle_month, volume "
            "FROM stg.county_lease_product_month "
            "WHERE reject_rule IS NULL AND county_no = ? AND report_filed = 'Y' AND volume > 0 "
            "ORDER BY lease_id, product_code, cycle_month",
            conn, params=[county_no])
        if df.empty:
            continue
        evaluated += len(df)
        vol = df["volume"].astype("float64")
        rolling = (vol.groupby([df["lease_id"], df["product_code"]], sort=False)
                      .rolling(WINDOW, min_periods=MIN_PRIOR).median()
                      .reset_index(level=[0, 1], drop=True))
        # shift(1): the baseline for a month is the window that ends the month before.
        df["prior_median"] = rolling.groupby([df["lease_id"], df["product_code"]], sort=False).shift(1)
        has_base = df["prior_median"].notna()
        with_baseline += int(has_base.sum())
        hit = df[has_base & (df["volume"] > THRESHOLD * df["prior_median"])]
        for r in hit.itertuples(index=False):
            flags.append((int(r.lease_id), county_no, r.product_code, r.cycle_month, int(r.volume), float(r.prior_median)))
    log(f"  DQ07: {evaluated:,} rows with volume > 0, {with_baseline:,} with a 12-month baseline, {len(flags):,} flagged")

    cur.fast_executemany = True
    if flags:
        cur.executemany(
            "INSERT stg.spike_flag (lease_id, county_no, product_code, cycle_month, volume, trailing_median) "
            "VALUES (?, ?, ?, ?, ?, ?)", flags)
    cur.execute(
        "INSERT dq.flag (run_id, rule_id, natural_key, cycle_month, product_code, detail) "
        "SELECT ?, 'DQ07', CONCAT(l.lease_code, '|', s.county_no), s.cycle_month, s.product_code, "
        "       CONCAT(N'volume ', s.volume, N' vs trailing median ', FORMAT(s.trailing_median, 'N0')) "
        "FROM stg.spike_flag AS s JOIN stg.v_lease_code AS l ON l.lease_id = s.lease_id", run_id)
    cur.execute(
        "INSERT dq.rule_result (run_id, rule_id, rows_checked, rows_failed, detail) VALUES (?, 'DQ07', ?, ?, ?)",
        run_id, with_baseline, len(flags),
        f"filed rows with volume above zero: {evaluated}; rows with at least {MIN_PRIOR} previous such reports "
        f"(the rows checked): {with_baseline}; threshold {THRESHOLD:g} x median of the previous {WINDOW} such reports; "
        f"computed in pandas")
    conn.commit()
    return len(flags)
