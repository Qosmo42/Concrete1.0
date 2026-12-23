import csv
import sys
import tempfile
import unittest
from pathlib import Path

import generate_data
import report


class ConnectTest(unittest.TestCase):
    def test_missing_column_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "bad.csv"
            path.write_text("user_id,event\nu1,signed_up\n")
            with self.assertRaises(ValueError):
                report.connect(path)


class TinyDatasetTest(unittest.TestCase):
    """Three users: one does nothing, one activates, one activates and pays."""

    ROWS = [
        ("u1", "signed_up", "2026-10-05T09:00:00", "organic"),
        ("u2", "signed_up", "2026-10-05T10:00:00", "referral"),
        ("u2", "workspace_created", "2026-10-05T11:00:00", "referral"),
        ("u2", "report_run", "2026-10-05T12:00:00", "referral"),
        ("u3", "signed_up", "2026-10-06T09:00:00", "organic"),
        ("u3", "workspace_created", "2026-10-06T10:00:00", "organic"),
        ("u3", "report_run", "2026-10-07T10:00:00", "organic"),
        ("u3", "subscribed", "2026-10-08T10:00:00", "organic"),
        ("u3", "active", "2026-10-13T10:00:00", "organic"),
    ]

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.csv_path = Path(self.tmp.name) / "events.csv"
        with self.csv_path.open("w", newline="") as handle:
            writer = csv.writer(handle)
            writer.writerow(["user_id", "event", "ts", "channel"])
            writer.writerows(self.ROWS)
        self.conn = report.connect(self.csv_path)
        self.data = report.collect(self.conn, "2026-10-05")

    def test_funnel_counts(self):
        counts = {row["step"]: row["users"] for row in self.data["funnel"]}
        self.assertEqual(counts["signed_up"], 3)
        self.assertEqual(counts["workspace_created"], 2)
        self.assertEqual(counts["report_run"], 2)
        self.assertEqual(counts["subscribed"], 1)

    def test_funnel_is_monotonic(self):
        users = [row["users"] for row in self.data["funnel"]]
        self.assertEqual(users, sorted(users, reverse=True))

    def test_rates(self):
        self.assertEqual(self.data["activation_rate"], 66.7)
        self.assertEqual(self.data["paid_rate"], 33.3)

    def test_first_step_has_no_previous(self):
        self.assertIsNone(self.data["funnel"][0]["pct_of_previous_step"])

    def test_retention_week_zero_is_everyone(self):
        for row in self.data["retention"]:
            if row["week_number"] == 0:
                self.assertEqual(row["pct"], 100.0)

    def test_cohort_sizes_add_up(self):
        sizes = {}
        for row in self.data["retention"]:
            sizes[row["cohort_week"]] = row["cohort_size"]
        self.assertEqual(sum(sizes.values()), 3)

    def test_percentiles_are_ordered(self):
        hours = [row["hours"] for row in self.data["activation_percentiles"]]
        self.assertEqual(hours, sorted(hours))
        self.assertEqual(len(hours), 3)

    def test_report_renders(self):
        page = report.render(self.data)
        self.assertIn("Funnel and weekly cohort report", page)
        self.assertIn("66.7%", page)
        self.assertIn("Weekly retention by signup cohort", page)


class RealDatasetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parent.parent
        cls.conn = report.connect(root / "data" / "events.csv")
        cls.data = report.collect(cls.conn, "2026-10-05")

    def test_dataset_shape(self):
        self.assertEqual(self.data["users"], 3000)
        self.assertGreater(self.data["events"], 5000)

    def test_funnel_narrows(self):
        counts = {row["step"]: row["users"] for row in self.data["funnel"]}
        self.assertEqual(counts["signed_up"], 3000)
        for step in ("workspace_created", "report_run", "subscribed"):
            self.assertLess(counts[step], counts["signed_up"])

    def test_channel_table_covers_every_channel(self):
        self.assertEqual(set(self.data["channels"]), {"organic", "paid_search", "referral", "social"})


class GeneratorTest(unittest.TestCase):
    def test_same_seed_same_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            first = Path(tmp) / "a.csv"
            second = Path(tmp) / "b.csv"
            for target in (first, second):
                sys.argv = ["generate_data.py", "--users", "50", "--out", str(target)]
                generate_data.main()
            self.assertEqual(first.read_bytes(), second.read_bytes())

    def test_activity_only_for_activated_users(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "c.csv"
            sys.argv = ["generate_data.py", "--users", "200", "--out", str(target)]
            generate_data.main()
            conn = report.connect(target)
            orphans = conn.execute(
                "SELECT COUNT(*) FROM events WHERE event = 'active' AND user_id NOT IN "
                "(SELECT user_id FROM events WHERE event = 'report_run')").fetchone()[0]
            self.assertEqual(orphans, 0)


if __name__ == "__main__":
    unittest.main()
