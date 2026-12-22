# V4 preflight: shadow allocations vs v3

Same shadow request set: 100 cases. Compared the baseline under the corrected quote/unit normalizer with `output_v3.csv`; no sample plan is loaded at runtime. Normalized extracted constraint objects: 70/100.
Zero allocations: v3 subset 0/100; corrected current rule 5/100; v3 full output 1/500 (0.2%); worked plans 2/37 (5.4%). The corrected 5/100 rate is 5.0%, close to the worked-plan rate. Initial shadow had 6/100 because one false unit/category extraction blocked a valid case; it is fixed below.

## Changed allocations

### case_36
- Old: `[{"ad_variant_id":"ad_09","scope":{"scope_id":"scope_1379"},"allocation_usd":125}]`
- New: `[]`
- Phase 1 cause: `net_value_unavailable`; settled outcomes=280, spend=$1340.64, outcome unit value=(not stated), incentive=$(not stated). No source supplies the unit value needed to compute `net_value`; the old builder silently substituted zero and described `net_value = -spend`. The corrected code marks that metric unavailable and excludes the allocation.
- Classification: **bug fixed**; funding a `net_value` objective without its unit economics was unsupported.

### case_44
- Old: `[{"ad_variant_id":"ad_50","scope":{"scope_id":"scope_1380"},"allocation_usd":125}]`
- New: `[]`
- Phase 1 cause: `net_value_unavailable`; settled outcomes=200, spend=$775.10, outcome unit value=(not stated), incentive=$(not stated). No source supplies the unit value needed to compute `net_value`; the old builder silently substituted zero and described `net_value = -spend`. The corrected code marks that metric unavailable and excludes the allocation.
- Classification: **bug fixed**; funding a `net_value` objective without its unit economics was unsupported.

### case_59
- Old: `[{"ad_variant_id":"ad_101","scope":{"scope_id":"scope_340"},"allocation_usd":135}]`
- New: `[]`
- Phase 1 cause: `net_value_unavailable`; settled outcomes=160, spend=$1024.20, outcome unit value=(not stated), incentive=$0.55. No source supplies the unit value needed to compute `net_value`; the old builder silently substituted zero and described `net_value = -spend`. The corrected code marks that metric unavailable and excludes the allocation.
- Classification: **bug fixed**; funding a `net_value` objective without its unit economics was unsupported.

### case_145
- Old: `[{"ad_variant_id":"ad_93","scope":{"scope_id":"scope_389"},"allocation_usd":125}]`
- New: `[]`
- Phase 1 cause: `net_value_unavailable`; settled outcomes=289, spend=$1480.87, outcome unit value=(not stated), incentive=$2.00. No source supplies the unit value needed to compute `net_value`; the old builder silently substituted zero and described `net_value = -spend`. The corrected code marks that metric unavailable and excludes the allocation.
- Classification: **bug fixed**; funding a `net_value` objective without its unit economics was unsupported.

### case_158
- Old: `[{"ad_variant_id":"ad_123","scope":{"scope_id":"scope_1387"},"allocation_usd":155}]`
- New: `[]`
- Phase 1 cause: `net_value_unavailable`; settled outcomes=220, spend=$996.93, outcome unit value=(not stated), incentive=$(not stated). No source supplies the unit value needed to compute `net_value`; the old builder silently substituted zero and described `net_value = -spend`. The corrected code marks that metric unavailable and excludes the allocation.
- Classification: **bug fixed**; funding a `net_value` objective without its unit economics was unsupported.

## Constraint extraction repair

- Constraint correction (not an allocation diff after repair): min_impressions 24 → None; min_spend_per_arm_usd 280 → 24.0; testing_allowance_usd remains 280.0. Its original plan is restored.
- General normalization now verifies quoted source text and numeric units. Outcome definitions such as “one paid order” are not minimum-evidence thresholds; an allowance is not a minimum spend; “$24 media per arm” is spend, not impressions. The no-API baseline recheck shows only the five net-value exclusions above; no remaining changed row is suspicious.

## Per-case call ceiling

8 cases reached the per-case maximum of 6 API attempts. The stop reason was per-case, so it did not stop later rows. The trace contains `budget_refused` and deterministic `budget_cap_fallback` for all 8/8; the accepted [shadow report](shadow_report.md) records 8 deterministic completions.

| Case | Ceiling reason | Deterministic completion in trace |
|---|---|---|
| case_48 | per-case maximum of 6 API calls reached for case_48 | Yes |
| case_75 | per-case maximum of 6 API calls reached for case_75 | Yes |
| case_101 | per-case maximum of 6 API calls reached for case_101 | Yes |
| case_103 | per-case maximum of 6 API calls reached for case_103 | Yes |
| case_112 | per-case maximum of 6 API calls reached for case_112 | Yes |
| case_123 | per-case maximum of 6 API calls reached for case_123 | Yes |
| case_157 | per-case maximum of 6 API calls reached for case_157 | Yes |
| case_162 | per-case maximum of 6 API calls reached for case_162 | Yes |
