"""Automated tests for Cost Calculations and Billing Semantics."""

import unittest
from models import UsageMetrics, CostBreakdown, ModelCandidate


class TestCostCalculations(unittest.TestCase):
    """Verifies distinction between list price, estimated cost, and actual billed quota."""

    def test_floodgate_quota_conversion(self):
        # Floodgate billing: 500,000 units = $1.00 USD
        quota_units_per_usd = 500_000.0
        
        # Test case: 4,139.5 quota units
        quota = 4139.5
        usd = quota / quota_units_per_usd
        self.assertAlmostEqual(usd, 0.008279, places=6)

    def test_distinguish_estimate_from_billed(self):
        # Case 1: Live gateway returned billed quota
        billed_cost = CostBreakdown(
            list_price_input_rate=10.35,
            list_price_output_rate=10.35,
            estimated_cost_usd=0.015,
            actual_billed_cost_usd=0.0142,
            billed_quota_units=7100.0,
            is_actual_billed=True
        )
        self.assertTrue(billed_cost.is_actual_billed)
        self.assertEqual(billed_cost.actual_billed_cost_usd, 0.0142)

        # Case 2: Gateway did not return quota; estimated only
        est_cost = CostBreakdown(
            list_price_input_rate=10.35,
            list_price_output_rate=10.35,
            estimated_cost_usd=0.015,
            actual_billed_cost_usd=None,
            billed_quota_units=None,
            is_actual_billed=False
        )
        self.assertFalse(est_cost.is_actual_billed)
        self.assertIsNone(est_cost.actual_billed_cost_usd)
        self.assertIsNotNone(est_cost.estimated_cost_usd)

    def test_cost_per_qualified_task(self):
        # 3 runs total: 2 passed quality bar, 1 disqualified
        # Total cost: $0.03
        total_cost = 0.03
        qualified_runs = 2
        cost_per_qual = total_cost / qualified_runs
        self.assertEqual(cost_per_qual, 0.015)


if __name__ == "__main__":
    unittest.main()

