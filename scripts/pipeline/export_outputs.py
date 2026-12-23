"""Write the build's outputs. Called at the end of build_warehouse.py.

  output/dq-summary.xlsx          data-quality results of this run, for people
                                  who will open Excel rather than SQL
  output/validation-expected.json key totals computed in SQL, which the Power BI
                                  model must reproduce (checked in phase 5)
"""
import json
import os
import warnings
from datetime import datetime, timezone

import pandas as pd
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

warnings.filterwarnings("ignore", message="pandas only supports SQLAlchemy")

SHEETS = {
    "Rule results": """
        SELECT r.rule_id AS [Rule], r.name AS [Name], r.action AS [Action], r.checked_at AS [A row is],
               rr.rows_checked AS [Rows checked], rr.rows_failed AS [Rows failed],
               CAST(100.0 * rr.rows_failed / NULLIF(rr.rows_checked, 0) AS decimal(9, 4)) AS [% failed],
               rr.detail AS [Detail], r.description AS [Rule definition]
        FROM dq.[rule] AS r LEFT JOIN dq.rule_result AS rr ON rr.rule_id = r.rule_id AND rr.run_id = ?
        ORDER BY r.rule_id""",
    "Row counts": """
        SELECT stage AS [Stage], object_name AS [Table], row_count AS [Rows], logged_at AS [Logged (UTC)]
        FROM dq.load_log WHERE run_id = ? ORDER BY logged_at, object_name""",
    "Reconciliation by year": """
        SELECT YEAR(cycle_month) AS [Year], COUNT_BIG(*) AS [Lease-months],
               SUM(IIF(status = 'reconciled', 1, 0)) AS [Volumes agree],
               SUM(IIF(status <> 'reconciled', 1, 0)) AS [Volumes differ],
               SUM(IIF(presence = 'both' AND status = 'reconciled', 1, 0)) AS [In both, identical],
               SUM(IIF(presence = 'lease total only', 1, 0)) AS [Lease total only],
               SUM(IIF(presence = 'county split only', 1, 0)) AS [County split only],
               CAST(100.0 * SUM(IIF(status = 'reconciled', 1, 0)) / COUNT_BIG(*) AS decimal(9, 5)) AS [% agree]
        FROM stg.reconciliation GROUP BY YEAR(cycle_month) ORDER BY [Year]""",
    "Operator names (DQ04)": """
        SELECT RIGHT(CONCAT('000000', operator_no), 6) AS [Operator no], name_variant AS [Name as reported],
               canonical_name AS [Canonical name], canonical_from AS [Canonical from],
               source_rows AS [Rows], first_month AS [First month], last_month AS [Last month]
        FROM dq.operator_name_map AS m
        WHERE run_id = ? AND operator_no IN (SELECT operator_no FROM dq.operator_name_map WHERE run_id = m.run_id
                                             GROUP BY operator_no HAVING COUNT(*) > 1)
        ORDER BY operator_no, last_month DESC""",
    "Flags by rule and year": """
        SELECT rule_id AS [Rule], YEAR(cycle_month) AS [Year], COUNT_BIG(*) AS [Flags]
        FROM dq.flag WHERE run_id = ? GROUP BY rule_id, YEAR(cycle_month) ORDER BY rule_id, [Year]""",
    "Rejects (first 5000)": """
        SELECT TOP (5000) rule_id AS [Rule], source_table AS [Source table], _source_row AS [Source line],
               natural_key AS [Key], reason AS [Reason]
        FROM dq.rejects WHERE run_id = ? ORDER BY rule_id, _source_row""",
}


def write_dq_summary(conn, run_id, path):
    run = pd.read_sql("SELECT run_id, started_at, finished_at, status, git_commit, source_zip_sha256 "
                      "FROM dq.run_log WHERE run_id = ?", conn, params=[run_id])
    with pd.ExcelWriter(path, engine="openpyxl") as xw:
        run.to_excel(xw, sheet_name="Run", index=False)
        for name, sql in SHEETS.items():
            params = [run_id] * sql.count("?")
            pd.read_sql(sql, conn, params=params).to_excel(xw, sheet_name=name, index=False)
        for ws in xw.book.worksheets:
            ws.freeze_panes = "A2"
            for cell in ws[1]:
                cell.font = Font(bold=True, color="FFFFFF")
                cell.fill = PatternFill("solid", fgColor="1F3864")
                cell.alignment = Alignment(wrap_text=True, vertical="top")
            for col in ws.columns:
                width = max(len(str(c.value)) if c.value is not None else 0 for c in col)
                ws.column_dimensions[get_column_letter(col[0].column)].width = min(max(10, width + 2), 80)


VALIDATION_SQL = """
WITH f AS (
    SELECT f.volume, p.product_code, p.units_per_boe, d.[year]
    FROM dw.fact_production_monthly AS f
    JOIN dw.dim_county  AS c ON c.county_key = f.county_key AND c.is_puf_county = 1
    JOIN dw.dim_product AS p ON p.product_key = f.product_key
    JOIN dw.dim_date    AS d ON d.date_key = f.date_key
)
-- BOE is liquids plus gas / 6, divided once on the totals (as the model's
-- measure does), so per-row rounding cannot accumulate.
SELECT
    SUM(IIF(product_code = 'OIL',  volume, 0))                         AS oil_bbl_all,
    SUM(IIF(product_code = 'COND', volume, 0))                         AS cond_bbl_all,
    SUM(IIF(product_code = 'GAS',  volume, 0))                         AS gas_well_gas_mcf_all,
    SUM(IIF(product_code = 'CSGD', volume, 0))                         AS casinghead_gas_mcf_all,
    CAST(SUM(IIF(units_per_boe = 1, volume, 0)) AS decimal(38, 6))
        + CAST(SUM(IIF(units_per_boe = 6, volume, 0)) AS decimal(38, 6)) / 6                      AS boe_all,
    CAST(SUM(IIF([year] = ? AND units_per_boe = 1, volume, 0)) AS decimal(38, 6))
        + CAST(SUM(IIF([year] = ? AND units_per_boe = 6, volume, 0)) AS decimal(38, 6)) / 6        AS boe_last_full_year
FROM f
"""


def write_validation(conn, path):
    newest = conn.cursor().execute("SELECT newest_production_month FROM stg.date_range").fetchone()[0]
    last_full_year = newest.year - 1 if newest.month < 12 else newest.year
    cur = conn.cursor()
    row = cur.execute(VALIDATION_SQL, last_full_year, last_full_year).fetchone()
    cols = [c[0] for c in cur.description]
    vals = dict(zip(cols, row))
    out = {
        "generated_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "scope": "dw.fact_production_monthly, PUF counties only (dim_county.is_puf_county = 1), all months",
        "last_full_year": last_full_year,
        "boe_convention": "1 BBL = 1 BOE; 6 MCF = 1 BOE",
        "expected": {k: (int(v) if k.endswith(("_bbl_all", "_mcf_all")) else round(float(v), 2)) for k, v in vals.items()},
    }
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)
    return out


def run(conn, run_id, root, log=print):
    out_dir = os.path.join(root, "output")
    os.makedirs(out_dir, exist_ok=True)
    write_dq_summary(conn, run_id, os.path.join(out_dir, "dq-summary.xlsx"))
    log("  wrote output/dq-summary.xlsx")
    v = write_validation(conn, os.path.join(out_dir, "validation-expected.json"))
    log(f"  wrote output/validation-expected.json: {v['expected']}")
