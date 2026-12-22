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
        self.assertEqual(tickets.hold(self.db, "jazz", 3, "t1", 10, now=100), 110)
        self.assertEqual(tickets.available(self.db, "jazz", now=100), 4)
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 4)
        self.assertEqual(tickets.available(self.db, "jazz", now=110), 7)

    def test_hold_blocks_buy_and_expired_hold_frees(self):
        tickets.hold(self.db, "jazz", 7, "t1", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.buy(self.db, "jazz", 1, now=109)
        self.assertEqual(tickets.buy(self.db, "jazz", 1, now=110), 1)

    def test_hold_duplicate_token_forever_and_across_shows(self):
        tickets.create(self.db, "rock", 5)
        tickets.hold(self.db, "jazz", 1, "t1", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "rock", 1, "t1", 10, now=200)  # expired, still duplicate
        self.assertEqual(tickets.available(self.db, "rock", now=200), 5)

    def test_hold_invalid_and_oversold_no_partial_write(self):
        for args in [(0, "a", 10), (True, "a", 10), (1, "  ", 10), (1, "a", 0), (1, "a", 1.5), (8, "a", 10)]:
            with self.assertRaises(ValueError):
                tickets.hold(self.db, "jazz", *args, now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "rock", 1, "a", 10, now=100)
        self.assertEqual(tickets.available(self.db, "jazz", now=100), 7)
        # token "a" was never written, so it is reusable
        self.assertEqual(tickets.hold(self.db, "jazz", 1, "a", 10, now=100), 110)

    def test_confirm_creates_one_sale_and_retry_returns_same_id(self):
        tickets.hold(self.db, "jazz", 3, "t1", 10, now=100)
        self.assertEqual(tickets.confirm(self.db, "t1", now=109), 1)
        self.assertEqual(tickets.confirm(self.db, "t1", now=999), 1)  # retry after expiry
        self.assertEqual(tickets.available(self.db, "jazz", now=999), 4)

    def test_confirm_missing_cancelled_expired(self):
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "nope", now=100)
        tickets.hold(self.db, "jazz", 1, "c1", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "c1", now=100))
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "c1", now=100)
        tickets.hold(self.db, "jazz", 1, "e1", 10, now=100)
        with self.assertRaises(ValueError):
            tickets.confirm(self.db, "e1", now=110)  # at expiry, not live
        self.assertEqual(tickets.available(self.db, "jazz", now=110), 7)

    def test_cancel_only_live(self):
        self.assertFalse(tickets.cancel(self.db, "nope", now=100))
        tickets.hold(self.db, "jazz", 2, "t1", 10, now=100)
        self.assertTrue(tickets.cancel(self.db, "t1", now=109))
        self.assertFalse(tickets.cancel(self.db, "t1", now=109))
        self.assertEqual(tickets.available(self.db, "jazz", now=109), 7)
        tickets.hold(self.db, "jazz", 2, "t2", 10, now=100)
        self.assertFalse(tickets.cancel(self.db, "t2", now=110))  # expired
        tickets.hold(self.db, "jazz", 2, "t3", 10, now=100)
        tickets.confirm(self.db, "t3", now=100)
        self.assertFalse(tickets.cancel(self.db, "t3", now=100))

    def test_token_unique_after_confirm_and_cancel(self):
        tickets.hold(self.db, "jazz", 1, "t1", 10, now=100)
        tickets.confirm(self.db, "t1", now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "t1", 10, now=100)
        tickets.hold(self.db, "jazz", 1, "t2", 10, now=100)
        tickets.cancel(self.db, "t2", now=100)
        with self.assertRaises(ValueError):
            tickets.hold(self.db, "jazz", 1, "t2", 10, now=100)

    def test_report_includes_empty_and_excludes_inactive_holds(self):
        tickets.create(self.db, "rock", 5)
        tickets.buy(self.db, "jazz", 2)
        tickets.hold(self.db, "jazz", 3, "live", 10, now=100)
        tickets.hold(self.db, "jazz", 1, "expired", 10, now=100)
        tickets.hold(self.db, "jazz", 1, "cancelled", 10, now=100)
        tickets.cancel(self.db, "cancelled", now=100)
        self.assertEqual(tickets.report(self.db, now=110), [
            {"code": "jazz", "capacity": 7, "sold": 2, "held": 0, "available": 5},
            {"code": "rock", "capacity": 5, "sold": 0, "held": 0, "available": 5},
        ])
        self.assertEqual(tickets.report(self.db, now=100)[0]["held"], 4)

    def test_two_connections_race_last_seat_and_confirm(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "race.db")
            setup = tickets.connect(path)
            tickets.create(setup, "jazz", 1)
            tickets.hold(setup, "jazz", 1, "tok", 100, now=100)
            setup.close()

            def run(fn, results, key):
                try:
                    results[key] = ("ok", fn())
                except Exception as exc:  # noqa: BLE001 - record outcome
                    results[key] = ("err", type(exc).__name__)

            # Two connections race to confirm the same token.
            results = {}
            threads = []
            for key in ("a", "b"):
                def work(key=key):
                    db = tickets.connect(path)
                    try:
                        return tickets.confirm(db, "tok", now=101)
                    finally:
                        db.close()
                t = threading.Thread(target=run, args=(work, results, key))
                threads.append(t)
            for t in threads:
                t.start()
            for t in threads:
                t.join()
            self.assertEqual(results["a"], results["b"])
            self.assertEqual(results["a"][0], "ok")

            # Two connections race for the last seat (capacity 1, now sold).
            results = {}
            threads = []
            for key in ("a", "b"):
                def work(key=key):
                    db = tickets.connect(path)
                    try:
                        return tickets.buy(db, "jazz", 1, now=101)
                    finally:
                        db.close()
                t = threading.Thread(target=run, args=(work, results, key))
                threads.append(t)
            for t in threads:
                t.start()
            for t in threads:
                t.join()
            self.assertEqual(sorted(v[0] for v in results.values()), ["err", "err"])
            db = tickets.connect(path)
            self.addCleanup(db.close)
            self.assertEqual(tickets.report(db, now=101),
                             [{"code": "jazz", "capacity": 1, "sold": 1, "held": 0, "available": 0}])
