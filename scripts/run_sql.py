"""Run a .sql file and print each result.

Usage: python scripts/run_sql.py sql/01_clean.sql [database_file]
"""
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "data" / "cyclistic.db"


def statements(text):
    """Split the file into complete SQL statements."""
    buf = ""
    for line in text.splitlines(keepends=True):
        buf += line
        if sqlite3.complete_statement(buf):
            yield buf
            buf = ""
    if any(l.strip() and not l.strip().startswith("--") for l in buf.splitlines()):
        raise SystemExit("The last statement is missing a semicolon:\n" + buf)


if not DB.exists():
    raise SystemExit(f"Database not found: {DB}. Run scripts/load_data.py first.")
con = sqlite3.connect(DB)
for sql in statements(Path(sys.argv[1]).read_text(encoding="utf-8")):
    cur = con.execute(sql)
    if cur.description:
        print("\n" + " | ".join(d[0] for d in cur.description))
        for row in cur.fetchmany(50):
            print(" | ".join(str(v) for v in row))
con.commit()
con.close()
