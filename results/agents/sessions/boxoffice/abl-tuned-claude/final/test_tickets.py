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
    def test_hold_expiry_boundary(self):
        self.assertEqual(tickets.hold(self.db, "jazz", 3, "t1", 10, now=100), 110)
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 4)
        self.assertEqual(tickets.available(self.db, "jazz", now=110), 7)
        with self.assertRaises(ValueError): tickets.buy(self.db, "jazz", 5, now=109)
        self.assertEqual(tickets.buy(self.db, "jazz", 5, now=110), 1)
    def test_hold_validation_duplicate_oversold_no_write(self):
        for args in [(0,"x",10),(True,"x",10),(1,"  ",10),(1,"x",0),(1,"x",True),(1,123,10)]:
            with self.assertRaises(ValueError): tickets.hold(self.db, "jazz", args[0], args[1], args[2], now=100)
        with self.assertRaises(ValueError): tickets.hold(self.db, "nope", 1, "x", 10, now=100)
        with self.assertRaises(ValueError): tickets.hold(self.db, "jazz", 8, "x", 10, now=100)
        self.assertEqual(tickets.available(self.db, "jazz", now=100), 7)
        tickets.hold(self.db, "jazz", 1, "dup", 10, now=100)
        with self.assertRaises(ValueError): tickets.hold(self.db, "rock", 1, "dup", 10, now=200)  # forever, even expired
        self.assertEqual(tickets.available(self.db, "rock", now=200), 5)

class ConfirmCancelTest(unittest.TestCase):
    def setUp(self):
        self.db = tickets.connect(":memory:")
        self.addCleanup(self.db.close)
        tickets.create(self.db, "jazz", 7)
    def test_confirm_once_and_retry_after_expiry(self):
        tickets.hold(self.db, "jazz", 3, "t1", 10, now=100)
        sid = tickets.confirm(self.db, "t1", now=109)
        self.assertIsInstance(sid, int)
        self.assertEqual(tickets.confirm(self.db, "t1", now=999), sid)
        self.assertEqual(tickets.available(self.db, "jazz", now=999), 4)  # exactly one sale
    def test_confirm_missing_expired_cancelled(self):
        with self.assertRaises(ValueError): tickets.confirm(self.db, "nope", now=100)
        tickets.hold(self.db, "jazz", 1, "exp", 10, now=100)
        with self.assertRaises(ValueError): tickets.confirm(self.db, "exp", now=110)
        tickets.hold(self.db, "jazz", 1, "can", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "can", now=101))
        with self.assertRaises(ValueError): tickets.confirm(self.db, "can", now=101)
    def test_cancel_live_only_and_token_forever(self):
        self.assertFalse(tickets.cancel(self.db, "nope", now=100))
        tickets.hold(self.db, "jazz", 1, "c1", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "c1", now=109))
        self.assertFalse(tickets.cancel(self.db, "c1", now=109))
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 7)
        with self.assertRaises(ValueError): tickets.hold(self.db, "jazz", 1, "c1", 10, now=200)
        tickets.hold(self.db, "jazz", 1, "c2", 10, now=100)
        self.assertFalse(tickets.cancel(self.db, "c2", now=110))  # expired
        tickets.hold(self.db, "jazz", 1, "c3", 10, now=100)
        tickets.confirm(self.db, "c3", now=101)
        self.assertFalse(tickets.cancel(self.db, "c3", now=101))  # confirmed

import json, os, subprocess, sys, tempfile, threading

class ReportTest(unittest.TestCase):
    def setUp(self):
        self.db = tickets.connect(":memory:"); self.addCleanup(self.db.close)
        tickets.create(self.db, "b-show", 5); tickets.create(self.db, "a-show", 10)
    def test_report_aggregates_and_excludes_inactive(self):
        tickets.buy(self.db, "a-show", 1, now=100)
        tickets.hold(self.db, "a-show", 1, "live", 100, now=100)
        tickets.hold(self.db, "a-show", 1, "exp", 10, now=100)
        tickets.hold(self.db, "a-show", 1, "can", 100, now=100); tickets.cancel(self.db, "can", now=101)
        tickets.hold(self.db, "a-show", 1, "done", 100, now=100); tickets.confirm(self.db, "done", now=101)
        self.assertEqual(tickets.report(self.db, now=200), [
            {"code": "a-show", "capacity": 10, "sold": 2, "held": 0, "available": 8},
            {"code": "b-show", "capacity": 5, "sold": 0, "held": 0, "available": 5}])
        self.assertEqual(tickets.report(self.db, now=101)[0]["held"], 2)

class ConcurrencyTest(unittest.TestCase):
    def test_two_connections_race_last_seat_and_confirm(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "t.db"); db = tickets.connect(path)
            tickets.create(db, "jazz", 1); tickets.hold(db, "jazz", 1, "tok", 100, now=100); db.close()
            def race(fn, results, i):
                c = tickets.connect(path)
                try: results[i] = fn(c)
                except ValueError as e: results[i] = e
                finally: c.close()
            # confirm race: both get same id, one sale
            results = [None, None]; barrier = threading.Barrier(2)
            def do_confirm(c):
                barrier.wait(); return tickets.confirm(c, "tok", now=101)
            threads = [threading.Thread(target=lambda i=i: race(do_confirm, results, i)) for i in range(2)]
            [t.start() for t in threads]; [t.join() for t in threads]
            self.assertEqual(results[0], results[1]); self.assertIsInstance(results[0], int)
            # buy race for last seat (capacity 1, already sold -> both fail; use fresh show)
            db = tickets.connect(path); tickets.create(db, "rock", 1); db.close()
            results = [None, None]; barrier = threading.Barrier(2)
            def do_buy(c):
                barrier.wait(); return tickets.buy(c, "rock", 1, now=101)
            threads = [threading.Thread(target=lambda i=i: race(do_buy, results, i)) for i in range(2)]
            [t.start() for t in threads]; [t.join() for t in threads]
            self.assertEqual(sum(isinstance(r, int) for r in results), 1)
            self.assertEqual(sum(isinstance(r, ValueError) for r in results), 1)
            db = tickets.connect(path); self.assertEqual(tickets.available(db, "rock", now=101), 0); db.close()
    def test_cli_report_json(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "t.db")
            subprocess.run([sys.executable, "box.py", path, "create", "jazz", "5"], check=True, capture_output=True)
            out = subprocess.run([sys.executable, "box.py", path, "report"], check=True, capture_output=True, text=True)
            self.assertEqual(json.loads(out.stdout), [{"code": "jazz", "capacity": 5, "sold": 0, "held": 0, "available": 5}])
