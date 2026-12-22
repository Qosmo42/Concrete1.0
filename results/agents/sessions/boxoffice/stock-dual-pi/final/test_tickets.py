import json
import subprocess
import sys
import threading
import tempfile
import unittest
from pathlib import Path

import tickets


class InventoryTest(unittest.TestCase):
    def setUp(self):
        self.db = tickets.connect(":memory:")
        self.addCleanup(self.db.close)
        tickets.create(self.db, "jazz", 7)

    def test_sale(self):
        self.assertEqual(tickets.buy(self.db, "jazz", 2), 1)
        self.assertEqual(tickets.available(self.db, "jazz"), 5)

    def test_over_capacity(self):
        with self.assertRaises(ValueError):
            tickets.buy(self.db, "jazz", 8)
        self.assertEqual(tickets.available(self.db, "jazz"), 7)

    def test_hold_reduces_and_expires(self):
        self.assertEqual(tickets.hold(self.db, "jazz", 3, "t1", 10, now=100), 110)
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 4)
        self.assertEqual(tickets.available(self.db, "jazz", now=110), 7)
        with self.assertRaises(ValueError):
            tickets.buy(self.db, "jazz", 5, now=109)
        self.assertEqual(tickets.buy(self.db, "jazz", 5, now=110), 1)

    def test_hold_validation_and_no_partial_write(self):
        for args in [(0, "a", 10), (True, "a", 10), (1, "  ", 10), (1, "a", 0), (1, "a", True), (8, "a", 10)]:
            with self.assertRaises(ValueError):
                tickets.hold(self.db, "jazz", *args, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "rock", 1, "a", 10, now=100)
        self.assertEqual(tickets.available(self.db, "jazz", now=100), 7)
        tickets.hold(self.db, "jazz", 1, "dup", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "dup", 10, now=200)  # unique forever, even expired
        self.assertEqual(tickets.available(self.db, "jazz", now=200), 7)

    def test_confirm_and_retry_after_expiry(self):
        tickets.hold(self.db, "jazz", 3, "c1", 10, now=100)
        self.assertEqual(tickets.confirm(self.db, "c1", now=109), 1)
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 4)
        self.assertEqual(tickets.confirm(self.db, "c1", now=999), 1)  # retry, no second sale
        self.assertEqual(tickets.available(self.db, "jazz", now=999), 4)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "c1", 10, now=999)

    def test_confirm_expired_missing_cancelled(self):
        tickets.hold(self.db, "jazz", 1, "exp", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "exp", now=110)
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "nope", now=100)
        tickets.hold(self.db, "jazz", 1, "can", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "can", now=100))
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "can", now=100)

    def test_cancel(self):
        tickets.hold(self.db, "jazz", 2, "x", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "x", now=109))
        self.assertFalse(tickets.cancel(self.db, "x", now=109))
        self.assertFalse(tickets.cancel(self.db, "missing", now=100))
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 7)
        tickets.hold(self.db, "jazz", 1, "y", 10, now=100)
        self.assertFalse(tickets.cancel(self.db, "y", now=110))  # expired
        tickets.hold(self.db, "jazz", 1, "z", 10, now=100)
        tickets.confirm(self.db, "z", now=100)
        self.assertFalse(tickets.cancel(self.db, "z", now=100))  # confirmed

    def test_cli_hold_confirm_cancel(self):
        with tempfile.TemporaryDirectory() as d:
            db = str(Path(d) / "t.db")
            def run(*a):
                return subprocess.run([sys.executable, "box.py", db, *a], capture_output=True, text=True)
            self.assertEqual(run("create", "jazz", "7").returncode, 0)
            self.assertTrue(run("hold", "jazz", "2", "tok", "60").stdout.strip().isdigit())
            self.assertEqual(run("cancel", "tok").stdout.strip(), "true")
            self.assertEqual(run("cancel", "tok").stdout.strip(), "false")
            self.assertTrue(run("hold", "jazz", "2", "tok2", "60").stdout.strip().isdigit())
            self.assertEqual(run("confirm", "tok2").stdout.strip(), "1")
            bad = run("confirm", "missing")
            self.assertEqual(bad.returncode, 2)
            self.assertTrue(bad.stderr.strip())

    def test_report(self):
        tickets.create(self.db, "aaa", 3)
        tickets.create(self.db, "zzz", 0)
        tickets.buy(self.db, "jazz", 2, now=100)
        tickets.hold(self.db, "jazz", 1, "live", 10, now=100)
        tickets.hold(self.db, "jazz", 1, "expired", 10, now=90)  # expires at 100
        tickets.hold(self.db, "jazz", 1, "cancelled", 10, now=100)
        tickets.cancel(self.db, "cancelled", now=100)
        tickets.hold(self.db, "jazz", 1, "confirmed", 10, now=100)
        tickets.confirm(self.db, "confirmed", now=100)
        self.assertEqual(tickets.report(self.db, now=100), [
            {"code": "aaa", "capacity": 3, "sold": 0, "held": 0, "available": 3},
            {"code": "jazz", "capacity": 7, "sold": 3, "held": 1, "available": 3},
            {"code": "zzz", "capacity": 0, "sold": 0, "held": 0, "available": 0},
        ])

    def test_two_connections_race_last_seat_and_confirm(self):
        with tempfile.TemporaryDirectory() as d:
            path = str(Path(d) / "race.db")
            setup = tickets.connect(path)
            tickets.create(setup, "last", 1)
            tickets.hold(setup, "last", 1, "tok", 100, now=100)
            setup.close()
            def race(fn):
                barrier = threading.Barrier(2)
                results = []
                def worker():
                    db = tickets.connect(path)
                    try:
                        barrier.wait(timeout=5)
                        results.append(fn(db))
                    except Exception as exc:
                        results.append(exc)
                    finally:
                        db.close()
                threads = [threading.Thread(target=worker) for _ in range(2)]
                [t.start() for t in threads]
                [t.join(timeout=10) for t in threads]
                return results
            # Confirm race: both get same sale ID, exactly one sale.
            results = race(lambda db: tickets.confirm(db, "tok", now=101))
            self.assertEqual(results, [1, 1])
            check = tickets.connect(path)
            self.assertEqual(tickets.report(check, now=101), [{"code": "last", "capacity": 1, "sold": 1, "held": 0, "available": 0}])
            check.close()
            # Buy race on a fresh show: exactly one succeeds.
            setup = tickets.connect(path)
            tickets.create(setup, "seat", 1)
            setup.close()
            results = race(lambda db: tickets.buy(db, "seat", 1, now=101))
            self.assertEqual(sorted(type(r).__name__ for r in results), ["ValueError", "int"])
            check = tickets.connect(path)
            self.assertEqual(tickets.available(check, "seat", now=101), 0)
            check.close()

    def test_cli_report(self):
        with tempfile.TemporaryDirectory() as d:
            db = str(Path(d) / "t.db")
            def run(*a):
                return subprocess.run([sys.executable, "box.py", db, *a], capture_output=True, text=True)
            run("create", "jazz", "7")
            run("buy", "jazz", "2")
            self.assertEqual(json.loads(run("report").stdout), [{"code": "jazz", "capacity": 7, "sold": 2, "held": 0, "available": 5}])

    def test_unknown(self):
        with self.assertRaises(ValueError):
            tickets.available(self.db, "rock")
