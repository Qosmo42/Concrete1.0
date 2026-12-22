"""Single source of truth for DropWise last-mile cost formulas."""

from pydantic import BaseModel, Field


class CostParams(BaseModel):
    rider_hourly_inr: float = Field(default=165.0, ge=20.0, le=1000.0)
    fuel_per_km_inr: float = Field(default=3.8, ge=0.0, le=50.0)
    reattempt_cost_inr: float = Field(default=65.0, ge=0.0, le=500.0)
    rto_cost_inr: float = Field(default=145.0, ge=0.0, le=1000.0)
    # Probability a first-attempt failure converts to RTO after max_attempts
    second_attempt_fail_factor: float = Field(default=0.72, ge=0.0, le=1.0)
    # Fixed hub/dispatch cost per active rider shift is omitted from delta since fleet is hired daily
    intervention_cost_whatsapp_inr: float = Field(default=4.0, ge=0.0, le=100.0)
    intervention_cost_prepaid_inr: float = Field(default=12.0, ge=0.0, le=100.0)
    intervention_cost_reschedule_inr: float = Field(default=6.0, ge=0.0, le=100.0)
    intervention_cost_holdback_inr: float = Field(default=15.0, ge=0.0, le=200.0)


def expected_failure_cost_per_order(p_fail: float, params: CostParams) -> float:
    """Expected re-attempt + RTO cost for an order given first-attempt failure prob.

    Model (max 2 attempts):
    - Fail attempt 1 (prob p): pay re-attempt cost.
    - Fail attempt 2 (prob p * p2): pay RTO forward+reverse cost, where
      p2 = clamp(p * 1.15, 0.2, 0.92) * second_attempt_fail_factor reflects
      correlated customer unavailability on repeat attempt.
    """
    p = min(max(p_fail, 0.0), 1.0)
    p2 = min(max(p * 1.15, 0.20), 0.92) * params.second_attempt_fail_factor
    return p * (params.reattempt_cost_inr + p2 * params.rto_cost_inr)


def compute_stage_cost(
    total_orders: int,
    total_km: float,
    total_rider_hours: float,
    expected_fail_costs: float,
    intervention_cost_inr: float,
    params: CostParams,
) -> dict[str, float]:
    """Compute itemized totals and per-delivery averages for a routing stage."""
    n = max(total_orders, 1)
    fuel_cost = total_km * params.fuel_per_km_inr
    rider_cost = total_rider_hours * params.rider_hourly_inr
    total_cost = fuel_cost + rider_cost + expected_fail_costs + intervention_cost_inr
    return {
        "fuel_cost_inr": round(fuel_cost, 2),
        "rider_cost_inr": round(rider_cost, 2),
        "failure_cost_inr": round(expected_fail_costs, 2),
        "intervention_cost_inr": round(intervention_cost_inr, 2),
        "total_cost_inr": round(total_cost, 2),
        "cost_per_delivery_inr": round(total_cost / n, 2),
        "routing_cost_per_delivery_inr": round((fuel_cost + rider_cost) / n, 2),
        "failure_cost_per_delivery_inr": round(expected_fail_costs / n, 2),
        "intervention_cost_per_delivery_inr": round(intervention_cost_inr / n, 2),
    }


def compute_waterfall(
    baseline_cpd: float,
    consol_only_cpd: float,
    vrp_only_cpd: float,
    optimised_cpd: float,
) -> list[dict[str, float | str]]:
    """Exact additive waterfall reconciling Baseline -> Optimised ₹/delivery.

    consolidation_saving + routing_saving + failure_prevention_saving == baseline - optimised
    """
    consol_saving = round(baseline_cpd - consol_only_cpd, 2)
    routing_saving = round(consol_only_cpd - vrp_only_cpd, 2)
    failure_saving = round(vrp_only_cpd - optimised_cpd, 2)
    total_saving = round(baseline_cpd - optimised_cpd, 2)
    return [
        {"step": "Baseline", "value": round(baseline_cpd, 2), "kind": "total"},
        {"step": "Consolidation", "value": -consol_saving, "kind": "saving"},
        {"step": "Smart Routing", "value": -routing_saving, "kind": "saving"},
        {"step": "Failure Prevention", "value": -failure_saving, "kind": "saving"},
        {"step": "Optimised", "value": round(optimised_cpd, 2), "kind": "total"},
        {"step": "Total Saved", "value": total_saving, "kind": "summary"},
    ]
