# -*- coding: utf-8 -*-
"""数据校验与划分的测试（防止未来改动偷偷破坏防泄漏约定）。"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cfpb_triage import validate
from cfpb_triage.data_access import label_counts, split_records
from cfpb_triage.schema import Complaint


def make(cid, date, product="credit_card", narrative=None, state="CA", company="Bank"):
    narr = narrative if narrative is not None else (
        "I contacted the bank about an unauthorized charge on my account and got no reply. " * 4)
    return Complaint(complaint_id=cid, date=date, product=product, product_raw=product,
                     issue="billing_dispute", issue_raw="x", narrative=narr,
                     company=company, state=state)


class TestSplitting(unittest.TestCase):
    def test_split_respects_time_windows_and_drops_outside_rows(self):
        rows = [make("1", "2016-01-01"), make("2", "2022-05-05"),
                make("3", "2024-01-01"), make("4", "2014-12-31"), make("5", "2026-02-01")]
        b = split_records(rows)
        self.assertEqual([c.complaint_id for c in b["train"]], ["1"])
        self.assertEqual([c.complaint_id for c in b["dev"]], ["2"])
        self.assertEqual([c.complaint_id for c in b["test"]], ["3"])
        self.assertEqual(len(b["train"]) + len(b["dev"]) + len(b["test"]), 3)

    def test_label_counts_sorted_desc(self):
        rows = [make("1", "2016-01-01", "credit_card"), make("2", "2016-01-02", "credit_card"),
                make("3", "2016-01-03", "mortgage")]
        counts = label_counts(rows)
        self.assertEqual(list(counts)[0], "credit_card")
        self.assertEqual(counts["mortgage"], 1)


class TestValidationChecks(unittest.TestCase):
    def test_duplicate_ids_are_flagged(self):
        rows = [make("1", "2016-01-01"), make("1", "2016-01-02")]
        name, status, detail = validate.check_ids_unique(rows)
        self.assertEqual(status, "FAIL")
        self.assertIn("重复 1", detail)

    def test_date_window_violation_is_flagged(self):
        rows = [make("1", "2016-01-01"), make("2", "2024-01-01")]
        _, status, _ = validate.check_date_window(rows, "2015-03-01", "2021-12-31", "train")
        self.assertEqual(status, "FAIL")

    def test_cross_split_duplicate_narratives_are_flagged_as_warning(self):
        same = "My credit report shows a balance that was paid off two years ago and nobody helps. " * 3
        splits = {"train": [make("1", "2016-01-01", narrative=same)],
                  "dev": [], "test": [make("2", "2024-01-01", narrative=same)]}
        name, status, detail = validate.check_cross_split_duplicates(splits)
        self.assertEqual(status, "WARN")
        self.assertIn("1", detail)

    def test_short_narrative_check_counts_problem_rows(self):
        rows = [make("1", "2016-01-01", narrative="too short"),
                make("2", "2016-01-02")]
        _, status, detail = validate.check_narrative_quality(rows)
        self.assertIn("2", detail.split("，")[0] + detail)  # 至少能读到统计串
        self.assertIn("中位长度", detail)

    def test_prior_drift_detects_distribution_change(self):
        train = [make(str(i), "2016-01-01", "credit_reporting") for i in range(9)] + \
                [make("x", "2016-01-01", "mortgage")]
        test = [make(str(i), "2024-01-01", "mortgage") for i in range(10)]
        _, status, detail = validate.check_prior_drift(train, test)
        self.assertEqual(status, "WARN")
        self.assertIn("TVD", detail)

    def test_run_all_returns_ten_checks(self):
        splits = {"train": [make("1", "2016-01-01")], "dev": [make("2", "2022-03-01")],
                  "test": [make("3", "2024-03-01")]}
        checks = validate.run_all([c for v in splits.values() for c in v], splits)
        self.assertGreaterEqual(len(checks), 10)
        self.assertTrue(all(len(c) == 3 for c in checks))


if __name__ == "__main__":
    unittest.main()
