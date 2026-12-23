"""Render README.md from docs/README.template.md and output/metrics.json.

    .venv\\Scripts\\python.exe scripts\\render_readme.py

Placeholders:
  {{a.b.c}}          value at that path in metrics.json
  {{a.b.c|,}}        with thousands separators
  {{a.b.c|.1f}}      any Python format spec
  {{DQ_TABLE}}       the data-quality rule table
  {{MEASURE_TABLE}}  every measure with its description, read from the TMDL
  {{DAYS}}           calendar days from the first to the last commit, inclusive
Fails if a placeholder does not resolve, so no figure can be left typed by hand.
"""
import json
import os
import re
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def get(m, path):
    cur = m
    for part in path.split("."):
        if isinstance(cur, list):
            cur = cur[int(part)]
        else:
            cur = cur[part]
    return cur


def dq_table(m):
    rows = ["| Rule | What it checks | Action | Checked | Failed | % |", "|---|---|---|---:|---:|---:|"]
    for r in m["data_quality"]["rules"]:
        pct = "" if r["pct_failed"] is None else f"{r['pct_failed']:.3f}"
        rows.append(f"| {r['rule']} | {r['name']} | {r['action']} | {r['rows_checked']:,} | {r['rows_failed']:,} | {pct} |")
    return "\n".join(rows)


def measure_table():
    tdir = os.path.join(ROOT, "powerbi", "MineralProduction.SemanticModel", "definition", "tables")
    rows = ["| Folder | Measure | Definition |", "|---|---|---|"]
    found = []
    for name in sorted(os.listdir(tdir)):
        text = open(os.path.join(tdir, name), encoding="utf-8").read()
        for desc, mname, body in re.findall(
                r"((?:^\t///[^\n]*\n)+)\tmeasure ('[^']+'|\w+)(.*?)(?=\n\t(?:///|measure|column|partition)|\Z)", text, re.S | re.M):
            description = " ".join(line.strip()[3:].strip() for line in desc.strip().splitlines())
            folder = re.search(r"displayFolder: ([^\n]+)", body)
            folder = folder.group(1).strip() if folder else ""
            folder = re.sub(r"^\d+ ", "", folder)
            found.append((folder, mname.strip("'"), description))
    order = ["Volumes", "Trend", "Operators", "Leases", "Data Quality", "Value Proxy", "Data Currency"]
    found.sort(key=lambda x: (order.index(x[0]) if x[0] in order else 99, x[1]))
    for folder, mname, description in found:
        rows.append(f"| {folder} | {mname} | {description.replace('|', '/')} |")
    return "\n".join(rows), len(found)


def main():
    m = json.load(open(os.path.join(ROOT, "output", "metrics.json"), encoding="utf-8"))
    tpl = open(os.path.join(ROOT, "docs", "README.template.md"), encoding="utf-8").read()
    table, n = measure_table()
    if n != m["model"]["measures"]:
        raise SystemExit(f"measure table found {n} measures, metrics.json says {m['model']['measures']}")
    first = datetime.fromisoformat(m["git"]["first_commit"]).date()
    last = datetime.fromisoformat(m["git"]["last_commit"]).date()

    def sub(match):
        key, _, fmt = match.group(1).partition("|")
        key = key.strip()
        if key == "DQ_TABLE":
            return dq_table(m)
        if key == "MEASURE_TABLE":
            return table
        if key == "DAYS":
            return str((last - first).days + 1)
        value = get(m, key)
        return format(value, fmt) if fmt else str(value)

    out = re.sub(r"\{\{([^}]+)\}\}", sub, tpl)
    if "{{" in out:
        raise SystemExit("unresolved placeholder")
    if chr(0x2014) in out:  # the em dash, spelled by code point so this file contains none
        raise SystemExit("em dash in README")
    open(os.path.join(ROOT, "README.md"), "w", encoding="utf-8", newline="\n").write(out)
    print(f"wrote README.md ({len(out):,} characters, {n} measures)")


if __name__ == "__main__":
    main()
