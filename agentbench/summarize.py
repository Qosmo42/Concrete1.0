"""Summarize end-to-end harness sessions into CSV and a markdown table.

usage: summarize.py  (reads results/, writes summary/*.csv and summary.md)
"""

import csv
import json
import os
import re
import statistics
from pathlib import Path

R = os.environ.get("RESULTS_DIR", "results")
os.makedirs("summary", exist_ok=True)


def session(d):
    """Return metrics for one session dir, counting failures at their wall time."""
    p = os.path.join(d, "session.json")
    row = {"ok": os.path.exists(p)}
    events = []
    ev = os.path.join(d, "events.jsonl")
    if os.path.exists(ev):
        events = [json.loads(x) for x in Path(ev).read_text().splitlines()]
    calls = [e for e in events if "index" in e]
    row["calls"] = len(calls)
    row["tools"] = sum(len(e.get("tools", [])) for e in calls)
    row["output"] = sum(e.get("output") or 0 for e in calls)
    row["prompt"] = sum(e.get("prompt") or 0 for e in calls)
    row["http_s"] = round(sum(e.get("elapsed") or 0 for e in calls), 3)
    if row["ok"]:
        s = json.loads(Path(p).read_text())
        row["turns_s"] = s["times"]
        row["wall_s"] = round(sum(s["times"]), 3)
        dl = s["delta"]

    else:
        f = (
            Path(d, "failed").read_text()
            if os.path.exists(os.path.join(d, "failed"))
            else ""
        )
        m = re.search(r"wall=([0-9.]+)", f)
        row["wall_s"] = float(m.group(1)) if m else None
        row["turns_s"] = [e["seconds"] for e in events if "done" in e]
        row["failure"] = f.splitlines()[-1][:160] if f else "missing"
        counter_file = os.path.join(d, "failure_delta.json")
        dl = (
            json.loads(Path(counter_file).read_text())
            if os.path.exists(counter_file)
            else {}
        )
    if "prefix_cache_queries_total" in dl and "prefix_cache_hits_total" in dl:
        row["hits"] = dl["prefix_cache_hits_total"]
        row["queries"] = dl["prefix_cache_queries_total"]
        row["preemptions"] = dl.get("num_preemptions_total")
    if row.get("queries"):
        row["cache_pct"] = round(100 * row["hits"] / row["queries"], 1)
        row["uncached"] = row["queries"] - row["hits"]
    elif row.get("queries") == 0 and "nocache" in d:
        # Prefix caching disabled: every prompt token is computed.
        row["cache_pct"] = 0.0
        row["uncached"] = row["prompt"]
    return row


configs = sorted(
    {
        c
        for suite in ("polyglot", "visual-three", "visual-ui", "boxoffice")
        if os.path.isdir(f"{R}/{suite}")
        for c in os.listdir(f"{R}/{suite}")
        if ".partial-" not in c
    }
)
lines = []

# Polyglot
poly = []
for c in configs:
    base = f"{R}/polyglot/{c}"
    if not os.path.isdir(base):
        continue
    for ex in sorted(os.listdir(base)):
        d = f"{base}/{ex}"
        if ".partial-" in ex:
            continue
        s = session(d)
        g = (
            json.loads(Path(f"{d}/grade.json").read_text())
            if os.path.exists(f"{d}/grade.json")
            else {}
        )
        poly.append(
            {
                "config": c,
                "exercise": ex,
                "passed": g.get("passed"),
                "test_modified": g.get("test_modified"),
                **{k: v for k, v in s.items() if k != "turns_s"},
            }
        )
if poly:
    keys = sorted({k for r in poly for k in r})
    with open("summary/polyglot.csv", "w", newline="") as f:
        w = csv.DictWriter(f, keys)
        w.writeheader()
        w.writerows(poly)
    lines += [
        "## Aider Polyglot, Python",
        "",
        "Cache columns cover only sessions with counters. Calls and output include failed sessions. A failed agent session can leave a solution that passes the restored tests.",
        "",
        "| Config | Passed | Total wall | Median per exercise | Calls | Cache reuse | Uncached prompt tokens | Sessions with counters | Output tokens | Failed sessions |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for c in configs:
        rows = [r for r in poly if r["config"] == c]
        if not rows:
            continue
        walls = [r["wall_s"] for r in rows if r["wall_s"] is not None]
        hits = sum(r.get("hits", 0) for r in rows)
        q = sum(r.get("queries", 0) for r in rows)
        covered = [r for r in rows if "uncached" in r]
        reuse = f"{100 * hits / q:.1f}%" if q else ("0.0%" if covered else "—")
        uncached = f"{sum(r['uncached'] for r in covered):,}" if covered else "—"
        if len(walls) != len(rows) or any(r["passed"] is None for r in rows):
            raise ValueError(
                f"Incomplete sessions in {R}/polyglot/{c}. Grade or move them before summarizing."
            )
        lines.append(
            f"| {c} | {sum(bool(r['passed']) for r in rows)}/{len(rows)} | {sum(walls) / 60:.1f} min | {statistics.median(walls):.1f} s | "
            f"{sum(r['calls'] for r in rows)} | {reuse} | {uncached} | {len(covered)}/{len(rows)} | {sum(r['output'] for r in rows):,} | {sum(not r['ok'] for r in rows)} |"
        )
    lines.append("")

# Multi-turn builds
for suite in ["visual-three", "visual-ui", "boxoffice"]:
    rows = []
    for c in configs:
        d = f"{R}/{suite}/{c}"
        if not os.path.isdir(d):
            continue
        s = session(d)
        rj = f"{d}/render.json"
        s["render"] = json.loads(Path(rj).read_text()) if os.path.exists(rj) else None
        rows.append({"config": c, **s})
    if not rows:
        continue
    Path(f"summary/{suite}.json").write_text(json.dumps(rows, indent=1))
    lines += [
        f"## {suite} (3 turns)",
        "",
        "| Config | Turn times | Total | Calls | Cache reuse | Uncached prompt tokens | Output tokens | Model HTTP |",
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for r in rows:
        reuse = f"{r['cache_pct']}%" if "cache_pct" in r else "—"
        uncached = f"{r['uncached']:,}" if "uncached" in r else "—"
        tt = " / ".join(f"{t:.0f}" for t in r["turns_s"])
        lines.append(
            f"| {r['config']} | {tt} s | {r['wall_s'] or 0:.0f} s{'' if r['ok'] else ' (failed)'} | {r['calls']} | {reuse} | "
            f"{uncached} | {r['output']:,} | {r['http_s']:.0f} s |"
        )
    lines.append("")

Path("summary.md").write_text("\n".join(lines))
print("\n".join(lines))
