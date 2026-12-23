"""Write docs/DATA-DICTIONARY.md from the live dw schema.

    .venv\\Scripts\\python.exe scripts\\make_data_dictionary.py

Column names, types, nullability and row counts come from SQL Server; the
descriptions come from DESCRIPTIONS below. The script fails if a dw column has
no description or a description names a column that does not exist, so the
document cannot drift from the warehouse.
"""
import os

import pyodbc

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

TABLES = {
    "dim_date": ("Calendar at day grain, 1993-01-01 through the end of the current Texas fiscal year. "
                 "Facts join on the first day of the production month.", {
        "date_key": "yyyymmdd as an integer. Primary key.",
        "date": "The calendar date.",
        "year": "Calendar year.",
        "month_no": "Calendar month, 1 to 12.",
        "month_name": "Month name (January ...).",
        "month_short": "Three-letter month name.",
        "year_month": "YYYY-MM.",
        "month_start": "First day of the month.",
        "quarter_no": "Calendar quarter, 1 to 4.",
        "fiscal_year": ("Texas state fiscal year: September 1 to August 31, named for the calendar year in which it "
                        "ends (Texas Comptroller, e.g. the 2013 Citizens' Report covers Fiscal 2013 as "
                        "Sept. 1, 2012 to Aug. 31, 2013: "
                        "https://comptroller.texas.gov/transparency/reports/citizens-report/2013.pdf)."),
        "fiscal_year_label": "FY plus fiscal_year, e.g. FY2027.",
        "fiscal_month_no": "Month of the fiscal year, September = 1.",
        "fiscal_quarter_no": "Quarter of the fiscal year, September to November = 1.",
        "month_index": "Months since January 1993, for month arithmetic.",
    }),
    "dim_county": ("Texas counties: every county with a lease-county series, plus the nineteen PUF counties.", {
        "county_key": "RRC county number as an integer. Primary key.",
        "county_no": "RRC county number, three characters.",
        "county_name": "County name in title case.",
        "county_fips": "Five-digit FIPS code (48 = Texas).",
        "district_code": "RRC oil and gas district label.",
        "is_puf_county": "1 for the nineteen counties University Lands lists as holding PUF lands.",
        "puf_acres": "PUF acreage in the county, from the University Lands county map. Null outside the nineteen.",
        "scope_label": "'PUF county' or 'Other county'.",
    }),
    "dim_operator": ("Operators that reported production on an in-scope lease. Names canonicalized by DQ04.", {
        "operator_key": "RRC operator (P-5) number as an integer; -1 is the unknown member. Primary key.",
        "operator_no": "Operator number, six characters, zero-padded.",
        "operator_name": "Canonical name: the P-5 register name when the operator is on it, else the name on its latest report.",
        "name_variants": "Distinct spellings of the name in the production reports.",
        "name_source": "p5_register, latest_report or unknown.",
        "p5_status_code": "Status on the RRC P-5 organization register.",
    }),
    "dim_lease": ("Leases (oil) and gas wells (gas) with production in the warehouse.", {
        "lease_key": "Surrogate key (stg.lease_key.lease_id). Primary key.",
        "oil_gas_code": "O (oil lease) or G (gas well).",
        "lease_type": "Oil lease or Gas well.",
        "district_no": "RRC district as stored, 01 to 14.",
        "district_code": "RRC district label (7C, 08, 8A ...).",
        "lease_no": "RRC lease or gas well number, unique within district and oil/gas code.",
        "lease_id": "O or G, district label and lease number, e.g. O-7C-12345. Unique.",
        "lease_name": "Most recent lease name reported.",
        "field_name": "Most recent field name reported.",
        "primary_county_key": "County holding the largest share of the lease's BOE.",
        "primary_county_name": "Name of that county.",
        "first_month": "First production month on record.",
        "last_month": "Last production month on record.",
        "on_lease_register": "1 if the lease is on the RRC regulatory lease table (DQ09).",
    }),
    "dim_product": ("The four products the RRC reports.", {
        "product_key": "Primary key.",
        "product_code": "OIL, COND, GAS (gas well gas) or CSGD (casinghead gas).",
        "product_name": "Display name.",
        "product_group": "Liquids or Gas.",
        "unit": "BBL or MCF.",
        "units_per_boe": "1 for BBL, 6 for MCF (6 MCF = 1 barrel of oil equivalent).",
        "sort_order": "Display order.",
    }),
    "fact_production_monthly": ("Grain: one row per lease per county per product per month. Rows rejected by a "
                                "data-quality rule and unfiled reports with zero volume are not here.", {
        "date_key": "First day of the production month (dim_date).",
        "lease_key": "dim_lease.",
        "county_key": "dim_county.",
        "product_key": "dim_product.",
        "operator_key": "dim_operator; the operator that reported that month.",
        "volume": "Produced volume in the product's unit, as reported to the RRC.",
        "report_filed": "0 on the few rows where RRC shows volume although the report is marked not filed.",
        "spike_flag": "1 when DQ07 flagged the volume as implausible. The volume is kept.",
        "_source_row": "Line number of the source row in OG_COUNTY_LEASE_CYCLE_DATA_TABLE.dsv.",
    }),
    "fact_completeness_monthly": ("Grain: one row per county per month. Lease-county series expected to report "
                                  "and what happened (DQ06).", {
        "date_key": "First day of the month (dim_date).",
        "county_key": "dim_county.",
        "series_expected": "Lease-county series whose first and last report bracket the month.",
        "series_reported": "Of those, the ones with a filed report.",
        "series_unfiled": "Of those, the ones whose report is marked not filed.",
        "series_gap": "Of those, the ones with no source row at all.",
    }),
    "lease_decline": ("Lease decline as of the latest complete month, PUF-county production, leases averaging at "
                      "least 300 BOE a month a year earlier.", {
        "lease_key": "dim_lease. Primary key.",
        "as_of_month": "The latest complete month (dw.data_currency).",
        "lease_type": "Oil lease or Gas well (peer group, with the county).",
        "peer_county_key": "The lease's primary county (peer group, with the type).",
        "boe_avg_recent": "Average monthly BOE over the latest three complete months.",
        "boe_avg_year_ago": "Average monthly BOE over the same three months a year earlier.",
        "decline_pct": "boe_avg_recent / boe_avg_year_ago - 1. Negative = declining.",
        "peer_leases": "Scored leases in the peer group.",
        "peer_median_decline_pct": "Median decline_pct of the peer group (PERCENTILE_CONT).",
        "decline_vs_peer_pts": "decline_pct minus the peer median. Negative = declining faster than peers.",
    }),
    "filing_progress": ("Filed lease reports per month in PUF counties, against the median of the previous 12 "
                        "months. Defines the latest complete month.", {
        "month_start": "The month.",
        "reported": "Filed lease-county reports in PUF counties.",
        "median_prior_12": "Median of reported over the previous 12 months.",
        "filing_ratio": "reported / median_prior_12.",
    }),
    "data_currency": ("One row: how current the data is.", {
        "build_run_id": "dq.run_log run that built the warehouse.",
        "built_at_utc": "When this table was written.",
        "newest_production_month": "RRC's newest production month in the dump.",
        "rrc_extract_date": "RRC's extract date for the dump.",
        "latest_complete_month": "Newest month whose filing_ratio is at least 0.99.",
        "newest_month_filing_ratio": "filing_ratio of the newest production month.",
        "complete_month_rule": "The rule above, in words.",
    }),
}


def main():
    conn = pyodbc.connect("DRIVER={ODBC Driver 18 for SQL Server};SERVER=localhost;DATABASE=MineralAnalytics;"
                          "Trusted_Connection=yes;Encrypt=no", autocommit=True)
    cur = conn.cursor()
    lines = ["# Data dictionary", "",
             "Every table in the `dw` schema of the MineralAnalytics warehouse. Generated by",
             "`scripts/make_data_dictionary.py` from the live schema, so names and types are exact.", ""]
    problems = []
    live = {r[0] for r in cur.execute("SELECT name FROM sys.tables WHERE schema_id = SCHEMA_ID('dw')").fetchall()}
    for missing in sorted(live - set(TABLES)):
        problems.append(f"dw.{missing} has no entry")
    for table, (summary, cols) in TABLES.items():
        rows = cur.execute(
            "SELECT c.name, TYPE_NAME(c.user_type_id), c.max_length, c.precision, c.scale, c.is_nullable "
            "FROM sys.columns AS c WHERE c.object_id = OBJECT_ID(?) ORDER BY c.column_id", f"dw.{table}").fetchall()
        if not rows:
            problems.append(f"dw.{table} does not exist")
            continue
        n = cur.execute(f"SELECT COUNT_BIG(*) FROM dw.[{table}]").fetchone()[0]
        lines += [f"## dw.{table}", "", summary, "", f"Rows in the current build: {n:,}", "",
                  "| Column | Type | Null | Description |", "|---|---|---|---|"]
        for name, typ, length, prec, scale, nullable in rows:
            if typ in ("nvarchar", "nchar"):
                typ += f"({'max' if length == -1 else length // 2})"
            elif typ in ("varchar", "char"):
                typ += f"({'max' if length == -1 else length})"
            elif typ == "decimal":
                typ += f"({prec}, {scale})"
            desc = cols.get(name)
            if desc is None:
                problems.append(f"dw.{table}.{name} has no description")
                desc = ""
            lines.append(f"| `{name}` | {typ} | {'yes' if nullable else 'no'} | {desc} |")
        for extra in sorted(set(cols) - {r[0] for r in rows}):
            problems.append(f"dw.{table}.{extra} is described but does not exist")
        lines.append("")
    if problems:
        raise SystemExit("data dictionary out of step with the warehouse:\n" + "\n".join(problems))
    with open(os.path.join(ROOT, "docs", "DATA-DICTIONARY.md"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))
    print(f"wrote docs/DATA-DICTIONARY.md ({len(TABLES)} tables)")


if __name__ == "__main__":
    main()
