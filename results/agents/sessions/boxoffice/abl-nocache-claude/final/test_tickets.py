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
        self.assertEqual(tickets.hold(self.db, "jazz", 2, "t1", 60, now=1000), 1060)
        self.assertEqual(tickets.available(self.db, "jazz", now=1059), 5)
        self.assertEqual(tickets.available(self.db, "jazz", now=1060), 7)
        with self.assertRaises(ValueError):
            tickets.buy(self.db, "jazz", 6, now=1059)
        self.assertEqual(tickets.buy(self.db, "jazz", 6, now=1060), 1)

    def test_hold_duplicate_forever_and_no_partial_write(self):
        tickets.hold(self.db, "jazz", 1, "t1", 10, now=1000)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "t1", 10, now=2000)  # expired, still duplicate
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 99, "t2", 10, now=1000)
        self.assertEqual(tickets.available(self.db, "jazz", now=1000), 6)
        self.assertEqual(tickets.hold(self.db, "jazz", 1, "t2", 10, now=1000), 1010)

    def test_confirm_once_and_retry_after_expiry(self):
        tickets.hold(self.db, "jazz", 2, "t1", 60, now=1000)
        self.assertEqual(tickets.confirm(self.db, "t1", now=1059), 1)
        self.assertEqual(tickets.confirm(self.db, "t1", now=9999), 1)
        self.assertEqual(tickets.available(self.db, "jazz", now=9999), 5)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "t1", 10, now=9999)

    def test_confirm_missing_expired_cancelled(self):
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "nope", now=1000)
        tickets.hold(self.db, "jazz", 1, "exp", 10, now=1000)
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "exp", now=1010)
        tickets.hold(self.db, "jazz", 1, "can", 60, now=1000)
        self.assertTrue(tickets.cancel(self.db, "can", now=1000))
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "can", now=1000)

    def test_cancel_live_only(self):
        self.assertFalse(tickets.cancel(self.db, "nope", now=1000))
        tickets.hold(self.db, "jazz", 2, "t1", 60, now=1000)
        self.assertTrue(tickets.cancel(self.db, "t1", now=1059))
        self.assertFalse(tickets.cancel(self.db, "t1", now=1059))
        self.assertEqual(tickets.available(self.db, "jazz", now=1059), 7)
        tickets.hold(self.db, "jazz", 1, "t2", 10, now=1000)
        self.assertFalse(tickets.cancel(self.db, "t2", now=1010))
        tickets.hold(self.db, "jazz", 1, "t3", 60, now=1000)
        tickets.confirm(self.db, "t3", now=1000)
        self.assertFalse(tickets.cancel(self.db, "t3", now=1000))

    def test_report(self):
        tickets.create(self.db, "empty", 3)
        tickets.create(self.db, "rock", 10)
        tickets.buy(self.db, "jazz", 2, now=1000)
        tickets.hold(self.db, "jazz", 1, "live", 60, now=1000)
        tickets.hold(self.db, "jazz", 1, "expired", 10, now=1000)
        tickets.hold(self.db, "jazz", 1, "cancelled", 60, now=1000)
        tickets.cancel(self.db, "cancelled", now=1000)
        tickets.hold(self.db, "jazz", 1, "confirmed", 60, now=1000)
        tickets.confirm(self.db, "confirmed", now=1000)
        self.assertEqual(tickets.report(self.db, now=1010), [
            {"code": "empty", "capacity": 3, "sold": 0, "held": 0, "available": 3},
            {"code": "jazz", "capacity": 7, "sold": 3, "held": 1, "available": 3},
            {"code": "rock", "capacity": 10, "sold": 0, "held": 0, "available": 10},
        ])

    def test_two_connections_race_last_seat_and_confirm(self):
        with tempfile.TemporaryDirectory() as d:
            path = d + "/race.db"
            db0 = tickets.connect(path)
            tickets.create(db0, "jazz", 1)
            tickets.hold(db0, "jazz", 1, "tok", 60, now=1000)
            db0.close()
            results, errors = [], []
            def run(fn):
                db = tickets.connect(path)
                try:
                    results.append(fn(db))
                except ValueError as exc:
                    errors.append(str(exc))
                finally:
                    db.close()
            threads = [threading.Thread(target=run, args=(lambda db: tickets.confirm(db, "tok", now=1000),)) for _ in range(2)]
            threads += [threading.Thread(target=run, args=(lambda db: tickets.buy(db, "jazz", 1, now=1000),)) for _ in range(2)]
            for t in threads: t.start()
            for t in threads: t.join()
            self.assertEqual(sorted(results), [1, 1])  # both confirms, same sale; buys sold out
            self.assertEqual(errors, ["sold out", "sold out"])
            db = tickets.connect(path)
            self.addCleanup(db.close)
            self.assertEqual(tickets.report(db, now=1000),
                             [{"code": "jazz", "capacity": 1, "sold": 1, "held": 0, "available": 0}])

    def test_hold_validation(self):
        for args in [(True, "t", 10), (0, "t", 10), (1.0, "t", 10), (1, "t", 0), (1, "t", True), (1, "  ", 10), (1, 1, 10)]:
            with self.assertRaises(ValueError, msg=str(args)):
                tickets.hold(self.db, "jazz", args[0], args[1], args[2], now=1000)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "rock", 1, "t", 10, now=1000)
        self.assertEqual(tickets.available(self.db, "jazz", now=1000), 7)
