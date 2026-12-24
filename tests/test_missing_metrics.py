"""Automated tests for Missing Usage Metrics Handling."""

import unittest
from models import UsageMetrics, CostBreakdown, RunRecord


class TestMissingMetrics(unittest.TestCase):
    """Verifies that unavailable metrics are recorded as None and not invented."""

    def test_missing_reasoning_and_cache_tokens(self):
        # Model that does not expose reasoning tokens or caching
        metrics = UsageMetrics(
            input_tokens=800,
            output_tokens=400,
            reasoning_tokens=None,
            cache_read_tokens=None,
            cache_write_tokens=None,
            total_tokens=1200,
            execution_latency_ms=750.0
        )
        self.assertIsNone(metrics.reasoning_tokens)
        self.assertIsNone(metrics.cache_read_tokens)
        self.assertIsNone(metrics.cache_write_tokens)
        self.assertEqual(metrics.total_tokens, 1200)

    def test_cost_calculation_with_missing_rates(self):
        # Candidate with unverified list price (None)
        cost = CostBreakdown(
            list_price_input_rate=None,
            list_price_output_rate=None,
            estimated_cost_usd=None,
            actual_billed_cost_usd=None,
            billed_quota_units=None,
            is_actual_billed=False
        )
        self.assertIsNone(cost.estimated_cost_usd)
        self.assertIsNone(cost.actual_billed_cost_usd)
        self.assertFalse(cost.is_actual_billed)


if __name__ == "__main__":
    unittest.main()

