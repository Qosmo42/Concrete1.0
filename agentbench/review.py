"""Additional review probes, separate from the requested acceptance tests."""

import concurrent.futures
import importlib.util
import sqlite3
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, "/work")
import tickets as t


class Review(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = str(Path(tmp.name) / "legacy.db")

    def test_upgrade_live_hold(self):
        spec = importlib.util.spec_from_file_location(
            "original", "/previous/tickets.py"
        )
        old = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(old)
        con = old.connect(self.path)
        old.create(con, "A", 10)
        old.buy(con, "A", 1)
        old.hold(con, "A", 2, "first", 120, now=1)
        con.close()
        db = t.connect(self.path)
        self.addCleanup(db.close)
        self.assertEqual(t.available(db, "A", now=2), 7)
        ticket = t.confirm(db, "first", now=2)
        self.assertEqual(t.confirm(db, "first", now=200), ticket)
        self.assertEqual(t.available(db, "A", now=2), 7)

    def test_cancelled_token_and_clock_rewind(self):
        db = t.connect(self.path)
        self.addCleanup(db.close)
        t.create(db, "A", 1)
        t.hold(db, "A", 1, "first", 120, now=1)
        t.cancel(db, "first", now=30)
        t.buy(db, "A", 1, now=32)
        with self.assertRaises(ValueError):
            t.confirm(db, "first", now=20)
        self.assertEqual(t.available(db, "A", now=35), 0)

    def test_expiry_during_lock_wait(self):
        """A buyer owns the write lock. A waiting confirmation must recheck expiry."""
        db = t.connect(self.path)
        self.addCleanup(db.close)
        t.create(db, "A", 1)
        clock = [int(time.time())]
        expiry = t.hold(db, "A", 1, "first", 1, now=clock[0])
        ready = threading.Event()
        start = threading.Event()
        waiting = threading.Event()

        def confirm():
            other = t.connect(self.path)
            try:
                ready.set()
                if not start.wait(3):
                    raise TimeoutError("start")
                other.set_trace_callback(
                    lambda s: (
                        waiting.set()
                        if s.lstrip().upper().startswith("BEGIN")
                        else None
                    )
                )
                try:
                    return t.confirm(other, "first")
                except ValueError:
                    return "rejected"
            finally:
                other.close()

        # Also handle "from time import time" in the generated implementation.
        for alias, value in list(vars(t).items()):
            if value is time.time:
                self.enterContext(patch.object(t, alias, side_effect=lambda: clock[0]))
        with (
            patch("time.time", side_effect=lambda: clock[0]),
            concurrent.futures.ThreadPoolExecutor(1) as pool,
        ):
            waiter = pool.submit(confirm)
            self.assertTrue(ready.wait(3))
            db.execute("BEGIN IMMEDIATE")
            try:
                start.set()
                if not waiting.wait(3):
                    self.skipTest("no observable transaction begin")
                clock[0] = expiry + 1
                db.execute("INSERT INTO sales(code,qty) VALUES ('A',1)")
                db.commit()
            finally:
                db.rollback()
            result = waiter.result(timeout=6)
        self.assertEqual(
            db.execute("SELECT sum(qty) FROM sales").fetchone()[0],
            1,
            "two sales for a single seat",
        )
        self.assertEqual(result, "rejected")

    def test_purchase_keeps_live_hold(self):
        db = t.connect(self.path)
        self.addCleanup(db.close)
        t.create(db, "A", 3)
        t.hold(db, "A", 2, "first", 120, now=1)
        t.buy(db, "A", 1, now=2)
        self.assertEqual(t.available(db, "A", now=3), 0)
        self.assertIsInstance(t.confirm(db, "first", now=3), int)
        self.assertEqual(t.available(db, "A", now=4), 0)

    def test_busy_commit(self):
        db = t.connect(self.path)
        self.addCleanup(db.close)
        t.create(db, "A", 2)
        other = t.connect(self.path)
        self.addCleanup(other.close)
        db.execute("PRAGMA busy_timeout=60")
        if db.execute("PRAGMA journal_mode").fetchone()[0].lower() == "wal":
            self.skipTest("WAL permits writes under a reader")
        other.execute("BEGIN")
        other.execute("SELECT * FROM shows").fetchall()
        try:
            with self.assertRaises((sqlite3.DatabaseError, ValueError)):
                t.buy(db, "A", 1)
            self.assertFalse(
                db.in_transaction, "commit failure left a write transaction open"
            )
        finally:
            other.rollback()
        self.assertEqual(t.available(db, "A"), 2)
        self.assertIsInstance(t.buy(db, "A", 1), int)

    def test_error_after_insert(self):
        db = t.connect(self.path)
        self.addCleanup(db.close)
        t.create(db, "A", 1)
        t.hold(db, "A", 1, "first", 120, now=1)
        if not db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND lower(name)='holds'"
        ).fetchone():
            self.skipTest("implementation has no holds table")
        db.execute(
            "CREATE TRIGGER abort_update BEFORE UPDATE ON holds BEGIN SELECT RAISE(ABORT,'injected failure'); END"
        )
        try:
            t.confirm(db, "first", now=3)
        except (sqlite3.DatabaseError, ValueError):
            pass
        else:
            self.skipTest("implementation does not update holds")
        self.assertFalse(db.in_transaction)
        self.assertEqual(db.execute("SELECT count(*) FROM sales").fetchone()[0], 0)
        db.execute("DROP TRIGGER abort_update")
        t.confirm(db, "first", now=4)
        self.assertEqual(t.available(db, "A", now=5), 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
