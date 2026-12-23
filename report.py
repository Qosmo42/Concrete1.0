"""Load an event log into SQLite, run the queries in sql/, and render one HTML page.

Usage: python report.py [--events data/events.csv] [--out report.html]
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import html
import json
import sqlite3
from pathlib import Path
from typing import Dict, List

HERE = Path(__file__).resolve().parent
SQL_DIR = HERE / "sql"
FUNNEL_STEPS = ["signed_up", "workspace_created", "report_run", "subscribed"]
STEP_LABELS = {
    "signed_up": "Signed up",
    "workspace_created": "Created a workspace",
    "report_run": "Ran a first report",
    "subscribed": "Subscribed",
}

CSS = """
:root { --ink:#101828; --muted:#667085; --line:#e4e7ec; --good:#067647; --bad:#b42318; --accent:#2e90fa; }
* { box-sizing: border-box; }
body { margin:0; padding:40px 44px 56px; max-width:1180px; color:var(--ink); background:#fff;
       font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; }
h1 { font-size:26px; margin:0 0 4px; letter-spacing:-0.01em; }
h2 { font-size:17px; margin:34px 0 12px; letter-spacing:-0.01em; }
.sub { color:var(--muted); font-size:13px; margin-bottom:26px; }
.sub code { background:#f2f4f7; padding:1px 5px; border-radius:4px; }
table { border-collapse:collapse; width:100%; font-size:14px; }
th, td { text-align:left; padding:8px 10px; border-bottom:1px solid var(--line); vertical-align:top; }
th { font-weight:600; color:var(--muted); font-size:12px; text-transform:uppercase; letter-spacing:.04em; }
td.num, th.num { text-align:right; font-variant-numeric:tabular-nums; }
.cards { display:flex; gap:14px; flex-wrap:wrap; }
.card { border:1px solid var(--line); border-radius:10px; padding:14px 18px; min-width:190px; }
.card .label { font-size:12px; color:var(--muted); text-transform:uppercase; letter-spacing:.04em; }
.card .value { font-size:26px; font-weight:650; margin-top:2px; }
.card .note { font-size:12px; color:var(--muted); }
.step { display:grid; grid-template-columns:230px 1fr 250px; gap:14px; align-items:center; padding:9px 0;
        border-bottom:1px solid var(--line); }
.step .name { font-weight:550; }
.step .track { height:22px; background:#f2f4f7; border-radius:5px; overflow:hidden; }
.step .fill { height:100%; background:var(--accent); }
.step .figure { text-align:right; font-variant-numeric:tabular-nums; color:var(--muted); font-size:13px; }
.step .figure b { color:var(--ink); font-size:15px; }
.callout { border-left:3px solid var(--bad); background:#fef3f2; padding:10px 14px; border-radius:0 6px 6px 0;
           font-size:14px; margin:14px 0 4px; }
.heat td, .heat th { text-align:center; padding:6px 4px; font-variant-numeric:tabular-nums; font-size:12.5px; }
.heat td.rowhead, .heat th.rowhead { text-align:left; color:var(--muted); font-size:12px; }
.heat td.empty { background:#fafafa; color:#d0d5dd; }
.mono { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:12.5px; }
footer { margin-top:36px; color:var(--muted); font-size:12px; }
"""


def connect(csv_path: str | Path) -> sqlite3.Connection:
    """Load the CSV into an in-memory table. Any log with these four columns works."""
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE events (user_id TEXT, event TEXT, ts TEXT, channel TEXT)")
    with open(csv_path, newline="") as handle:
        reader = csv.DictReader(handle)
        missing = {"user_id", "event", "ts", "channel"} - set(reader.fieldnames or [])
        if missing:
            raise ValueError(f"{csv_path}: missing columns {sorted(missing)}")
        conn.executemany("INSERT INTO events VALUES (?, ?, ?, ?)",
                         [(r["user_id"], r["event"], r["ts"], r["channel"]) for r in reader])
    conn.execute("CREATE INDEX idx_event ON events(event)")
    conn.execute("CREATE INDEX idx_user ON events(user_id)")
    return conn


def run_sql(conn: sqlite3.Connection, name: str, **params) -> List[dict]:
    sql = (SQL_DIR / name).read_text(encoding="utf-8")
    cursor = conn.execute(sql, params)
    columns = [c[0] for c in cursor.description]
    return [dict(zip(columns, row)) for row in cursor.fetchall()]


def collect(conn: sqlite3.Connection, start_date: str) -> Dict[str, object]:
    """Every number the report shows, in one place, so tests can assert on it."""
    span = conn.execute("SELECT MIN(date(ts)), MAX(date(ts)), COUNT(*), COUNT(DISTINCT user_id) FROM events").fetchone()
    funnel = run_sql(conn, "funnel.sql")
    by_channel = run_sql(conn, "funnel_by_channel.sql")
    retention = run_sql(conn, "retention.sql", start_date=start_date)
    activation = run_sql(conn, "activation_time.sql")
    buckets = run_sql(conn, "activation_buckets.sql")

    signups = next(row["users"] for row in funnel if row["step"] == "signed_up")
    activated = next(row["users"] for row in funnel if row["step"] == "report_run")
    paid = next(row["users"] for row in funnel if row["step"] == "subscribed")
    worst = min((row for row in funnel if row["pct_of_previous_step"] is not None),
                key=lambda row: row["pct_of_previous_step"])

    channels = {}
    for row in by_channel:
        channels.setdefault(row["channel"], {})[row["step"]] = row

    return {
        "first_day": span[0], "last_day": span[1], "events": span[2], "users": span[3],
        "signups": signups,
        "activation_rate": round(100.0 * activated / signups, 1),
        "paid_rate": round(100.0 * paid / signups, 1),
        "median_hours": next((row["hours"] for row in activation if row["label"] == "p50"), None),
        "funnel": funnel, "channels": channels, "retention": retention,
        "activation_percentiles": activation, "activation_buckets": buckets,
        "worst_step": worst,
    }


def _fmt_int(value) -> str:
    return f"{int(value):,}"


def _heat_colour(pct: float) -> str:
    alpha = 0.08 + 0.72 * (pct / 100.0)
    return f"background:rgba(46,144,250,{alpha:.3f});"


def render(data: Dict[str, object]) -> str:
    funnel = data["funnel"]
    worst = data["worst_step"]
    parts = [
        "<!doctype html><html lang='en'><head><meta charset='utf-8'>",
        "<title>Funnel and cohort report</title>", f"<style>{CSS}</style></head><body>",
        "<h1>Funnel and weekly cohort report</h1>",
        (f"<div class='sub'>{_fmt_int(data['users'])} users &middot; {_fmt_int(data['events'])} events &middot; "
         f"{html.escape(str(data['first_day']))} to {html.escape(str(data['last_day']))} &middot; "
         f"generated {dt.datetime.now():%Y-%m-%d %H:%M}</div>"),
        "<div class='cards'>",
        (f"<div class='card'><div class='label'>Activation</div><div class='value'>{data['activation_rate']}%</div>"
         f"<div class='note'>ran a first report, of {_fmt_int(data['signups'])} signups</div></div>"),
        (f"<div class='card'><div class='label'>Paid conversion</div><div class='value'>{data['paid_rate']}%</div>"
         f"<div class='note'>of signups subscribed</div></div>"),
        (f"<div class='card'><div class='label'>Median time to activate</div>"
         f"<div class='value'>{data['median_hours']:.1f} h</div>"
         f"<div class='note'>signup to first report</div></div>"),
        "</div>",
        "<h2>Funnel</h2>",
    ]

    top = max(row["users"] for row in funnel)
    for row in funnel:
        width = 100.0 * row["users"] / top
        previous = "of signups" if row["pct_of_previous_step"] is None else "of previous step"
        parts.append(
            f"<div class='step'><div class='name'>{html.escape(STEP_LABELS[row['step']])}</div>"
            f"<div class='track'><div class='fill' style='width:{width:.1f}%'></div></div>"
            f"<div class='figure'><b>{_fmt_int(row['users'])}</b> users &middot; {row['pct_of_signups']}% of signups"
            f"<br>{'start of the funnel' if row['pct_of_previous_step'] is None else str(row['pct_of_previous_step']) + '% ' + previous}</div></div>")

    parts.append(
        f"<div class='callout'>Weakest step-to-step conversion: <b>{html.escape(STEP_LABELS[worst['step']])}</b> "
        f"keeps {worst['pct_of_previous_step']}% of the users who got that far. "
        f"{_fmt_int(worst['users'])} users made it there.</div>")

    # Channel table.
    parts.append("<h2>Where the funnel differs by channel</h2>")
    parts.append("<table><thead><tr><th>channel</th><th class='num'>signups</th>"
                 "<th class='num'>created workspace</th><th class='num'>activated</th>"
                 "<th class='num'>subscribed</th></tr></thead><tbody>")
    def cell(rows, step, bold=False):
        # A small channel can miss a step entirely; that reads as 0%, not as a crash.
        value = rows.get(step, {}).get("pct_of_channel_signups", 0.0)
        text = f"{value}%"
        return f"<td class='num'><b>{text}</b></td>" if bold else f"<td class='num'>{text}</td>"

    for channel in sorted(data["channels"],
                          key=lambda c: -data["channels"][c].get("report_run", {}).get("pct_of_channel_signups", 0.0)):
        rows = data["channels"][channel]
        parts.append(
            f"<tr><td>{html.escape(channel)}</td>"
            f"<td class='num'>{_fmt_int(rows.get('signed_up', {}).get('users', 0))}</td>"
            + cell(rows, "workspace_created")
            + cell(rows, "report_run", bold=True)
            + cell(rows, "subscribed")
            + "</tr>")
    parts.append("</tbody></table>")

    # Retention heatmap.
    matrix = {}
    sizes = {}
    for row in data["retention"]:
        matrix[(row["cohort_week"], row["week_number"])] = row["pct"]
        sizes[row["cohort_week"]] = row["cohort_size"]
    cohorts = sorted(sizes)
    max_week = max(week for (_, week) in matrix) if matrix else 0
    parts.append("<h2>Weekly retention by signup cohort</h2>")
    parts.append("<div class='sub' style='margin:-6px 0 10px'>"
                 "Share of each signup-week cohort with any event in week N. "
                 "Empty cells are weeks that have not happened yet in this dataset.</div>")
    parts.append("<table class='heat'><thead><tr><th class='rowhead'>cohort week</th>"
                 "<th class='num'>users</th>")
    for week in range(max_week + 1):
        parts.append(f"<th>W{week}</th>")
    parts.append("</tr></thead><tbody>")
    for cohort in cohorts:
        cohort_date = dt.date.fromisoformat(str(data["first_day"])) + dt.timedelta(weeks=cohort)
        parts.append(f"<tr><td class='rowhead'>W{cohort} &middot; {cohort_date:%d %b}</td>"
                     f"<td class='num'>{_fmt_int(sizes[cohort])}</td>")
        for week in range(max_week + 1):
            pct = matrix.get((cohort, week))
            if pct is None:
                parts.append("<td class='empty'>&middot;</td>")
            else:
                parts.append(f"<td style='{_heat_colour(pct)}'>{pct:.0f}%</td>")
        parts.append("</tr>")
    parts.append("</tbody></table>")

    # Activation time.
    parts.append("<h2>How long activation takes</h2>")
    parts.append("<table><thead><tr><th>bucket</th><th class='num'>users</th><th class='num'>share</th>"
                 "</tr></thead><tbody>")
    total = sum(row["users"] for row in data["activation_buckets"]) or 1
    for row in data["activation_buckets"]:
        share = 100.0 * row["users"] / total
        parts.append(f"<tr><td>{html.escape(row['bucket'][3:])}</td><td class='num'>{_fmt_int(row['users'])}</td>"
                     f"<td class='num'>{share:.1f}%</td></tr>")
    parts.append("</tbody></table>")
    parts.append("<div class='sub' style='margin:8px 0 0'>Percentiles: " + " &middot; ".join(
        f"{row['label']} {row['hours']:.1f} h" for row in data["activation_percentiles"]) + "</div>")

    parts.append("<footer>Queries live in <span class='mono'>sql/</span> and run against SQLite through "
                 "<span class='mono'>report.py</span>. Activation = reached the <span class='mono'>report_run</span> "
                 "event. Retention counts any event in the week, including the signup week.</footer>")
    parts.append("</body></html>")
    return "\n".join(parts)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the funnel and cohort report")
    parser.add_argument("--events", default="data/events.csv")
    parser.add_argument("--out", default="report.html")
    parser.add_argument("--summary", default="summary.json")
    parser.add_argument("--start-date", default="2026-10-05", help="first Monday of the dataset")
    args = parser.parse_args()

    conn = connect(args.events)
    data = collect(conn, args.start_date)
    Path(args.out).write_text(render(data), encoding="utf-8")
    Path(args.summary).write_text(json.dumps({
        "users": data["users"], "events": data["events"],
        "first_day": data["first_day"], "last_day": data["last_day"],
        "activation_rate": data["activation_rate"], "paid_rate": data["paid_rate"],
        "median_hours": data["median_hours"], "funnel": data["funnel"],
        "activation_percentiles": data["activation_percentiles"],
    }, indent=2) + "\n", encoding="utf-8")

    print(f"{_fmt_int(data['users'])} users, {_fmt_int(data['events'])} events, "
          f"{data['first_day']} to {data['last_day']}")
    for row in data["funnel"]:
        print(f"  {row['step']:<18} {_fmt_int(row['users']):>7}  {row['pct_of_signups']:>5}% of signups")
    print(f"activation {data['activation_rate']}%, paid {data['paid_rate']}%, "
          f"median time to activate {data['median_hours']} h")
    print(f"wrote {args.out} and {args.summary}")


if __name__ == "__main__":
    main()
