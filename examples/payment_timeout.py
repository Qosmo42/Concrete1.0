"""Offline exercise for Ada's single fee-free NGN payment. Amounts are whole naira."""
from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest


def reserve(db, reference, amount):
    """Record a synthetic pre-authorized instruction in one wallet's journal."""
    with db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute(
            "SELECT amount FROM payment WHERE ref = ?", (reference,)
        ).fetchone()
        if existing:
            if existing[0] != amount:
                raise ValueError("reference already belongs to a different amount")
            return
        _, available = balances(db)
        if amount <= 0 or amount > available:
            raise ValueError("amount outside available funds")
        db.execute("INSERT INTO payment VALUES (?, ?, 'held')", (reference, amount))


def balances(db):
    debit, held = db.execute("""
        SELECT COALESCE(SUM(CASE WHEN state = 'paid' THEN amount END), 0),
               COALESCE(SUM(CASE WHEN state = 'held' THEN amount END), 0)
        FROM payment
    """).fetchone()
    posted = 4000 - debit
    return posted, posted - held


def submit_to_demo_provider(reference, amount, report):
    """This local provider records settlement before the reply is lost."""
    if reference in report:
        if report[reference] != (amount, "paid"):
            raise ValueError("provider reference conflict")
        return
    report[reference] = (amount, "paid")
    raise TimeoutError("synthetic reply lost after settlement")


def reconcile(db, reference, report):
    """The fixture's independent provider map holds final outcomes by reference."""
    outcome = report.get(reference)
    if outcome is None:
        return "needs review"
    amount, state = outcome
    with db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT amount, state FROM payment WHERE ref = ?", (reference,)
        ).fetchone()
        if not row or row[0] != amount or state not in {"paid", "failed"}:
            return "needs review"
        if row[1] == state:
            return state
        if row[1] != "held":
            return "needs review"
        db.execute("UPDATE payment SET state = ? WHERE ref = ?", (state, reference))
        return state


class PaymentTimeoutExercise(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "wallet.db"
        with closing(sqlite3.connect(self.path)) as db:
            db.execute("CREATE TABLE payment (ref TEXT PRIMARY KEY, amount INTEGER, state TEXT)")
            reserve(db, "ada-supplier", 2500)
            self.assertEqual(balances(db), (4000, 1500))

    def test_settlement_survives_lost_reply_restart_and_duplicate_confirmation(self):
        report = {}
        with self.assertRaises(TimeoutError):
            submit_to_demo_provider("ada-supplier", 2500, report)
        with closing(sqlite3.connect(self.path)) as restarted:
            reserve(restarted, "ada-supplier", 2500)
            self.assertEqual(report, {"ada-supplier": (2500, "paid")})
            for _ in range(2):
                self.assertEqual(reconcile(restarted, "ada-supplier", report), "paid")
            self.assertEqual(balances(restarted), (1500, 1500))
            self.assertEqual(restarted.execute("SELECT count(*) FROM payment").fetchone(), (1,))

    def test_final_failure_releases_only_once(self):
        # In this case the provider confirms final failure and dispatch is closed.
        with closing(sqlite3.connect(self.path)) as db:
            for _ in range(2):
                self.assertEqual(reconcile(db, "ada-supplier", {"ada-supplier": (2500, "failed")}), "failed")
            self.assertEqual(balances(db), (4000, 4000))

    def test_missing_or_mismatched_evidence_keeps_hold(self):
        with closing(sqlite3.connect(self.path)) as db:
            for report in ({}, {"other": (2500, "paid")}, {"ada-supplier": (3000, "paid")}):
                self.assertEqual(reconcile(db, "ada-supplier", report), "needs review")
                self.assertEqual(balances(db), (4000, 1500))

    def test_conflicting_final_report_preserves_posted_balance(self):
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(reconcile(db, "ada-supplier", {"ada-supplier": (2500, "paid")}), "paid")
            self.assertEqual(reconcile(db, "ada-supplier", {"ada-supplier": (2500, "failed")}), "needs review")
            self.assertEqual(balances(db), (1500, 1500))


if __name__ == "__main__":
    unittest.main(verbosity=2)
