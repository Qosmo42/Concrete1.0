import unittest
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

    def test_unknown(self):
        with self.assertRaises(ValueError):
            tickets.available(self.db, "rock")

class HoldTest(unittest.TestCase):
    def setUp(self):
        self.db = tickets.connect(":memory:")
        self.addCleanup(self.db.close)
        tickets.create(self.db, "jazz", 7)
        tickets.create(self.db, "rock", 5)

    def test_hold_reduces_and_expires_exclusively(self):
        self.assertEqual(tickets.hold(self.db, "jazz", 3, "t1", 10, now=100), 110)
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 4)
        self.assertEqual(tickets.available(self.db, "jazz", now=110), 7)
        self.assertEqual(tickets.buy(self.db, "jazz", 5, now=110), 1)

    def test_hold_blocks_buy_and_no_partial_write(self):
        tickets.hold(self.db, "jazz", 5, "t1", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.buy(self.db, "jazz", 3, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 3, "t2", 10, now=100)
        self.assertEqual(tickets.available(self.db, "jazz", now=100), 2)
        self.assertEqual(tickets.hold(self.db, "jazz", 2, "t2", 10, now=100), 110)

    def test_duplicate_token_forever_across_shows(self):
        tickets.hold(self.db, "jazz", 1, "t1", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "rock", 1, "t1", 10, now=200)

    def test_invalid_and_unknown(self):
        for args in [(0, "t", 10), (True, "t", 10), (1.0, "t", 10), (1, "t", 0), (1, "t", True), (1, "  ", 10), (1, 1, 10)]:
            with self.assertRaises(ValueError, msg=str(args)):
                tickets.hold(self.db, "jazz", *args, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "nope", 1, "t", 10, now=100)
        self.assertEqual(tickets.available(self.db, "jazz", now=100), 7)

class ConfirmCancelTest(unittest.TestCase):
    def setUp(self):
        self.db = tickets.connect(":memory:")
        self.addCleanup(self.db.close)
        tickets.create(self.db, "jazz", 7)

    def test_confirm_once_and_retry_after_expiry(self):
        tickets.hold(self.db, "jazz", 2, "t1", 10, now=100)
        self.assertEqual(tickets.confirm(self.db, "t1", now=109), 1)
        self.assertEqual(tickets.confirm(self.db, "t1", now=999), 1)
        self.assertEqual(tickets.available(self.db, "jazz", now=999), 5)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "t1", 10, now=999)

    def test_confirm_missing_cancelled_expired(self):
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "nope", now=100)
        tickets.hold(self.db, "jazz", 1, "t1", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "t1", now=100))
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "t1", now=100)
        tickets.hold(self.db, "jazz", 1, "t2", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "t2", now=110)

    def test_cancel_only_live(self):
        self.assertFalse(tickets.cancel(self.db, "nope", now=100))
        tickets.hold(self.db, "jazz", 1, "t1", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "t1", now=109))
        self.assertFalse(tickets.cancel(self.db, "t1", now=109))
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 7)
        tickets.hold(self.db, "jazz", 1, "t2", 10, now=100)
        self.assertFalse(tickets.cancel(self.db, "t2", now=110))
        tickets.hold(self.db, "jazz", 1, "t3", 10, now=100)
        tickets.confirm(self.db, "t3", now=100)
        self.assertFalse(tickets.cancel(self.db, "t3", now=100))

import json, os, subprocess, sys, tempfile, threading

class ReportTest(unittest.TestCase):
    def setUp(self):
        self.db = tickets.connect(":memory:")
        self.addCleanup(self.db.close)
        tickets.create(self.db, "rock", 5)
        tickets.create(self.db, "jazz", 7)
        tickets.create(self.db, "empty", 3)

    def test_report_order_empty_and_active_only(self):
        tickets.buy(self.db, "jazz", 2, now=100)
        tickets.hold(self.db, "jazz", 2, "live", 10, now=100)
        tickets.hold(self.db, "jazz", 1, "expired", 10, now=100)
        tickets.hold(self.db, "jazz", 1, "cancelled", 10, now=100)
        tickets.cancel(self.db, "cancelled", now=100)
        tickets.hold(self.db, "jazz", 1, "confirmed", 10, now=100)
        tickets.confirm(self.db, "confirmed", now=100)
        self.assertEqual(tickets.report(self.db, now=110), [
            {"code": "empty", "capacity": 3, "sold": 0, "held": 0, "available": 3},
            {"code": "jazz", "capacity": 7, "sold": 3, "held": 0, "available": 4},
            {"code": "rock", "capacity": 5, "sold": 0, "held": 0, "available": 5},
        ])
        self.assertEqual(tickets.report(self.db, now=109)[1],
                         {"code": "jazz", "capacity": 7, "sold": 3, "held": 3, "available": 1})

    def test_cli_report_json(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "x.db")
            subprocess.run([sys.executable, "box.py", path, "create", "jazz", "5"], check=True, capture_output=True)
            out = subprocess.run([sys.executable, "box.py", path, "report"], check=True, capture_output=True, text=True)
            self.assertEqual(json.loads(out.stdout), [{"code": "jazz", "capacity": 5, "sold": 0, "held": 0, "available": 5}])

class TwoConnectionTest(unittest.TestCase):
    def test_race_last_seat_and_confirm(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "race.db")
            setup = tickets.connect(path); tickets.create(setup, "jazz", 1); setup.close()
            # hold via one connection, then race confirms; race buys on a fresh show
            db0 = tickets.connect(path); tickets.create(db0, "race", 1); db0.close()
            db0 = tickets.connect(path); tickets.hold(db0, "race", 1, "tok", 100, now=100); db0.close()
            barrier = threading.Barrier(2); results = []
            def confirm():
                db = tickets.connect(path); barrier.wait()
                try: results.append(("ok", tickets.confirm(db, "tok", now=101)))
                except Exception as e: results.append(("err", type(e).__name__))
                finally: db.close()
            threads = [threading.Thread(target=confirm) for _ in range(2)]
            [t.start() for t in threads]; [t.join() for t in threads]
            self.assertEqual(sorted(results), [("ok", 1), ("ok", 1)])
            # last-seat buy race on jazz (capacity 1)
            barrier = threading.Barrier(2); results = []
            def buy():
                db = tickets.connect(path); barrier.wait()
                try: results.append(("ok", tickets.buy(db, "jazz", 1, now=101)))
                except ValueError: results.append(("err", "ValueError"))
                finally: db.close()
            threads = [threading.Thread(target=buy) for _ in range(2)]
            [t.start() for t in threads]; [t.join() for t in threads]
            self.assertEqual(sorted(results), [("err", "ValueError"), ("ok", 2)])
            db = tickets.connect(path)
            self.assertEqual(tickets.available(db, "jazz", now=101), 0)
            self.assertEqual(tickets.available(db, "race", now=101), 0)
            db.close()
