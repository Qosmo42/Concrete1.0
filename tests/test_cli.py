"""Public interface and read-only behavior, without any live server dependencies."""

import json
import sqlite3
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path

from udmsr import connect
from udmsr.cli import main

ROOT = Path(__file__).resolve().parents[1]


class ClientTests(unittest.TestCase):
    def run_cli(self, *args, code=0):
        out, err = StringIO(), StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            try:
                result = main(args)
            except SystemExit as exc:
                result = exc.code
        self.assertEqual(result, code, err.getvalue())
        if code:
            self.assertTrue(err.getvalue())
            self.assertEqual(out.getvalue(), "")
        return [json.loads(line) for line in out.getvalue().splitlines()]

    def test_summary_matches_snapshot(self):
        (result,) = self.run_cli("summary")
        self.assertEqual(result["profiled_engines"], 20)
        self.assertEqual(result["review_rules"], 9293)
        self.assertEqual(result["feature_records"], 36220)

    def test_exact_engine_prioritized_and_limit(self):
        (row,) = self.run_cli("--limit", "1", "engine", "SQL Server")
        self.assertEqual(row["name"], "SQL Server")
        self.run_cli("--limit", "0", "engine", "SQLite", code=2)

    def test_unknown_and_ambiguous_are_not_silently_resolved(self):
        self.assertEqual(len(self.run_cli("engine", "Apollo")), 2)
        self.run_cli("versions", "Apollo", code=2)
        self.run_cli("features", "MySQL", "19c", "type", code=2)
        self.run_cli("engine", "' OR 1=1 --", code=1)

    def test_native_feature(self):
        versions = self.run_cli("versions", "PostgreSQL")
        self.assertIn("16.0", [v["label"] for v in versions])
        (row,) = self.run_cli("features", "PostgreSQL", "16.0", "function", "--name", "now")
        self.assertEqual(row["details"]["prorettype"], "timestamptz")

    def test_readme_examples(self):
        for name, num, risk in [
            ("TINYINT", 80, "range-check"),
            ("TINYINT UNSIGNED", 85, "contained"),
        ]:
            (row,) = self.run_cli(
                "pair",
                "SQL Server",
                "2022",
                "MySQL",
                "8.0.43",
                "--name",
                "tinyint",
                "--to-name",
                name,
            )
            self.assertEqual((row["id"], row["risk"], row["auto_approved"]), (num, risk, 0))
            self.assertEqual(row["testing"], "model-only")
            self.assertGreaterEqual(len(self.run_cli("sources", str(num))), 3)
        self.run_cli("sources", "-1", code=1)

    def test_nonexistent_file_never_created(self):
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "empty.sqlite"
            self.run_cli("--db", str(f), "summary", code=2)
            self.assertFalse(f.exists())

    def test_connection_is_read_only_and_closed(self):
        with connect() as db:
            self.assertEqual(db.execute("PRAGMA query_only").fetchone()[0], 1)
            with self.assertRaises(sqlite3.OperationalError):
                db.execute("CREATE TABLE must_not_exist(x)")
        with self.assertRaises(sqlite3.ProgrammingError):
            db.execute("SELECT 1")

    def test_example_sql(self):
        with connect() as db:
            db.executescript((ROOT / "sql/examples.sql").read_text("utf8"))


if __name__ == "__main__":
    unittest.main()
