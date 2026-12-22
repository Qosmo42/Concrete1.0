# -*- coding: utf-8 -*-
"""数据模式与标签归一的测试。"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cfpb_triage import config
from cfpb_triage.schema import (Complaint, SchemaError, is_valid_date, label_of,
                                normalize_issue, normalize_product, parse_record,
                                split_of)


def row(**kw):
    base = {
        "complaint_id": "1", "date_received": "2024-05-01",
        "product_raw": "Credit card", "issue_raw": "Billing disputes",
        "narrative": "My card was charged twice for the same purchase.",
    }
    base.update(kw)
    return base


class TestProductNormalization(unittest.TestCase):
    def test_three_historical_spellings_map_to_one_class(self):
        for raw in ("Credit reporting",
                    "Credit reporting, credit repair services, or other personal consumer reports",
                    "Credit repair services"):
            self.assertEqual(normalize_product(raw), "credit_reporting")

    def test_historical_rename_of_checking_account(self):
        self.assertEqual(normalize_product("Bank account or service"), "deposit_account")
        self.assertEqual(normalize_product("Checking or savings account"), "deposit_account")

    def test_unknown_product_raises(self):
        with self.assertRaises(SchemaError):
            normalize_product("Mortgage insurance product XYZ")

    def test_every_mapped_value_is_a_declared_class(self):
        valid = set(config.PRODUCT_LABELS_ZH)
        for raw, norm in config.PRODUCT_MAP.items():
            self.assertIn(norm, valid, msg=raw)


class TestIssueNormalization(unittest.TestCase):
    def test_known_issue_maps_to_coarse_class(self):
        self.assertEqual(normalize_issue("Attempts to collect debt not owed"), "debt_collection")

    def test_unknown_issue_falls_back_without_crashing(self):
        self.assertEqual(normalize_issue("Something never seen before"), "other_issue")

    def test_empty_issue_is_other(self):
        self.assertEqual(normalize_issue(""), "other_issue")


class TestDateHandling(unittest.TestCase):
    def test_rejects_malformed_dates(self):
        for bad in ("", "2024-13-01", "20-01-01", "not-a-date", "2024/05/01"):
            self.assertFalse(is_valid_date(bad), msg=bad)

    def test_accepts_iso_date(self):
        self.assertTrue(is_valid_date("2024-05-01"))

    def test_split_windows_are_disjoint_and_cover_expected_dates(self):
        self.assertEqual(split_of("2016-07-01"), "train")
        self.assertEqual(split_of("2022-06-15"), "dev")
        self.assertEqual(split_of("2024-03-01"), "test")
        self.assertIsNone(split_of("2015-01-01"))   # 早于窗口
        self.assertIsNone(split_of("2026-01-15"))   # 晚于窗口（叙述未公开期）

    def test_window_boundaries_are_inclusive(self):
        self.assertEqual(split_of(config.TRAIN_END), "train")
        self.assertEqual(split_of(config.DEV_START), "dev")
        self.assertEqual(split_of(config.TEST_START), "test")
        self.assertEqual(split_of(config.TEST_END), "test")


class TestParseRecord(unittest.TestCase):
    def test_parses_valid_record(self):
        c = parse_record(row())
        self.assertIsInstance(c, Complaint)
        self.assertEqual(c.product, "credit_card")
        self.assertEqual(c.date, "2024-05-01")

    def test_rejects_missing_narrative_field(self):
        r = row()
        del r["narrative"]
        with self.assertRaises(SchemaError):
            parse_record(r)

    def test_rejects_empty_id(self):
        with self.assertRaises(SchemaError):
            parse_record(row(complaint_id="   "))

    def test_truncates_overlong_narrative(self):
        c = parse_record(row(narrative="word " * 10000))
        self.assertLessEqual(len(c.narrative), config.MAX_NARRATIVE_CHARS)

    def test_strict_flag_can_downgrade_unknown_product_to_other(self):
        c = parse_record(row(product_raw="Unknown thing"), strict_product=False)
        self.assertEqual(c.product, "other")

    def test_label_of_task(self):
        c = parse_record(row())
        self.assertEqual(label_of(c, "product"), "credit_card")
        self.assertEqual(label_of(c, "issue"), "billing_dispute")
        with self.assertRaises(ValueError):
            label_of(c, "sentiment")


if __name__ == "__main__":
    unittest.main()
