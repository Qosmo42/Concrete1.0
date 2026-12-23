"""Rebuild the MineralAnalytics warehouse with one command.

    .venv\\Scripts\\python.exe scripts\\build_warehouse.py              rebuild in place
    .venv\\Scripts\\python.exe scripts\\build_warehouse.py --from-zero  drop the database first

Runs sql/*.sql in file-name order (each file split on GO lines), runs the DQ07
spike rule in pandas after sql/050, runs every assertion in tests/*.sql (each
must return zero rows), then writes the outputs in output/. Any failure stops
the build, marks the run failed in dq.run_log and exits non-zero.

Prerequisite: data/filtered/ produced by scripts/ingest/filter_dump.py.
Windows authentication only; no passwords anywhere.
"""
import argparse
import glob
import json
import os
import re
import subprocess
import sys
import time

import pyodbc

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts", "pipeline"))
import dq07_spikes  # noqa: E402
import export_outputs  # noqa: E402

GO = re.compile(r"^\s*GO\s*$", re.IGNORECASE | re.MULTILINE)


def driver():
    for d in ("ODBC Driver 18 for SQL Server", "ODBC Driver 17 for SQL Server", "SQL Server"):
        if d in pyodbc.drivers():
            return d
    raise SystemExit("no SQL Server ODBC driver installed")


def connect(server, database):
    cs = (f"DRIVER={{{driver()}}};SERVER={server};DATABASE={database};Trusted_Connection=yes;"
          "Encrypt=no;TrustServerCertificate=yes")
    conn = pyodbc.connect(cs, autocommit=True, timeout=30)
    conn.timeout = 0  # no query timeout: some steps run for minutes
    return conn


class Log:
    def __init__(self, path):
        self.f = open(path, "a", encoding="utf-8")

    def __call__(self, msg):
        line = f"{time.strftime('%H:%M:%S')} {msg}"
        print(line, flush=True)
        self.f.write(line + "\n")
        self.f.flush()


def run_sql_file(conn, path, variables, log):
    text = open(path, encoding="utf-8").read()
    for k, v in variables.items():
        text = text.replace(f"$({k})", str(v))
    left = re.findall(r"\$\((\w+)\)", text)
    if left:
        raise RuntimeError(f"{os.path.basename(path)}: unsubstituted variables {sorted(set(left))}")
    t0 = time.time()
    cur = conn.cursor()
    for i, batch in enumerate(GO.split(text), start=1):
        if not batch.strip():
            continue
        try:
            cur.execute(batch)
            while cur.nextset():
                pass
        except pyodbc.Error as e:
            cur.close()  # discard pending results so the connection can report the failure
            raise RuntimeError(f"{os.path.basename(path)} batch {i}: {e}") from e
    cur.close()
    log(f"  {os.path.basename(path)}  {time.time() - t0:,.1f}s")


def load_malformed(conn, filtered, log):
    """Land the lines filter_dump.py set aside (wrong field count) in raw.malformed_line."""
    rows = []
    for path in sorted(glob.glob(os.path.join(filtered, "*.malformed.json"))):
        table = os.path.basename(path).split(".")[0]
        for r in json.load(open(path, encoding="utf-8")):
            rows.append((table, r["source_row"], r["field_count"], r["expected"], r["line"]))
    if rows:
        cur = conn.cursor()
        cur.fast_executemany = True
        cur.executemany("INSERT raw.malformed_line (source_table, _source_row, field_count, expected_field_count, "
                        "line_text) VALUES (?, ?, ?, ?, ?)", rows)
        cur.close()
    log(f"  malformed lines landed: {len(rows)}")


def run_tests(conn, log):
    failures = []
    for path in sorted(glob.glob(os.path.join(ROOT, "tests", "*.sql"))):
        sql = open(path, encoding="utf-8").read()
        cur = conn.cursor()
        cur.execute("SET NOCOUNT ON;\n" + sql)
        while cur.description is None and cur.nextset():
            pass
        rows = cur.fetchall() if cur.description else []
        name = os.path.basename(path)
        if rows:
            failures.append((name, rows[:5]))
            log(f"  FAIL {name}: {len(rows)} row(s), first: {rows[0]}")
        else:
            log(f"  pass {name}")
    return failures


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--server", default="localhost")
    ap.add_argument("--from-zero", action="store_true", help="drop MineralAnalytics before building")
    ap.add_argument("--skip-outputs", action="store_true")
    ap.add_argument("--start-at", metavar="PREFIX",
                    help="development only: skip sql files that sort before PREFIX (e.g. 030), reusing what is "
                         "already in the database. The run is recorded as partial.")
    args = ap.parse_args()
    if args.start_at and args.from_zero:
        raise SystemExit("--start-at and --from-zero contradict each other")

    os.makedirs(os.path.join(ROOT, "logs"), exist_ok=True)
    log = Log(os.path.join(ROOT, "logs", "build.log"))

    # Step 0: the filtered dump. Produced once from data/raw/PDQ_DSV.zip; reused after.
    filtered = os.path.join(ROOT, "data", "filtered")
    if not os.path.exists(os.path.join(filtered, "OG_COUNTY_LEASE_CYCLE.dsv")):
        log("data/filtered missing: running scripts/ingest/filter_dump.py")
        subprocess.run([sys.executable, "-I", os.path.join(ROOT, "scripts", "ingest", "filter_dump.py"),
                        os.path.join(ROOT, "data", "raw", "PDQ_DSV.zip"), filtered,
                        os.path.join(ROOT, "config", "puf_counties.csv"),
                        os.path.join(ROOT, "output", "ingest-manifest.json")], check=True)
    sql_files = sorted(glob.glob(os.path.join(ROOT, "sql", "*.sql")))
    t_start = time.time()

    master = connect(args.server, "master")
    if args.from_zero:
        log("dropping MineralAnalytics (--from-zero)")
        master.cursor().execute(
            "IF DB_ID(N'MineralAnalytics') IS NOT NULL BEGIN "
            "ALTER DATABASE MineralAnalytics SET SINGLE_USER WITH ROLLBACK IMMEDIATE; "
            "DROP DATABASE MineralAnalytics; END")
    log("build started")
    run_sql_file(master, sql_files[0], {}, log)  # 000_database.sql
    master.close()

    conn = connect(args.server, "MineralAnalytics")
    run_sql_file(conn, sql_files[1], {}, log)    # 005_dq_framework.sql

    commit = subprocess.run(["git", "-C", ROOT, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip() or None
    dirty = subprocess.run(["git", "-C", ROOT, "status", "--porcelain"], capture_output=True, text=True).stdout.strip()
    if commit and dirty:
        commit = commit[:31] + "-dirty"  # the SQL that ran is not exactly what that commit holds
    manifest = json.load(open(os.path.join(ROOT, "output", "ingest-manifest.json"), encoding="utf-8"))
    cur = conn.cursor()
    run_id = cur.execute(
        "INSERT dq.run_log (git_commit, source_zip_sha256, notes) OUTPUT inserted.run_id VALUES (?, ?, ?)",
        commit, manifest["source_zip_sha256"],
        f"partial rebuild starting at {args.start_at}" if args.start_at else None).fetchone()[0]
    cur.close()
    log(f"run_id {run_id}, commit {commit}" + (f", starting at {args.start_at}" if args.start_at else ""))

    variables = {
        "RunId": run_id,
        "DataDir": os.path.join(ROOT, "data", "filtered"),
        "ConfigDir": os.path.join(ROOT, "config"),
    }
    try:
        for path in sql_files[2:]:
            name = os.path.basename(path)
            if args.start_at and name < args.start_at:
                continue
            if name.startswith("020_"):
                load_malformed(conn, variables["DataDir"], log)
            run_sql_file(conn, path, variables, log)
            if name.startswith("050_"):
                t0 = time.time()
                dq07_spikes.run(conn, run_id, log)
                log(f"  dq07_spikes.py  {time.time() - t0:,.1f}s")
        log("tests")
        failures = run_tests(conn, log)
        if failures:
            raise RuntimeError(f"{len(failures)} test(s) failed: {[f[0] for f in failures]}")
        conn.cursor().execute(
            "UPDATE dq.run_log SET finished_at = SYSUTCDATETIME(), status = 'succeeded' WHERE run_id = ?", run_id)
        log(f"warehouse built in {time.time() - t_start:,.0f}s")
        if not args.skip_outputs:
            export_outputs.run(conn, run_id, ROOT, log)
    except Exception as e:
        log(f"BUILD FAILED: {e}")
        # A fresh connection: the failing one may still hold an open result set.
        fail = connect(args.server, "MineralAnalytics")
        fail.cursor().execute(
            "UPDATE dq.run_log SET finished_at = SYSUTCDATETIME(), status = 'failed', notes = LEFT(?, 400) "
            "WHERE run_id = ?", str(e), run_id)
        fail.close()
        sys.exit(1)


if __name__ == "__main__":
    main()
