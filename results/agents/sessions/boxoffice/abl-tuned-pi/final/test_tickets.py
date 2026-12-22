import os
import tempfile
import threading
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

    def test_hold_reduces_availability_until_expiry(self):
        self.assertEqual(tickets.hold(self.db, "jazz", 2, "t1", 10, now=100), 110)
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 5)
        self.assertEqual(tickets.available(self.db, "jazz", now=110), 7)
        with self.assertRaises(ValueError):
            tickets.buy(self.db, "jazz", 6, now=109)
        self.assertEqual(tickets.buy(self.db, "jazz", 6, now=110), 1)

    def test_hold_validation_and_no_partial_writes(self):
        for args in [(0, "a", 10), (True, "a", 10), (1, "  ", 10), (1, "a", 0), (1, "a", 1.5)]:
            with self.assertRaises(ValueError):
                tickets.hold(self.db, "jazz", *args, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "rock", 1, "a", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 8, "a", 10, now=100)
        self.assertEqual(tickets.available(self.db, "jazz", now=100), 7)
        tickets.hold(self.db, "jazz", 1, "dup", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "dup", 10, now=200)  # unique forever, even expired
        self.assertEqual(tickets.available(self.db, "jazz", now=200), 7)

    def test_confirm_once_and_retry_after_expiry(self):
        tickets.hold(self.db, "jazz", 2, "c1", 10, now=100)
        self.assertEqual(tickets.confirm(self.db, "c1", now=109), 1)
        self.assertEqual(tickets.confirm(self.db, "c1", now=999), 1)
        self.assertEqual(tickets.available(self.db, "jazz", now=999), 5)
        self.assertFalse(tickets.cancel(self.db, "c1", now=999))
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "c1", 10, now=999)

    def test_confirm_missing_cancelled_expired(self):
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "nope", now=100)
        tickets.hold(self.db, "jazz", 1, "x1", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "x1", now=100))
        self.assertFalse(tickets.cancel(self.db, "x1", now=100))
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "x1", now=100)
        tickets.hold(self.db, "jazz", 1, "x2", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "x2", now=110)
        self.assertFalse(tickets.cancel(self.db, "x2", now=110))
        self.assertFalse(tickets.cancel(self.db, "nope", now=100))
        self.assertEqual(tickets.available(self.db, "jazz", now=110), 7)

    def test_report(self):
        tickets.create(self.db, "empty", 3)
        tickets.create(self.db, "aaa", 10)
        tickets.buy(self.db, "jazz", 2, now=100)
        tickets.hold(self.db, "jazz", 1, "live", 10, now=100)
        tickets.hold(self.db, "jazz", 1, "expired", 10, now=100)
        tickets.hold(self.db, "jazz", 1, "cancelled", 10, now=100)
        tickets.cancel(self.db, "cancelled", now=100)
        self.assertEqual(tickets.report(self.db, now=110), [
            {"code": "aaa", "capacity": 10, "sold": 0, "held": 0, "available": 10},
            {"code": "empty", "capacity": 3, "sold": 0, "held": 0, "available": 3},
            {"code": "jazz", "capacity": 7, "sold": 2, "held": 0, "available": 5},
        ])
        self.assertEqual(tickets.report(self.db, now=109)[2]["held"], 2)

    def test_two_connections_race_last_seat_and_confirm(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "t.db")
            db = tickets.connect(path)
            tickets.create(db, "jazz", 1)
            tickets.create(db, "rock", 1)
            tickets.hold(db, "jazz", 1, "tok", 100, now=100)
            db.close()
            results, errors = [], []
            def run(fn):
                c = tickets.connect(path)
                try:
                    results.append(fn(c))
                except ValueError as e:
                    errors.append(str(e))
                finally:
                    c.close()
            threads = [threading.Thread(target=run, args=(lambda c: tickets.confirm(c, "tok", now=101),)) for _ in range(2)]
            [t.start() for t in threads]; [t.join() for t in threads]
            self.assertEqual(results, [1, 1])
            self.assertEqual(errors, [])
            results, errors = [], []
            threads = [threading.Thread(target=run, args=(lambda c: tickets.buy(c, "rock", 1, now=101),)) for _ in range(2)]
            [t.start() for t in threads]; [t.join() for t in threads]
            self.assertEqual(len(results), 1)
            self.assertEqual(len(errors), 1)
            c = tickets.connect(path)
            self.assertEqual(tickets.available(c, "rock", now=101), 0)
            c.close()
