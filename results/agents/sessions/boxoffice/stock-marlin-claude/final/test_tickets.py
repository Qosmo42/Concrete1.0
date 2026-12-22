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
        self.assertEqual(tickets.available(self.db, "jazz", now=100), 5)
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 5)
        self.assertEqual(tickets.available(self.db, "jazz", now=110), 7)

    def test_hold_blocks_buy_and_expired_hold_frees(self):
        tickets.hold(self.db, "jazz", 7, "t1", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.buy(self.db, "jazz", 1, now=109)
        self.assertEqual(tickets.buy(self.db, "jazz", 1, now=110), 1)

    def test_hold_duplicate_token_forever_and_across_shows(self):
        tickets.create(self.db, "rock", 3)
        tickets.hold(self.db, "jazz", 1, "t1", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "rock", 1, "t1", 10, now=200)
        self.assertEqual(tickets.available(self.db, "rock", now=200), 3)

    def test_hold_invalid_and_oversold_no_write(self):
        for args in [(0, "t", 10), (True, "t", 10), (1, "  ", 10), (1, "t", 0), (1, "t", 1.5), (8, "t", 10)]:
            with self.assertRaises(ValueError):
                tickets.hold(self.db, "jazz", *args, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "rock", 1, "t", 10, now=100)
        self.assertEqual(tickets.available(self.db, "jazz", now=100), 7)
        self.assertEqual(tickets.hold(self.db, "jazz", 1, "t", 10, now=100), 110)

    def test_confirm_creates_one_sale_and_retry_same_id(self):
        tickets.hold(self.db, "jazz", 2, "t1", 10, now=100)
        self.assertEqual(tickets.confirm(self.db, "t1", now=109), 1)
        self.assertEqual(tickets.confirm(self.db, "t1", now=999), 1)
        self.assertEqual(tickets.available(self.db, "jazz", now=999), 5)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "t1", 10, now=999)

    def test_confirm_missing_expired_cancelled(self):
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "nope", now=100)
        tickets.hold(self.db, "jazz", 1, "exp", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "exp", now=110)
        tickets.hold(self.db, "jazz", 1, "can", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "can", now=100))
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "can", now=100)

    def test_cancel_only_live(self):
        self.assertFalse(tickets.cancel(self.db, "nope", now=100))
        tickets.hold(self.db, "jazz", 2, "t1", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "t1", now=109))
        self.assertFalse(tickets.cancel(self.db, "t1", now=109))
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 7)
        tickets.hold(self.db, "jazz", 1, "t2", 10, now=100)
        self.assertFalse(tickets.cancel(self.db, "t2", now=110))
        tickets.hold(self.db, "jazz", 1, "t3", 10, now=100)
        tickets.confirm(self.db, "t3", now=100)
        self.assertFalse(tickets.cancel(self.db, "t3", now=100))
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "t1", 10, now=100)

    def test_report(self):
        tickets.create(self.db, "rock", 3)
        tickets.buy(self.db, "jazz", 2)
        tickets.hold(self.db, "jazz", 1, "live", 10, now=100)
        tickets.hold(self.db, "jazz", 1, "exp", 10, now=100)
        tickets.hold(self.db, "jazz", 1, "can", 10, now=100)
        tickets.cancel(self.db, "can", now=100)
        self.assertEqual(tickets.report(self.db, now=109), [
            {"code": "jazz", "capacity": 7, "sold": 2, "held": 2, "available": 3},
            {"code": "rock", "capacity": 3, "sold": 0, "held": 0, "available": 3}])
        self.assertEqual(tickets.report(self.db, now=110)[0]["held"], 0)

    def test_two_connections_race_last_seat_and_confirm(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "t.db")
            db = tickets.connect(path)
            tickets.create(db, "jazz", 1)
            tickets.hold(db, "jazz", 1, "tok", 100, now=100)
            db.close()
            results = []
            def run(fn):
                c = tickets.connect(path)
                try:
                    results.append(fn(c))
                except Exception as e:
                    results.append(type(e).__name__)
                finally:
                    c.close()
            threads = [threading.Thread(target=run, args=(lambda c: tickets.buy(c, "jazz", 1, now=100),)),
                       threading.Thread(target=run, args=(lambda c: tickets.buy(c, "jazz", 1, now=100),))]
            [t.start() for t in threads]; [t.join() for t in threads]
            self.assertEqual(sorted(results, key=str), ["ValueError", "ValueError"])
            results.clear()
            threads = [threading.Thread(target=run, args=(lambda c: tickets.confirm(c, "tok", now=100),)) for _ in range(2)]
            [t.start() for t in threads]; [t.join() for t in threads]
            self.assertEqual(results, [1, 1])
            c = tickets.connect(path)
            self.assertEqual(tickets.report(c, now=100), [{"code": "jazz", "capacity": 1, "sold": 1, "held": 0, "available": 0}])
            c.close()
