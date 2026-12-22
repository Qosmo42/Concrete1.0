"""Regression checks for the direction and paired unit of the Arm 1/4/2 contrasts."""

import unittest

import numpy as np

from summarize_stage5_arm142 import RNG, estimate, pooled, verdict


class ContrastTest(unittest.TestCase):
    def test_negative_phase_not_clipped(self):
        times = np.array([10, 11, 8])[:, None, None] + np.arange(20).reshape(1, 5, 4)
        result = estimate(times, draws=201)
        self.assertEqual(result["shares_pct"], {"delta1": -50.0, "delta2": 150.0})
        for key, value in (("delta1", -1), ("delta2", 3), ("total", 2), ("delta2_minus_delta1", 4)):
            measured = result["comparisons"][key]["mean_ms"]
            self.assertEqual(measured["value"], value)
            np.testing.assert_allclose(measured["ci95"], [value, value])

    def test_no_share_around_zero(self):
        t = np.ones((3, 6, 5)) * 10
        t[0, :3] += 1
        t[0, 3:] -= 1
        self.assertIsNone(estimate(t, draws=301)["shares_pct"])
        for lo, hi, expected in [
            (0, 2, "inconclusive"),
            (-1, 0, "inconclusive"),
            (-1, -0.1, "negative"),
            (0.1, 3, "positive"),
        ]:
            self.assertEqual(verdict(lo, hi), expected)

    def test_percentile_bootstrap_keeps_whole_episodes(self):
        times = np.random.default_rng(12).uniform(0.1, 30, (3, 7, 9))
        result = estimate(times, draws=199)
        draws = np.random.default_rng(RNG).integers(7, size=(199, 7))
        reference = []
        for ids in draws:
            a, b, c = np.percentile(times[:, ids], 99, axis=(1, 2))
            reference.append(2 * b - a - c)
        calculated = result["comparisons"]["delta2_minus_delta1"]["p99_ms"]
        np.testing.assert_allclose(calculated["ci95"], np.percentile(reference, [2.5, 97.5]))
        np.testing.assert_allclose(pooled(times)[:, 1], np.median(times, axis=(1, 2)))

    def test_bad_measurements_rejected(self):
        with self.assertRaises(ValueError):
            estimate(np.ones((2, 2, 2)))
        with self.assertRaises(ValueError):
            estimate(np.full((3, 2, 2), np.nan))


if __name__ == "__main__":
    unittest.main()
