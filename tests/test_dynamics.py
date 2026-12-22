import csv
import math
import random
import unittest
from dataclasses import replace
from pathlib import Path

import benchmark
import evaluate_cmu
from dynamics import Sample, analyze, train
from fingerprint import Account, adjacent, compare, exclusions, fit
from tools.update_results import render

TEXT = "OrbitLane12"
GAPS = (120, 160, 110, 190, 130, 170, 140, 150, 90, 85)
HOLDS = (70, 100, 90, 60, 88, 75, 81, 92, 100, 64, 79)
BASE = Sample(GAPS, HOLDS)
WEAK = exclusions(TEXT)
ROOT = Path(__file__).resolve().parents[1]


def scale(factor):
    return replace(BASE, gaps=tuple(t * factor for t in GAPS))


class DynamicsTests(unittest.TestCase):
    def setUp(self):
        self.model = train([BASE] * 8, WEAK)

    def test_self_match(self):
        outcome = analyze(self.model, BASE)
        self.assertTrue(outcome.match)
        self.assertEqual(outcome.score, 100)

    def test_slowdown_keeps_shape(self):
        slow = analyze(self.model, scale(1.32))
        self.assertAlmostEqual(slow.pace, 1.32)
        self.assertAlmostEqual(slow.score, 100)
        self.assertFalse(compare(fit([GAPS] * 8, WEAK), scale(1.32).gaps, adjust=False).match)

    def test_extreme_pace_guard(self):
        for factor in (0.5, 1.6, 2.0):
            self.assertEqual(analyze(self.model, scale(factor)).reason, "pace")

    def test_holds_are_independent_of_pace(self):
        sample = replace(scale(1.2), holds=tuple(2 * t for t in HOLDS))
        result = analyze(self.model, sample)
        self.assertAlmostEqual(result.gap_score, 100)
        self.assertEqual(result.hold_score, 0)
        self.assertFalse(result.match)

    def test_single_interruption_overrides_high_score(self):
        result = analyze(self.model, replace(BASE, gaps=(700,) + GAPS[1:]))
        self.assertGreater(result.score, 90)
        self.assertEqual(result.reason, "spike")

    def test_one_noisy_training_trace(self):
        noisy = Sample((500,) * 10, (600,) * 11)
        self.assertEqual(train([BASE] * 7 + [noisy], WEAK), self.model)

    def test_missing_release_cannot_downgrade(self):
        for bad in (None, 0, -1, math.nan, math.inf, True, 3001, "10"):
            event = replace(BASE, holds=HOLDS[:-1] + (bad,))
            with self.assertRaises(ValueError):
                analyze(self.model, event)
            with self.assertRaises(ValueError):
                train([event] * 8, WEAK)

    def test_incomplete_enrollment(self):
        with self.assertRaises(ValueError):
            train([BASE] * 7, WEAK)
        with self.assertRaises(ValueError):
            train([BASE] * 8, (True,) * 10)
        with self.assertRaises(ValueError):
            analyze(self.model, replace(BASE, gaps=GAPS[:-1]))

    def test_weak_pairs_cannot_change_pace_or_score(self):
        changed = replace(BASE, gaps=GAPS[:-1] + (1100,))
        self.assertTrue(WEAK[-1])
        self.assertEqual(analyze(self.model, changed).score, 100)
        self.assertEqual(analyze(self.model, changed).pace, 1)

    def test_short_evidence_skips_pace_correction(self):
        model = train([BASE] * 8, (False,) * 4 + (True,) * 6)
        self.assertEqual(analyze(model, scale(1.4)).pace, 1)

    def test_contexts_are_separate(self):
        second = replace(BASE, holds=tuple(2 * t for t in HOLDS))
        other = train([second] * 8, WEAK)
        self.assertTrue(analyze(other, second).match)
        self.assertFalse(analyze(self.model, second).match)
        self.assertTrue(analyze(self.model, BASE).match)

    def test_similarities_are_bounded(self):
        rng = random.Random(91)
        for _ in range(250):
            sample = Sample(tuple(rng.uniform(20, 450) for _ in GAPS), HOLDS)
            result = analyze(self.model, sample)
            self.assertTrue(0 <= result.score <= 100)
            self.assertEqual(result.match, result.reason == "match")


class CompatibilityTests(unittest.TestCase):
    """Behavior retained for existing v2.1 Python callers."""

    @classmethod
    def setUpClass(cls):
        cls.account = Account()
        for _ in range(8):
            ok, reason = cls.account.enroll(TEXT, GAPS)
            if not ok:
                raise AssertionError(reason)

    def test_verifier(self):
        self.assertEqual(self.account.authenticate(TEXT, GAPS).status, "LOW RISK")
        self.assertIsNone(self.account.authenticate(TEXT, [], pasted=True).score)
        self.assertIsNone(self.account.authenticate(TEXT, []).score)
        self.assertFalse(self.account.enroll(TEXT, GAPS)[0])
        self.assertFalse(self.account.samples)

    def test_wrong_phrase_hides_timings(self):
        result = self.account.authenticate("OrbitLane21", GAPS)
        self.assertFalse(result.password_ok)
        self.assertIsNone(result.score)
        self.assertEqual(result.rows, ())

    def test_reject_pasted_enrollment(self):
        self.assertFalse(Account().enroll(TEXT, GAPS, pasted=True)[0])

    def test_adjacency(self):
        self.assertTrue(adjacent("Q", "w"))
        self.assertTrue(adjacent("1", "2"))
        self.assertTrue(adjacent("B", "b"))
        self.assertFalse(adjacent("Q", "a"))

    def test_small_change_and_large_prefix_shift(self):
        self.assertEqual(self.account.authenticate(TEXT, [v + 10 for v in GAPS]).status, "LOW RISK")
        prefix = [v * 2 for v in GAPS[:8]] + list(GAPS[8:])
        self.assertEqual(self.account.authenticate(TEXT, prefix).status, "RISKY LOGIN")


class ResearchTests(unittest.TestCase):
    def test_csv_mapping(self):
        row = {
            "H.a": "0.12",
            "DD.a.b": "0.09",
            "UD.a.b": "-0.03",
            "H.b": "0.06",
            "DD.b.Return": "0.14",
            "H.Return": "0.20",
        }
        self.assertEqual(evaluate_cmu.parse(row), Sample((90,), (120, 60)))

    def test_simulation_is_reproducible(self):
        with benchmark.RESULTS.open(encoding="utf-8") as file:
            expected = list(csv.reader(file))[1:]
        self.assertEqual([[str(x) for x in row] for row in benchmark.run()], expected)

    def test_published_values_are_current(self):
        self.assertEqual((ROOT / "docs/assets/results.js").read_text(encoding="utf-8"), render())
