"""SQL that only some SQLite versions accept.

Fedora 42 (SQLite 3.47+) refused `SELECT * FROM (...) sub ORDER BY rowid`: a subquery has no rowid. Older versions
accepted it silently, so the tests passed on Debian and Ubuntu and the project overview failed on Fedora.
"""
import re
import sqlite3
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SUBQUERY_ROWID = re.compile(r"\)\s*(?:AS\s+)?\w+\s+ORDER BY\s+rowid", re.I)  # `) alias ORDER BY rowid`


class SqlitePortabilityTests(unittest.TestCase):
    def test_no_query_sorts_a_subquery_by_rowid(self):
        hits = []
        for d in ("backend", "integration", "storage", "runner", "client"):
            for f in (ROOT / d).rglob("*.py"):
                for m in SUBQUERY_ROWID.finditer(f.read_text(encoding="utf-8")):
                    hits.append(f"{f.relative_to(ROOT)}:{m.group(0)!r}")
        self.assertEqual(hits, [])

    def test_service_events_are_listed_newest_first(self):
        with tempfile.TemporaryDirectory() as td:
            db = Path(td) / "t.db"
            c = sqlite3.connect(db)
            c.execute("CREATE TABLE service_events (event_id TEXT PRIMARY KEY, project_id TEXT, n INTEGER)")
            c.executemany("INSERT INTO service_events VALUES (?, ?, ?)", [(f"e{i}", "p", i) for i in range(1, 6)])
            src = (ROOT / "integration" / "project_store.py").read_text(encoding="utf-8")
            start = src.index("def list_service_events")
            sql = re.search(r'"""(.*?)"""', src[start:], re.S).group(1)
            rows = [r[2] for r in c.execute(sql, ("p", 3))]
            c.close()
            self.assertEqual(rows, [5, 4, 3])


if __name__ == "__main__":
    unittest.main()
