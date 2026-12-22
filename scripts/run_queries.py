#!/usr/bin/env python3
"""Run every query in sql/ against data/chinook.sqlite and write one CSV per query.

Each .sql file holds several queries. A line of the form

    -- name: revenue_by_country

starts a new query and names its CSV. Everything after it, up to the next
"-- name:" line, is the SQL that gets run.

Standard library only. Usage:

    python3 scripts/run_queries.py
"""

import csv
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data" / "chinook.sqlite"
SQL_DIR = ROOT / "sql"
OUT_DIR = ROOT / "results"


def split_queries(text):
    """Yield (name, sql) for each '-- name: <label>' block in a .sql file."""
    name, lines, blocks = None, [], []
    for line in text.splitlines():
        if line.strip().lower().startswith("-- name:"):
            if name:
                blocks.append((name, "\n".join(lines).strip()))
            name, lines = line.split(":", 1)[1].strip(), []
        elif name is not None:
            lines.append(line)
    if name:
        blocks.append((name, "\n".join(lines).strip()))
    return [(n, s) for n, s in blocks if s]


def main():
    if not DB.exists():
        sys.exit(f"database not found: {DB}")
    OUT_DIR.mkdir(exist_ok=True)
    conn = sqlite3.connect(DB)
    written = 0
    for sql_file in sorted(SQL_DIR.glob("*.sql")):
        for name, sql in split_queries(sql_file.read_text(encoding="utf-8")):
            cursor = conn.execute(sql)
            out = OUT_DIR / f"{sql_file.stem}__{name}.csv"
            with out.open("w", newline="", encoding="utf-8") as fh:
                writer = csv.writer(fh)
                writer.writerow([col[0] for col in cursor.description])
                rows = cursor.fetchall()
                writer.writerows(rows)
            print(f"{out.relative_to(ROOT)}  ({len(rows)} rows)")
            written += 1
    conn.close()
    print(f"\n{written} queries written to {OUT_DIR.relative_to(ROOT)}/")


if __name__ == "__main__":
    main()
