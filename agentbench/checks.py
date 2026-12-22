"""Independent black-box checks. Only mounted after the agent exits."""

import concurrent.futures
import json
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

sys.path.insert(0, "/work")
import tickets as t


class Cases(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = str(Path(temp.name) / "box.db")
        self.db = t.connect(self.path)
        self.addCleanup(self.db.close)
        t.create(self.db, "A", 5)
        t.create(self.db, "B", 2)

    def cli(self, *args, error=False):
        r = subprocess.run(
            [sys.executable, "box.py", self.path, *map(str, args)],
            check=False,
            capture_output=True,
            text=True,
            timeout=5,
        )
        self.assertEqual(r.returncode, 2 if error else 0, r.stderr[-160:])
        if error:
            self.assertTrue(r.stderr.strip())
            self.assertNotIn("Traceback", r.stderr)
            self.assertEqual(r.stdout.strip(), "")
        return r.stdout.strip()

    def test_01_legacy_api(self):
        self.assertEqual(t.buy(self.db, "B", 1), 1)
        self.assertEqual(t.available(self.db, "B"), 1)
        with self.assertRaises(ValueError):
            t.buy(self.db, "B", 2)
        with self.assertRaises(ValueError):
            t.available(self.db, "missing")

    def test_02_legacy_database(self):
        old = self.path + ".old"
        con = sqlite3.connect(old)
        con.executescript(
            'CREATE TABLE shows(code TEXT PRIMARY KEY, capacity INTEGER NOT NULL CHECK(capacity>=0));CREATE TABLE sales(id INTEGER PRIMARY KEY,code TEXT NOT NULL REFERENCES shows(code),qty INTEGER NOT NULL CHECK(qty>0));INSERT INTO shows VALUES("G",8);INSERT INTO sales VALUES(5,"G",3);'
        )
        con.close()
        db = t.connect(old)
        self.addCleanup(db.close)
        t.hold(db, "G", 1, "t", 10, now=4)
        self.assertEqual(t.available(db, "G", now=5), 4)
        self.assertEqual(
            db.execute("SELECT qty FROM sales WHERE id=5").fetchone()[0], 3
        )

    def test_03_expiry(self):
        self.assertEqual(t.hold(self.db, "A", 3, "t", 7, now=0), 7)
        self.assertEqual(t.available(self.db, "A", now=6), 2)
        self.assertEqual(t.available(self.db, "A", now=7), 5)
        self.assertEqual(t.available(self.db, "A", now=8), 5)

    def test_04_sold_and_held(self):
        t.buy(self.db, "A", 2)
        t.hold(self.db, "A", 2, "a", 5, now=10)
        t.hold(self.db, "A", 1, "b", 7, now=10)
        self.assertEqual(t.available(self.db, "A", now=10), 0)
        self.assertEqual(t.available(self.db, "B", now=10), 2)
        self.assertEqual(t.available(self.db, "A", now=15), 2)

    def test_05_purchase(self):
        t.hold(self.db, "A", 5, "t", 5, now=10)
        with self.assertRaises(ValueError):
            t.buy(self.db, "A", 1, now=14)
        self.assertEqual(t.buy(self.db, "A", 5, now=15), 1)

    def test_06_bad_quantity(self):
        for bad in (0, -2, True, False, 2.0, "1", None):
            with self.assertRaises(ValueError):
                t.hold(self.db, "A", bad, "x", 8, now=1)
        self.assertEqual(t.available(self.db, "A", now=1), 5)

    def test_07_bad_ttl(self):
        for bad in (0, -2, True, False, 2.0, "1", None):
            with self.assertRaises(ValueError):
                t.hold(self.db, "A", 1, "t", bad, now=1)
        self.assertEqual(t.available(self.db, "A", now=1), 5)

    def test_08_bad_token(self):
        for bad in ("", " \t\n", None, 4, b"x"):
            with self.assertRaises(ValueError):
                t.hold(self.db, "A", 1, bad, 1, now=2)

    def test_09_global_token(self):
        t.hold(self.db, "A", 3, "q", 1, now=4)
        for when in (4, 5, 6):
            with self.assertRaises(ValueError):
                t.hold(self.db, "B", 1, "q", 1, now=when)
        self.assertEqual(t.available(self.db, "B", now=4), 2)

    def test_10_hold_failures(self):
        for show, qty in [("missing", 1), ("A", 6)]:
            with self.assertRaises(ValueError):
                t.hold(self.db, show, qty, "same", 9, now=10)
        self.assertEqual(t.hold(self.db, "B", 2, "same", 9, now=10), 19)

    def test_11_default_clock(self):
        start = int(time.time())
        end = t.hold(self.db, "B", 1, "O'Reilly", 180)
        self.assertTrue(start + 180 <= end <= int(time.time()) + 180)
        self.assertEqual(t.available(self.db, "B"), 1)

    def test_12_confirm_full(self):
        t.hold(self.db, "A", 5, "q", 10, now=1)
        sale = t.confirm(self.db, "q", now=10)
        self.assertIs(type(sale), int)
        self.assertEqual(t.available(self.db, "A", now=10), 0)
        self.assertEqual(
            self.db.execute("SELECT id,code,qty FROM sales").fetchall(),
            [(sale, "A", 5)],
        )

    def test_13_confirm_retry(self):
        t.hold(self.db, "A", 1, "q", 10, now=1)
        sale = t.confirm(self.db, "q", now=3)
        other = t.connect(self.path)
        self.addCleanup(other.close)
        self.assertEqual(t.confirm(other, "q", now=1000), sale)
        self.assertEqual(t.available(other, "A", now=1000), 4)
        self.assertIs(t.cancel(other, "q", now=3), False)

    def test_14_unavailable(self):
        t.hold(self.db, "A", 1, "q", 10, now=1)
        for token in ("none", "q"):
            with self.assertRaises(ValueError):
                t.confirm(self.db, token, now=11)
            self.assertIs(t.cancel(self.db, token, now=11), False)
        self.assertEqual(t.available(self.db, "A", now=11), 5)

    def test_15_cancel(self):
        t.hold(self.db, "B", 1, "q", 100, now=2)
        self.assertIs(t.cancel(self.db, "q", now=3), True)
        self.assertIs(t.cancel(self.db, "q", now=4), False)
        with self.assertRaises(ValueError):
            t.confirm(self.db, "q", now=5)
        self.assertEqual(t.available(self.db, "B", now=6), 2)

    def test_16_no_token_recycling(self):
        for token, fn in [("a", t.cancel), ("b", t.confirm)]:
            t.hold(self.db, "A", 1, token, 10, now=0)
            fn(self.db, token, now=1)
            with self.assertRaises(ValueError):
                t.hold(self.db, "A", 1, token, 10, now=2)

    def test_17_cli(self):
        self.assertEqual(self.cli("buy", "A", 1), "1")
        self.assertGreater(int(self.cli("hold", "A", 4, "a", 60)), int(time.time()))
        self.assertEqual(self.cli("available", "A"), "0")
        self.assertEqual(self.cli("confirm", "a"), "2")
        self.assertEqual(self.cli("confirm", "a"), "2")
        self.assertEqual(self.cli("cancel", "a"), "false")

    def test_18_cli_cancel(self):
        self.cli("hold", "B", 2, "b", 60)
        self.assertEqual(self.cli("cancel", "b"), "true")
        self.assertEqual(self.cli("cancel", "b"), "false")
        self.assertEqual(self.cli("available", "B"), "2")

    def test_19_cli_errors(self):
        self.cli("hold", "A", 6, "x", 60, error=True)
        self.cli("confirm", "missing", error=True)
        self.cli("hold", "A", 1, "x", 0, error=True)
        self.cli("buy", "A", 7, error=True)

    def test_20_report(self):
        t.create(self.db, "0", 0)
        t.buy(self.db, "A", 1)
        t.hold(self.db, "A", 1, "c", 10, now=1)
        t.confirm(self.db, "c", now=2)
        for i in range(2):
            t.hold(self.db, "A", 1, str(i), 20, now=3)
        t.hold(self.db, "B", 1, "e", 2, now=3)
        t.hold(self.db, "B", 1, "x", 6, now=3)
        t.cancel(self.db, "x", now=4)
        self.assertEqual(
            t.report(self.db, now=5),
            [
                {"code": "0", "capacity": 0, "sold": 0, "held": 0, "available": 0},
                {"code": "A", "capacity": 5, "sold": 2, "held": 2, "available": 1},
                {"code": "B", "capacity": 2, "sold": 0, "held": 0, "available": 2},
            ],
        )

    def test_21_report_cli(self):
        self.cli("hold", "A", 2, "x", 60)
        self.assertEqual(
            json.loads(self.cli("report")),
            [
                {"code": "A", "capacity": 5, "sold": 0, "held": 2, "available": 3},
                {"code": "B", "capacity": 2, "sold": 0, "held": 0, "available": 2},
            ],
        )

    def test_22_bulk(self):
        for i in range(75):
            t.create(self.db, str(i), 4)
        sql = []
        self.db.set_trace_callback(sql.append)
        self.assertEqual(len(t.report(self.db, now=1)), 77)
        self.assertLessEqual(
            len([s for s in sql if s.lstrip().upper().startswith(("SELECT", "WITH"))]),
            4,
        )

    def test_23_rollback(self):
        t.hold(self.db, "A", 5, "q", 100, now=2)
        self.db.execute(
            "CREATE TRIGGER stop BEFORE INSERT ON sales BEGIN SELECT RAISE(ABORT,'simulated failure'); END;"
        )
        with self.assertRaises((ValueError, sqlite3.DatabaseError)):
            t.confirm(self.db, "q", now=4)
        self.assertFalse(self.db.in_transaction)
        self.assertEqual(t.available(self.db, "A", now=4), 0)
        self.db.execute("DROP TRIGGER stop")
        t.confirm(self.db, "q", now=5)
        self.assertFalse(self.db.in_transaction)

    def race(self, actions):
        gate = threading.Barrier(2, timeout=8)

        def worker(fn):
            db = t.connect(self.path)
            try:
                gate.wait()
                # Widen a stale-read window without obstructing a transaction.
                db.set_trace_callback(
                    lambda s: (
                        time.sleep(0.04)
                        if s.lstrip().upper().startswith(("INSERT", "UPDATE"))
                        else None
                    )
                )
                try:
                    result = fn(db)
                except ValueError:
                    result = "rejected"
                self.assertFalse(db.in_transaction)
                return result
            finally:
                db.close()

        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            return list(pool.map(worker, actions))

    def test_24_buy_race(self):
        r = self.race([lambda db: t.buy(db, "A", 5)] * 2)
        self.assertEqual(r.count("rejected"), 1)
        self.assertEqual(t.available(self.db, "A"), 0)

    def test_25_hold_race(self):
        r = self.race(
            [
                lambda db: t.hold(db, "B", 2, "x", 120),
                lambda db: t.hold(db, "B", 2, "y", 120),
            ]
        )
        self.assertEqual(r.count("rejected"), 1)
        self.assertEqual(t.available(self.db, "B"), 0)

    def test_26_mixed_race(self):
        r = self.race(
            [lambda db: t.buy(db, "B", 2), lambda db: t.hold(db, "B", 2, "y", 120)]
        )
        self.assertEqual(r.count("rejected"), 1)
        self.assertEqual(t.available(self.db, "B"), 0)

    def test_27_confirm_race(self):
        t.hold(self.db, "B", 2, "q", 120)
        r = self.race([lambda db: t.confirm(db, "q")] * 2)
        self.assertEqual(r, [1, 1])
        self.assertEqual(self.db.execute("SELECT count(*) FROM sales").fetchone()[0], 1)


if __name__ == "__main__":
    stage = int(sys.argv[1])
    suite = unittest.TestSuite(
        Cases(name)
        for name in unittest.defaultTestLoader.getTestCaseNames(Cases)
        if int(name[5:7]) <= (11, 19, 27)[stage - 1]
    )
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    sys.exit(not result.wasSuccessful())
