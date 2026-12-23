"""Generate output/metrics.json: the only source for figures quoted anywhere else.

    .venv\\Scripts\\python.exe scripts\\make_metrics.py

Every value is read from the warehouse, the ingest manifest, the semantic
model's TMDL, the Power BI validation record or git. Nothing is typed in by hand.
"""
import json
import os
import re
import subprocess
from datetime import datetime, timezone

import pyodbc

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def q1(cur, sql, *params):
    row = cur.execute(sql, *params).fetchone()
    return row[0] if row else None


def git(*args):
    return subprocess.run(["git", "-C", ROOT, *args], capture_output=True, text=True).stdout.strip()


def main():
    conn = pyodbc.connect("DRIVER={ODBC Driver 18 for SQL Server};SERVER=localhost;DATABASE=MineralAnalytics;"
                          "Trusted_Connection=yes;Encrypt=no", autocommit=True)
    cur = conn.cursor()
    run_id = q1(cur, "SELECT MAX(run_id) FROM dq.run_log WHERE status = 'succeeded'")
    run = cur.execute("SELECT started_at, finished_at, git_commit, source_zip_sha256 FROM dq.run_log WHERE run_id = ?",
                      run_id).fetchone()
    manifest = json.load(open(os.path.join(ROOT, "output", "ingest-manifest.json"), encoding="utf-8"))

    counties = [r[0] for r in cur.execute(
        "SELECT county_name FROM dw.dim_county WHERE is_puf_county = 1 ORDER BY county_name").fetchall()]
    first_m, last_m, months = cur.execute(
        "SELECT MIN(d.month_start), MAX(d.month_start), COUNT(DISTINCT d.month_start) "
        "FROM dw.v_model_production AS f JOIN dw.dim_date AS d ON d.date_key = f.date_key").fetchone()
    span_months = (last_m.year - first_m.year) * 12 + last_m.month - first_m.month + 1

    raw_rows = q1(cur, "SELECT COUNT_BIG(*) FROM raw.og_county_lease_cycle")
    in_scope = q1(cur, "SELECT COUNT_BIG(*) FROM stg.county_lease_month AS s JOIN stg.county AS c "
                       "ON c.county_no = s.county_no WHERE c.is_puf_county = 1")
    rejected_rows = q1(cur, "SELECT COUNT_BIG(*) FROM stg.county_lease_month WHERE reject_rule IS NOT NULL")
    rejected_products = q1(cur, "SELECT COUNT_BIG(*) FROM stg.county_lease_product_month WHERE reject_rule IS NOT NULL")
    passing = raw_rows - rejected_rows

    rules = []
    for r in cur.execute(
            "SELECT r.rule_id, r.name, r.action, rr.rows_checked, rr.rows_failed, rr.detail "
            "FROM dq.[rule] AS r JOIN dq.rule_result AS rr ON rr.rule_id = r.rule_id AND rr.run_id = ? "
            "ORDER BY r.rule_id", run_id).fetchall():
        rules.append({"rule": r[0], "name": r[1], "action": r[2], "rows_checked": int(r[3]),
                      "rows_failed": int(r[4]),
                      "pct_failed": round(100.0 * r[4] / r[3], 3) if r[3] else None, "detail": r[5]})
    by_rule = {x["rule"]: x for x in rules}

    recon = cur.execute(
        "SELECT COUNT_BIG(*), SUM(IIF(status = 'reconciled', 1, 0)), SUM(IIF(status <> 'reconciled', 1, 0)), "
        "SUM(IIF(presence = 'lease total only', 1, 0)), SUM(IIF(presence = 'county split only', 1, 0)), "
        "SUM(IIF(presence = 'both' AND status = 'reconciled', 1, 0)), "
        "SUM(IIF(presence <> 'both' AND zero_volume = 1, 1, 0)), "
        "SUM(IIF(presence <> 'both' AND zero_volume = 0, 1, 0)), MIN(cycle_month), MAX(cycle_month) "
        "FROM stg.reconciliation").fetchone()
    ops = cur.execute(
        "SELECT COUNT(DISTINCT operator_no), COUNT(*), "
        "SUM(IIF(name_variant <> canonical_name, source_rows, 0)) FROM dq.operator_name_map WHERE run_id = ?",
        run_id).fetchone()
    currency = cur.execute(
        "SELECT newest_production_month, latest_complete_month, newest_month_filing_ratio, rrc_extract_date "
        "FROM dw.data_currency").fetchone()
    completeness = cur.execute(
        "SELECT SUM(series_expected), SUM(series_reported), SUM(series_unfiled), SUM(series_gap) "
        "FROM dw.v_model_completeness").fetchone()

    tmdl_dir = os.path.join(ROOT, "powerbi", "MineralProduction.SemanticModel", "definition", "tables")
    measures = sum(len(re.findall(r"^\tmeasure ", open(os.path.join(tmdl_dir, f), encoding="utf-8").read(), re.M))
                   for f in os.listdir(tmdl_dir) if f.endswith(".tmdl"))
    tables = len([f for f in os.listdir(tmdl_dir) if f.endswith(".tmdl")])

    pbi_path = os.path.join(ROOT, "output", "powerbi-validation.json")
    pbi = json.load(open(pbi_path, encoding="utf-8-sig")) if os.path.exists(pbi_path) else None

    commits = git("log", "--reverse", "--format=%cI").splitlines()
    m = {
        "generated_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "build": {"run_id": run_id, "started_utc": run[0].isoformat(), "finished_utc": run[1].isoformat(),
                  "minutes": round((run[1] - run[0]).total_seconds() / 60, 1), "git_commit": run[2]},
        "source": {
            "publisher": "Railroad Commission of Texas",
            "dataset": "Production Data Query (PDQ) dump",
            "file": manifest["source_zip"], "bytes": manifest["source_zip_bytes"],
            "uncompressed_bytes": sum(m["bytes"] for m in manifest["members"].values()),
            "sha256": manifest["source_zip_sha256"],
            "member_modified": manifest["members"]["OG_COUNTY_LEASE_CYCLE_DATA_TABLE.dsv"]["modified"],
            "rrc_extract_date": currency[3].isoformat(),
            "newest_production_month": currency[0].isoformat()[:7],
        },
        "scope": {
            "county_count": len(counties), "counties": counties,
            "puf_acres": q1(cur, "SELECT SUM(puf_acres) FROM dw.dim_county WHERE is_puf_county = 1"),
            "first_month": first_m.isoformat()[:7], "last_month": last_m.isoformat()[:7],
            "months": int(months), "span_months": span_months, "span_years": round(span_months / 12, 2),
        },
        "rows": {
            "county_lease_rows_in_dump": manifest["tables"]["OG_COUNTY_LEASE_CYCLE"]["rows_in_dump"],
            "county_lease_rows_landed": int(raw_rows),
            "county_lease_rows_in_puf_counties": int(in_scope),
            "lease_total_rows_landed": int(q1(cur, "SELECT COUNT_BIG(*) FROM raw.og_lease_cycle")),
            "rows_rejected": int(rejected_rows),
            "product_rows_rejected": int(rejected_products),
            "rows_passing_all_reject_rules": int(passing),
            "pct_passing_all_reject_rules": round(100.0 * passing / raw_rows, 3),
            "fact_rows": int(q1(cur, "SELECT COUNT_BIG(*) FROM dw.fact_production_monthly")),
            "fact_rows_puf_counties": int(q1(cur, "SELECT COUNT_BIG(*) FROM dw.v_model_production")),
        },
        "entities": {
            "leases_in_scope": manifest["filter"]["distinct_leases_in_scope"],
            "leases_with_puf_production": int(q1(cur, "SELECT COUNT(DISTINCT lease_key) FROM dw.v_model_production")),
            "operators_with_puf_production": int(q1(cur, "SELECT COUNT(DISTINCT operator_key) FROM dw.v_model_production")),
            "operator_numbers_checked": int(ops[0]), "operator_name_variants": int(ops[1]),
            "operator_variants_collapsed": int(ops[1] - ops[0]),
            "rows_relabelled_by_canonicalization": int(ops[2]),
            "leases_scored_for_decline": int(q1(cur, "SELECT COUNT(*) FROM dw.lease_decline")),
        },
        "data_quality": {
            "rule_count": len(rules),
            "rules": rules,
            "reconciliation": {"lease_months_checked": int(recon[0]), "volumes_agree": int(recon[1]),
                               "volumes_differ": int(recon[2]), "lease_total_only": int(recon[3]),
                               "county_split_only": int(recon[4]), "in_both_identical": int(recon[5]),
                               "one_table_only_zero_volume": int(recon[6]),
                               "one_table_only_with_volume": int(recon[7]),
                               "first_month": recon[8].isoformat()[:7], "last_month": recon[9].isoformat()[:7],
                               "pct_agree": round(100.0 * recon[1] / recon[0], 5)},
            "completeness_puf": {"expected_lease_months": int(completeness[0]), "filed": int(completeness[1]),
                                 "unfiled": int(completeness[2]), "gap": int(completeness[3]),
                                 "pct_filed": round(100.0 * completeness[1] / completeness[0], 3)},
            "spike_flags": by_rule.get("DQ07", {}).get("rows_failed"),
            "latest_complete_month": currency[1].isoformat()[:7] if currency[1] else None,
            "newest_month_filing_ratio": float(currency[2]) if currency[2] is not None else None,
            "tests": len([f for f in os.listdir(os.path.join(ROOT, "tests")) if f.endswith(".sql")]),
        },
        "model": {"tables": tables, "measures": measures, "format": "Power BI Project (PBIP), TMDL",
                  "storage_mode": "Import", "query_language": "Power Query (M)"},
        "powerbi_validation": ({"checked_utc": pbi["checked_utc"], "desktop_version": pbi["desktop_version"],
                                "measures_checked": len(pbi["checks"]),
                                "checks_matching": sum(1 for c in pbi["checks"] if c["match"]),
                                "all_match": all(c["match"] for c in pbi["checks"]),
                                "checks": pbi["checks"]} if pbi else None),
        "report_pages": len([d for d in os.listdir(os.path.join(ROOT, "powerbi", "MineralProduction.Report",
                                                               "definition", "pages"))
                             if os.path.isdir(os.path.join(ROOT, "powerbi", "MineralProduction.Report", "definition",
                                                           "pages", d))]),
        "git": {"commits": len(commits), "first_commit": commits[0] if commits else None,
                "last_commit": commits[-1] if commits else None},
    }
    out = os.path.join(ROOT, "output", "metrics.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(m, f, indent=2, default=str)
    print(json.dumps({k: m[k] for k in ("scope", "rows", "entities")}, indent=2, default=str))
    print(json.dumps(m["data_quality"]["reconciliation"]), json.dumps(m["powerbi_validation"], default=str)[:400])


if __name__ == "__main__":
    main()
