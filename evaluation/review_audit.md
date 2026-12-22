# Offline external-review audit

Cases audited: 500; CSV rows: 500; exact header: True; zero allocations: 1/500 (0.2%)
Worked-plan zero rate: 2/37 (5.4%); scored output zero rate: 1/500 (0.2%).
Tuning-only sample baseline check; held-out validation data was inspected more than once previously and was intentionally not reevaluated or used to tune this branch.
Candidate exclusion reasons (scored cases): `{'insufficient_settled_outcomes': 3409, 'negative_net_contribution': 32, 'ineligible_scope': 2822, 'secondary_limit_failed': 63, 'outcome_window_incomplete': 31, 'approval_capacity_exhausted': 17, 'secondary_window_incomplete': 13, 'scope_cap_zero': 38}`
Candidate exclusion reasons (27 tuning requests): `{'secondary_window_incomplete': 55, 'insufficient_settled_outcomes': 163, 'secondary_limit_failed': 73, 'ineligible_scope': 360, 'scope_cap_zero': 9}`
Tuning zero-allocation cases: expected=1/27; baseline=1/27; expected-zero objectives={'expected_zero': 1, 'cost_per_outcome': 1, 'baseline_zero': 1}`
Sample-vs-baseline/output mismatch categories: `{'output_overfunded_candidate_vs_baseline': 16}`
Output overfunding explanations: `{'negative_net_contribution': 16}`
Overfunding by request objective: `{'net_value': 16}`
Baseline zero allocations by objective: `{'net_value': 16, 'cost_per_outcome': 1}`
Preserved v3 output zero allocations by objective: `{'cost_per_outcome': 1}`
Output rows with validation violations: 0
Unsupported rationale numeric claims: 0

## First overfunding examples

- case_36: ad_09/scope_1379 output=$125; negative_net_contribution
- case_44: ad_50/scope_1380 output=$125; negative_net_contribution
- case_59: ad_101/scope_340 output=$135; negative_net_contribution
- case_145: ad_93/scope_389 output=$125; negative_net_contribution
- case_158: ad_123/scope_1387 output=$155; negative_net_contribution
