# Tuning candidate diff

Partition: first 27 sample IDs after sorting lexically.
This diagnostic reads worked plans only for evaluation; the runtime agent does not load them.

## case_01
Request: budget=$180.0; objective=cost_per_outcome; success_event=first_fulfilled_attributed_app_order; secondary=seven_day_uninstall_rate <= 10.0%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 280 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_12 / scope_29 | True | 90.0 | 9 | 10.0 | None / pending / None | False / True | 110.0 | None | None | False |
| ad_16 / scope_29 | True | 0 | 0 | None | None / unavailable / None | False / False | 110.0 | None | None | False |
| ad_13 / scope_29 | True | 90.0 | 15 | 6.0 | 3.33 / confirmed / True | False / False | 110.0 | None | None | False |
| ad_14 / scope_29 | True | 0 | 0 | None | None / unavailable / None | False / False | 110.0 | None | None | False |
| ad_15 / scope_29 | True | 0 | 0 | None | None / unavailable / None | False / False | 110.0 | None | None | False |
| ad_146 / scope_29 | True | 0 | 0 | None | None / unavailable / None | False / False | 110.0 | None | None | False |
| ad_192 / scope_29 | True | 0 | 0 | None | None / unavailable / None | False / False | 110.0 | None | None | False |
| ad_193 / scope_29 | True | 0 | 0 | None | None / unavailable / None | False / False | 110.0 | None | None | False |
| ad_12 / scope_110 | True | 72.0 | 8 | 9.0 | 4.0 / confirmed / True | False / False | 70.0 | 55.0 | 12 | True |
| ad_16 / scope_110 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |
| ad_13 / scope_110 | True | 72.0 | 12 | 6.0 | 12.0 / confirmed / False | False / False | 70.0 | None | None | False |
| ad_14 / scope_110 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |
| ad_15 / scope_110 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |
| ad_146 / scope_110 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |
| ad_192 / scope_110 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |
| ad_193 / scope_110 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_12\",\"scope\":{\"scope_id\":\"scope_110\"},\"allocation_usd\":55},{\"ad_variant_id\":\"ad_13\",\"scope\":{\"scope_id\":\"scope_29\"},\"allocation_usd\":110}]"`; unallocated=$15.
Prior LLM allocations: `[]`; unallocated=$180.
Deterministic baseline: `[{"ad_variant_id":"ad_13","scope":{"scope_id":"scope_29"},"allocation_usd":110.0},{"ad_variant_id":"ad_12","scope":{"scope_id":"scope_110"},"allocation_usd":55.0}]`; unallocated=$15.0.

## case_02
Request: budget=$171.0; objective=cost_per_outcome; success_event=confirmed_eligible_kit_request; secondary=kit_request_rejection_rate <= 8%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 300 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_02 / scope_35 | False | 75.0 | 27 | 2.7777777777777777 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_04 / scope_35 | False | 59.0 | 19 | 3.1052631578947367 | 5.0 / confirmed / True | False / False | None | None | None | False |
| ad_01 / scope_35 | False | 68.0 | 21 | 3.238095238095238 | 4.55 / confirmed / True | False / False | None | None | None | False |
| ad_05 / scope_35 | False | 68.0 | 24 | 2.8333333333333335 | 4.0 / confirmed / True | False / False | None | None | None | False |
| ad_03 / scope_35 | False | 63.0 | 30 | 2.1 | 18.92 / confirmed / False | False / False | None | None | None | False |
| ad_02 / scope_40 | True | 82.0 | 16 | 5.125 | None / pending / None | False / True | 77.0 | None | None | False |
| ad_04 / scope_40 | True | 75.0 | 19 | 3.9473684210526314 | 5.0 / confirmed / True | False / False | 77.0 | None | None | False |
| ad_01 / scope_40 | True | 62.0 | 13 | 4.769230769230769 | 7.14 / confirmed / True | False / False | 77.0 | None | None | False |
| ad_05 / scope_40 | True | 72.0 | 20 | 3.6 | 20.0 / confirmed / False | False / False | 77.0 | None | None | False |
| ad_03 / scope_40 | True | 58.0 | 10 | 5.8 | 9.09 / confirmed / False | False / False | 77.0 | None | None | False |
| ad_143 / scope_40 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_144 / scope_40 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_213 / scope_40 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_212 / scope_40 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_02 / scope_54 | True | 68.0 | 21 | 3.238095238095238 | 19.23 / confirmed / False | False / False | 77.0 | None | None | False |
| ad_04 / scope_54 | True | 82.0 | 16 | 5.125 | None / pending / None | False / True | 77.0 | None | None | False |
| ad_01 / scope_54 | True | 79.0 | 8 | 9.875 | 11.11 / confirmed / False | False / False | 77.0 | None | None | False |
| ad_05 / scope_54 | True | 52.0 | 19 | 2.736842105263158 | 5.0 / confirmed / True | False / False | 77.0 | None | None | False |
| ad_03 / scope_54 | True | 65.0 | 13 | 5.0 | 7.14 / confirmed / True | False / False | 77.0 | None | None | False |
| ad_143 / scope_54 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_144 / scope_54 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_213 / scope_54 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_212 / scope_54 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_02 / scope_64 | False | 53.0 | 26 | 2.0384615384615383 | 3.7 / confirmed / True | False / False | None | None | None | False |
| ad_04 / scope_64 | False | 60.0 | 23 | 2.608695652173913 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_01 / scope_64 | False | 70.0 | 30 | 2.3333333333333335 | 18.92 / confirmed / False | False / False | None | None | None | False |
| ad_05 / scope_64 | False | 57.0 | 27 | 2.111111111111111 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_03 / scope_64 | False | 50.0 | 19 | 2.6315789473684212 | 5.0 / confirmed / True | False / False | None | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_05\",\"scope\":{\"scope_id\":\"scope_54\"},\"allocation_usd\":77},{\"ad_variant_id\":\"ad_04\",\"scope\":{\"scope_id\":\"scope_40\"},\"allocation_usd\":77}]"`; unallocated=$17.
Prior LLM allocations: `[{"ad_variant_id":"ad_05","allocation_usd":52,"scope":{"scope_id":"scope_54"}},{"ad_variant_id":"ad_04","allocation_usd":79,"scope":{"scope_id":"scope_54"}},{"ad_variant_id":"ad_05","allocation_usd":72,"scope":{"scope_id":"scope_40"}},{"ad_variant_id":"ad_04","allocation_usd":75,"scope":{"scope_id":"scope_40"}}]`; unallocated=$0.
Deterministic baseline: `[{"ad_variant_id":"ad_05","scope":{"scope_id":"scope_54"},"allocation_usd":77.0},{"ad_variant_id":"ad_04","scope":{"scope_id":"scope_40"},"allocation_usd":77.0}]`; unallocated=$17.0.

## case_03
Request: budget=$185.0; objective=max_confirmed_outcomes; success_event=net_fulfilled_featured_apple_unit; secondary=late_gift_fulfillment_rate <= 6%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 320 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_08 / scope_50 | False | 64.0 | 26 | 26 | 3.7 / confirmed / True | False / False | None | None | None | False |
| ad_09 / scope_50 | False | 64.0 | 22 | 22 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_06 / scope_50 | False | 64.0 | 20 | 20 | 4.76 / confirmed / True | False / False | None | None | None | False |
| ad_11 / scope_50 | False | 64.0 | 29 | 29 | 19.44 / confirmed / False | False / False | None | None | None | False |
| ad_07 / scope_50 | False | 64.0 | 17 | 17 | 5.56 / confirmed / True | False / False | None | None | None | False |
| ad_08 / scope_76 | True | 64.0 | 19 | 19 | 17.39 / confirmed / False | False / False | 73.0 | None | None | False |
| ad_09 / scope_76 | True | 64.0 | 9 | 9 | 10.0 / confirmed / False | False / False | 73.0 | None | None | False |
| ad_06 / scope_76 | True | 64.0 | 15 | 15 | 4.17 / confirmed / True | False / False | 73.0 | None | None | False |
| ad_11 / scope_76 | True | 64.0 | 13 | 13 | None / pending / None | False / True | 73.0 | None | None | False |
| ad_07 / scope_76 | True | 64.0 | 5 | 5 | 16.67 / confirmed / False | False / False | 73.0 | None | None | False |
| ad_145 / scope_76 | True | 0 | 0 | 0 | None / unavailable / None | False / False | 73.0 | None | None | False |
| ad_08 / scope_111 | False | 64.0 | 22 | 22 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_09 / scope_111 | False | 64.0 | 26 | 26 | 3.7 / confirmed / True | False / False | None | None | None | False |
| ad_06 / scope_111 | False | 64.0 | 15 | 15 | 6.25 / confirmed / False | False / False | None | None | None | False |
| ad_11 / scope_111 | False | 64.0 | 27 | 27 | 18.18 / confirmed / False | False / False | None | None | None | False |
| ad_07 / scope_111 | False | 64.0 | 19 | 19 | 5.0 / confirmed / True | False / False | None | None | None | False |
| ad_08 / scope_115 | True | 64.0 | 17 | 17 | 19.05 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_09 / scope_115 | True | 64.0 | 8 | 8 | 11.11 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_06 / scope_115 | True | 64.0 | 14 | 14 | 6.67 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_11 / scope_115 | True | 64.0 | 11 | 11 | None / pending / None | False / True | 0.0 | None | None | False |
| ad_07 / scope_115 | True | 64.0 | 6 | 6 | 14.29 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_145 / scope_115 | True | 0 | 0 | 0 | None / unavailable / None | False / False | 0.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_06\",\"scope\":{\"scope_id\":\"scope_76\"},\"allocation_usd\":73}]"`; unallocated=$112.
Prior LLM allocations: `[]`; unallocated=$185.
Deterministic baseline: `[{"ad_variant_id":"ad_06","scope":{"scope_id":"scope_76"},"allocation_usd":73.0}]`; unallocated=$112.0.

## case_04
Request: budget=$165.0; objective=cost_per_outcome; success_event=first_fulfilled_attributed_app_order; secondary=seven_day_uninstall_rate <= 14%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 280 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_12 / scope_04 | False | 75.0 | 20 | 3.75 | 2.38 / confirmed / True | False / False | None | None | None | False |
| ad_16 / scope_04 | False | 50.0 | 25 | 2.0 | 1.96 / confirmed / True | False / False | None | None | None | False |
| ad_13 / scope_04 | False | 54.0 | 22 | 2.4545454545454546 | 1.92 / confirmed / True | False / False | None | None | None | False |
| ad_14 / scope_04 | False | 72.0 | 16 | 4.5 | 2.17 / confirmed / True | False / False | None | None | None | False |
| ad_15 / scope_04 | False | 71.0 | 30 | 2.3666666666666667 | 17.95 / confirmed / False | False / False | None | None | None | False |
| ad_12 / scope_32 | False | 81.0 | 25 | 3.24 | 2.7 / confirmed / True | False / False | None | None | None | False |
| ad_16 / scope_32 | False | 59.0 | 24 | 2.4583333333333335 | 2.7 / confirmed / True | False / False | None | None | None | False |
| ad_13 / scope_32 | False | 78.0 | 30 | 2.6 | 19.44 / confirmed / False | False / False | None | None | None | False |
| ad_14 / scope_32 | False | 78.0 | 21 | 3.7142857142857144 | 3.12 / confirmed / True | False / False | None | None | None | False |
| ad_15 / scope_32 | False | 51.0 | 18 | 2.8333333333333335 | 2.78 / confirmed / True | False / False | None | None | None | False |
| ad_12 / scope_69 | True | 68.0 | 6 | 11.333333333333334 | 2.56 / confirmed / True | False / False | 81.0 | None | None | False |
| ad_16 / scope_69 | True | 67.0 | 17 | 3.9411764705882355 | 3.33 / confirmed / True | False / False | 81.0 | None | None | False |
| ad_13 / scope_69 | True | 62.0 | 10 | 6.2 | 2.56 / confirmed / True | False / False | 81.0 | None | None | False |
| ad_14 / scope_69 | True | 64.0 | 19 | 3.3684210526315788 | 18.42 / confirmed / False | False / False | 81.0 | None | None | False |
| ad_15 / scope_69 | True | 76.0 | 13 | 5.846153846153846 | None / pending / None | False / True | 81.0 | None | None | False |
| ad_146 / scope_69 | True | 0 | 0 | None | None / unavailable / None | False / False | 81.0 | None | None | False |
| ad_192 / scope_69 | True | 0 | 0 | None | None / unavailable / None | False / False | 81.0 | None | None | False |
| ad_193 / scope_69 | True | 0 | 0 | None | None / unavailable / None | False / False | 81.0 | None | None | False |
| ad_12 / scope_103 | True | 73.0 | 17 | 4.294117647058823 | 2.5 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_16 / scope_103 | True | 55.0 | 11 | 5.0 | 2.13 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_13 / scope_103 | True | 80.0 | 18 | 4.444444444444445 | 17.24 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_14 / scope_103 | True | 72.0 | 7 | 10.285714285714286 | 2.78 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_15 / scope_103 | True | 78.0 | 12 | 6.5 | None / pending / None | False / True | 0.0 | None | None | False |
| ad_146 / scope_103 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_192 / scope_103 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_193 / scope_103 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_16\",\"scope\":{\"scope_id\":\"scope_69\"},\"allocation_usd\":81}]"`; unallocated=$84.
Prior LLM allocations: `[{"ad_variant_id":"ad_14","allocation_usd":136,"scope":{"scope_id":"scope_03"}}]`; unallocated=$29.
Deterministic baseline: `[{"ad_variant_id":"ad_16","scope":{"scope_id":"scope_69"},"allocation_usd":81.0}]`; unallocated=$84.0.

## case_05
Request: budget=$182.0; objective=cost_per_outcome; success_event=confirmed_eligible_gift_claim; secondary=gift_claim_rejection_rate <= 11%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 320 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_23 / scope_33 | False | 67.0 | 28 | 2.392857142857143 | 3.45 / confirmed / True | False / False | None | None | None | False |
| ad_21 / scope_33 | False | 73.0 | 24 | 3.0416666666666665 | 4.0 / confirmed / True | False / False | None | None | None | False |
| ad_18 / scope_33 | False | 55.0 | 31 | 1.7741935483870968 | 3.12 / confirmed / True | False / False | None | None | None | False |
| ad_19 / scope_33 | False | 73.0 | 27 | 2.7037037037037037 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_22 / scope_33 | False | 62.0 | 36 | 1.7222222222222223 | 20.0 / confirmed / False | False / False | None | None | None | False |
| ad_23 / scope_67 | False | 77.0 | 22 | 3.5 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_21 / scope_67 | False | 55.0 | 35 | 1.5714285714285714 | 18.6 / confirmed / False | False / False | None | None | None | False |
| ad_18 / scope_67 | False | 63.0 | 27 | 2.3333333333333335 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_19 / scope_67 | False | 73.0 | 31 | 2.3548387096774195 | 3.12 / confirmed / True | False / False | None | None | None | False |
| ad_22 / scope_67 | False | 55.0 | 28 | 1.9642857142857142 | 3.45 / confirmed / True | False / False | None | None | None | False |
| ad_23 / scope_88 | True | 77.0 | 22 | 3.5 | 4.35 / confirmed / True | False / False | 74.0 | None | None | False |
| ad_21 / scope_88 | True | 56.0 | 14 | 4.0 | 6.67 / confirmed / True | False / False | 74.0 | None | None | False |
| ad_18 / scope_88 | True | 71.0 | 17 | 4.176470588235294 | 5.56 / confirmed / True | False / False | 74.0 | None | None | False |
| ad_19 / scope_88 | True | 73.0 | 24 | 3.0416666666666665 | 20.0 / confirmed / False | False / False | 74.0 | None | None | False |
| ad_22 / scope_88 | True | 72.0 | 19 | 3.789473684210526 | None / pending / None | False / True | 74.0 | None | None | False |
| ad_148 / scope_88 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_147 / scope_88 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_23 / scope_117 | True | 67.0 | 26 | 2.576923076923077 | 18.75 / confirmed / False | False / False | 87.0 | None | None | False |
| ad_21 / scope_117 | True | 53.0 | 22 | 2.409090909090909 | 4.35 / confirmed / True | False / False | 87.0 | None | None | False |
| ad_18 / scope_117 | True | 68.0 | 17 | 4.0 | 5.56 / confirmed / True | False / False | 87.0 | None | None | False |
| ad_19 / scope_117 | True | 57.0 | 19 | 3.0 | None / pending / None | False / True | 87.0 | None | None | False |
| ad_22 / scope_117 | True | 58.0 | 13 | 4.461538461538462 | 7.14 / confirmed / True | False / False | 87.0 | None | None | False |
| ad_148 / scope_117 | True | 0 | 0 | None | None / unavailable / None | False / False | 87.0 | None | None | False |
| ad_147 / scope_117 | True | 0 | 0 | None | None / unavailable / None | False / False | 87.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_21\",\"scope\":{\"scope_id\":\"scope_117\"},\"allocation_usd\":87},{\"ad_variant_id\":\"ad_23\",\"scope\":{\"scope_id\":\"scope_88\"},\"allocation_usd\":74}]"`; unallocated=$21.
Prior LLM allocations: `[{"ad_variant_id":"ad_23","allocation_usd":77,"scope":{"scope_id":"scope_88"}},{"ad_variant_id":"ad_21","allocation_usd":56,"scope":{"scope_id":"scope_88"}}]`; unallocated=$49.
Deterministic baseline: `[{"ad_variant_id":"ad_21","scope":{"scope_id":"scope_117"},"allocation_usd":87.0},{"ad_variant_id":"ad_23","scope":{"scope_id":"scope_88"},"allocation_usd":74.0}]`; unallocated=$21.0.

## case_06
Request: budget=$160.0; objective=cost_per_outcome; success_event=unique_confirmed_intended_guide_download; secondary=guide_delivery_failure_rate <= 7%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 280 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_25 / scope_02 | True | 63.0 | 14 | 4.5 | None / pending / None | False / True | 74.0 | None | None | False |
| ad_27 / scope_02 | True | 51.0 | 18 | 2.8333333333333335 | 5.26 / confirmed / True | False / False | 74.0 | None | None | False |
| ad_24 / scope_02 | True | 56.0 | 20 | 2.8 | 20.0 / confirmed / False | False / False | 74.0 | None | None | False |
| ad_26 / scope_02 | True | 76.0 | 13 | 5.846153846153846 | 7.14 / confirmed / False | False / False | 74.0 | None | None | False |
| ad_150 / scope_02 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_149 / scope_02 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_211 / scope_02 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_210 / scope_02 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_25 / scope_10 | False | 59.0 | 21 | 2.8095238095238093 | 4.55 / confirmed / True | False / False | None | None | None | False |
| ad_27 / scope_10 | False | 64.0 | 25 | 2.56 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_24 / scope_10 | False | 72.0 | 29 | 2.4827586206896552 | 3.33 / confirmed / True | False / False | None | None | None | False |
| ad_26 / scope_10 | False | 73.0 | 31 | 2.3548387096774195 | 18.42 / confirmed / False | False / False | None | None | None | False |
| ad_25 / scope_91 | False | 80.0 | 28 | 2.857142857142857 | 3.45 / confirmed / True | False / False | None | None | None | False |
| ad_27 / scope_91 | False | 74.0 | 26 | 2.8461538461538463 | 3.7 / confirmed / True | False / False | None | None | None | False |
| ad_24 / scope_91 | False | 55.0 | 31 | 1.7741935483870968 | 18.42 / confirmed / False | False / False | None | None | None | False |
| ad_26 / scope_91 | False | 54.0 | 23 | 2.347826086956522 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_25 / scope_104 | True | 69.0 | 12 | 5.75 | 7.69 / confirmed / False | False / False | 95.0 | None | None | False |
| ad_27 / scope_104 | True | 54.0 | 19 | 2.8421052631578947 | 5.0 / confirmed / True | False / False | 95.0 | None | None | False |
| ad_24 / scope_104 | True | 71.0 | 15 | 4.733333333333333 | None / pending / None | False / True | 95.0 | None | None | False |
| ad_26 / scope_104 | True | 52.0 | 20 | 2.6 | 20.0 / confirmed / False | False / False | 95.0 | None | None | False |
| ad_150 / scope_104 | True | 0 | 0 | None | None / unavailable / None | False / False | 95.0 | None | None | False |
| ad_149 / scope_104 | True | 0 | 0 | None | None / unavailable / None | False / False | 95.0 | None | None | False |
| ad_211 / scope_104 | True | 0 | 0 | None | None / unavailable / None | False / False | 95.0 | None | None | False |
| ad_210 / scope_104 | True | 0 | 0 | None | None / unavailable / None | False / False | 95.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_27\",\"scope\":{\"scope_id\":\"scope_02\"},\"allocation_usd\":74},{\"ad_variant_id\":\"ad_27\",\"scope\":{\"scope_id\":\"scope_104\"},\"allocation_usd\":86}]"`; unallocated=$0.
Prior LLM allocations: `[]`; unallocated=$160.
Deterministic baseline: `[{"ad_variant_id":"ad_27","scope":{"scope_id":"scope_02"},"allocation_usd":74.0},{"ad_variant_id":"ad_27","scope":{"scope_id":"scope_104"},"allocation_usd":86.0}]`; unallocated=$0.0.

## case_07
Request: budget=$200.0; objective=cost_per_outcome; success_event=four_distinct_lines_active_and_ports_complete; secondary=port_completion_failure_rate <= 14%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 350 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_28 / scope_31 | False | 56.0 | 17 | 3.2941176470588234 | 5.56 / confirmed / True | False / False | None | None | None | False |
| ad_30 / scope_31 | False | 56.0 | 19 | 2.9473684210526314 | 5.0 / confirmed / True | False / False | None | None | None | False |
| ad_29 / scope_31 | False | 68.0 | 21 | 3.238095238095238 | 4.55 / confirmed / True | False / False | None | None | None | False |
| ad_31 / scope_31 | False | 52.0 | 25 | 2.08 | 19.35 / confirmed / False | False / False | None | None | None | False |
| ad_28 / scope_48 | True | 73.0 | 13 | 5.615384615384615 | 7.14 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_30 / scope_48 | True | 62.0 | 5 | 12.4 | 16.67 / confirmed / False | False / False | 78.0 | None | None | False |
| ad_29 / scope_48 | True | 73.0 | 14 | 5.214285714285714 | 17.65 / confirmed / False | False / False | 78.0 | None | None | False |
| ad_31 / scope_48 | True | 70.0 | 10 | 7.0 | None / pending / None | False / True | 78.0 | None | None | False |
| ad_151 / scope_48 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_152 / scope_48 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_196 / scope_48 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_197 / scope_48 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_28 / scope_52 | False | 62.0 | 25 | 2.48 | 19.35 / confirmed / False | False / False | None | None | None | False |
| ad_30 / scope_52 | False | 59.0 | 18 | 3.2777777777777777 | 5.26 / confirmed / True | False / False | None | None | None | False |
| ad_29 / scope_52 | False | 59.0 | 21 | 2.8095238095238093 | 4.55 / confirmed / True | False / False | None | None | None | False |
| ad_31 / scope_52 | False | 50.0 | 15 | 3.3333333333333335 | 6.25 / confirmed / True | False / False | None | None | None | False |
| ad_28 / scope_92 | True | 66.0 | 14 | 4.714285714285714 | 17.65 / confirmed / False | False / False | 65.0 | None | None | False |
| ad_30 / scope_92 | True | 69.0 | 7 | 9.857142857142858 | 12.5 / confirmed / True | False / False | 65.0 | None | None | False |
| ad_29 / scope_92 | True | 73.0 | 8 | 9.125 | None / pending / None | False / True | 65.0 | None | None | False |
| ad_31 / scope_92 | True | 66.0 | 13 | 5.076923076923077 | 7.14 / confirmed / True | False / False | 65.0 | None | None | False |
| ad_151 / scope_92 | True | 0 | 0 | None | None / unavailable / None | False / False | 65.0 | None | None | False |
| ad_152 / scope_92 | True | 0 | 0 | None | None / unavailable / None | False / False | 65.0 | None | None | False |
| ad_196 / scope_92 | True | 0 | 0 | None | None / unavailable / None | False / False | 65.0 | None | None | False |
| ad_197 / scope_92 | True | 0 | 0 | None | None / unavailable / None | False / False | 65.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_31\",\"scope\":{\"scope_id\":\"scope_92\"},\"allocation_usd\":65},{\"ad_variant_id\":\"ad_28\",\"scope\":{\"scope_id\":\"scope_48\"},\"allocation_usd\":78}]"`; unallocated=$57.
Prior LLM allocations: `[{"ad_variant_id":"ad_31","allocation_usd":66,"scope":{"scope_id":"scope_92"}},{"ad_variant_id":"ad_30","allocation_usd":66,"scope":{"scope_id":"scope_92"}},{"ad_variant_id":"ad_31","allocation_usd":70,"scope":{"scope_id":"scope_48"}},{"ad_variant_id":"ad_30","allocation_usd":62,"scope":{"scope_id":"scope_48"}}]`; unallocated=$0.
Deterministic baseline: `[{"ad_variant_id":"ad_31","scope":{"scope_id":"scope_92"},"allocation_usd":65.0},{"ad_variant_id":"ad_28","scope":{"scope_id":"scope_48"},"allocation_usd":78.0}]`; unallocated=$57.0.

## case_08
Request: budget=$131.0; objective=cost_per_outcome; success_event=retained_eligible_stack_case_order; secondary=compatible_case_return_rate <= 9%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 230 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_36 / scope_05 | False | 78.0 | 20 | 3.9 | 4.76 / confirmed / True | False / False | None | None | None | False |
| ad_32 / scope_05 | False | 65.0 | 28 | 2.3214285714285716 | 20.0 / confirmed / False | False / False | None | None | None | False |
| ad_35 / scope_05 | False | 67.0 | 16 | 4.1875 | 5.88 / confirmed / True | False / False | None | None | None | False |
| ad_34 / scope_05 | False | 82.0 | 22 | 3.727272727272727 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_33 / scope_05 | False | 66.0 | 25 | 2.64 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_36 / scope_24 | True | 50.0 | 20 | 2.5 | 20.0 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_32 / scope_24 | True | 70.0 | 10 | 7.0 | 9.09 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_35 / scope_24 | True | 70.0 | 15 | 4.666666666666667 | 6.25 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_34 / scope_24 | True | 64.0 | 12 | 5.333333333333333 | None / pending / None | False / True | 0.0 | None | None | False |
| ad_33 / scope_24 | True | 59.0 | 7 | 8.428571428571429 | 12.5 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_153 / scope_24 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_36 / scope_51 | False | 52.0 | 23 | 2.260869565217391 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_32 / scope_51 | False | 69.0 | 20 | 3.45 | 4.76 / confirmed / True | False / False | None | None | None | False |
| ad_35 / scope_51 | False | 71.0 | 30 | 2.3666666666666667 | 18.92 / confirmed / False | False / False | None | None | None | False |
| ad_34 / scope_51 | False | 66.0 | 18 | 3.6666666666666665 | 5.26 / confirmed / True | False / False | None | None | None | False |
| ad_33 / scope_51 | False | 73.0 | 25 | 2.92 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_36 / scope_119 | True | 51.0 | 15 | 3.4 | 6.25 / confirmed / True | False / False | 82.0 | None | None | False |
| ad_32 / scope_119 | True | 77.0 | 12 | 6.416666666666667 | None / pending / None | False / True | 82.0 | None | None | False |
| ad_35 / scope_119 | True | 64.0 | 20 | 3.2 | 20.0 / confirmed / False | False / False | 82.0 | None | None | False |
| ad_34 / scope_119 | True | 70.0 | 8 | 8.75 | 11.11 / confirmed / False | False / False | 82.0 | None | None | False |
| ad_33 / scope_119 | True | 61.0 | 10 | 6.1 | 9.09 / confirmed / False | False / False | 82.0 | None | None | False |
| ad_153 / scope_119 | True | 0 | 0 | None | None / unavailable / None | False / False | 82.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_36\",\"scope\":{\"scope_id\":\"scope_119\"},\"allocation_usd\":82}]"`; unallocated=$49.
Prior LLM allocations: `[]`; unallocated=$131.
Deterministic baseline: `[{"ad_variant_id":"ad_36","scope":{"scope_id":"scope_119"},"allocation_usd":82.0}]`; unallocated=$49.0.

## case_09
Request: budget=$200.0; objective=cost_per_outcome; success_event=first_completed_eligible_trade_in_estimate; secondary=trade_in_estimate_disqualification_rate <= 12%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 390 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_37 / scope_11 | False | 58.0 | 32 | 1.8125 | 20.0 / confirmed / False | False / False | None | None | None | False |
| ad_40 / scope_11 | False | 72.0 | 26 | 2.769230769230769 | 3.7 / confirmed / True | False / False | None | None | None | False |
| ad_38 / scope_11 | False | 52.0 | 23 | 2.260869565217391 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_39 / scope_11 | False | 74.0 | 27 | 2.740740740740741 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_37 / scope_65 | False | 72.0 | 28 | 2.5714285714285716 | 3.45 / confirmed / True | False / False | None | None | None | False |
| ad_40 / scope_65 | False | 75.0 | 31 | 2.4193548387096775 | 18.42 / confirmed / False | False / False | None | None | None | False |
| ad_38 / scope_65 | False | 65.0 | 23 | 2.8260869565217392 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_39 / scope_65 | False | 67.0 | 25 | 2.68 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_37 / scope_90 | True | 56.0 | 20 | 2.8 | 20.0 / confirmed / False | False / False | 66.0 | None | None | False |
| ad_40 / scope_90 | True | 73.0 | 17 | 4.294117647058823 | 5.56 / confirmed / True | False / False | 66.0 | None | None | False |
| ad_38 / scope_90 | True | 58.0 | 13 | 4.461538461538462 | 7.14 / confirmed / True | False / False | 66.0 | None | None | False |
| ad_39 / scope_90 | True | 64.0 | 15 | 4.266666666666667 | None / pending / None | False / True | 66.0 | None | None | False |
| ad_154 / scope_90 | True | 0 | 0 | None | None / unavailable / None | False / False | 66.0 | None | None | False |
| ad_155 / scope_90 | True | 0 | 0 | None | None / unavailable / None | False / False | 66.0 | None | None | False |
| ad_214 / scope_90 | True | 0 | 0 | None | None / unavailable / None | False / False | 66.0 | None | None | False |
| ad_215 / scope_90 | True | 0 | 0 | None | None / unavailable / None | False / False | 66.0 | None | None | False |
| ad_37 / scope_118 | True | 52.0 | 20 | 2.6 | 20.0 / confirmed / False | False / False | 98.0 | None | None | False |
| ad_40 / scope_118 | True | 50.0 | 13 | 3.8461538461538463 | 7.14 / confirmed / True | False / False | 98.0 | None | None | False |
| ad_38 / scope_118 | True | 59.0 | 18 | 3.2777777777777777 | 5.26 / confirmed / True | False / False | 98.0 | None | None | False |
| ad_39 / scope_118 | True | 59.0 | 15 | 3.933333333333333 | None / pending / None | False / True | 98.0 | None | None | False |
| ad_154 / scope_118 | True | 0 | 0 | None | None / unavailable / None | False / False | 98.0 | None | None | False |
| ad_155 / scope_118 | True | 0 | 0 | None | None / unavailable / None | False / False | 98.0 | None | None | False |
| ad_214 / scope_118 | True | 0 | 0 | None | None / unavailable / None | False / False | 98.0 | None | None | False |
| ad_215 / scope_118 | True | 0 | 0 | None | None / unavailable / None | False / False | 98.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_38\",\"scope\":{\"scope_id\":\"scope_118\"},\"allocation_usd\":98},{\"ad_variant_id\":\"ad_40\",\"scope\":{\"scope_id\":\"scope_90\"},\"allocation_usd\":66}]"`; unallocated=$36.
Prior LLM allocations: `[]`; unallocated=$200.
Deterministic baseline: `[{"ad_variant_id":"ad_38","scope":{"scope_id":"scope_118"},"allocation_usd":98.0},{"ad_variant_id":"ad_40","scope":{"scope_id":"scope_90"},"allocation_usd":66.0}]`; unallocated=$36.0.

## case_10
Request: budget=$177.0; objective=cost_per_outcome; success_event=retained_eligible_fold8_switcher_order; secondary=fold8_switcher_return_rate <= 8%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 310 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_41 / scope_01 | False | 61.0 | 20 | 3.05 | 4.76 / confirmed / True | False / False | None | None | None | False |
| ad_42 / scope_01 | False | 54.0 | 17 | 3.176470588235294 | 5.56 / confirmed / True | False / False | None | None | None | False |
| ad_45 / scope_01 | False | 59.0 | 26 | 2.269230769230769 | 18.75 / confirmed / False | False / False | None | None | None | False |
| ad_43 / scope_01 | False | 68.0 | 22 | 3.090909090909091 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_41 / scope_36 | True | 64.0 | 13 | 4.923076923076923 | 7.14 / confirmed / True | False / False | 77.0 | None | None | False |
| ad_42 / scope_36 | True | 59.0 | 7 | 8.428571428571429 | 12.5 / confirmed / False | False / False | 77.0 | None | None | False |
| ad_45 / scope_36 | True | 77.0 | 9 | 8.555555555555555 | None / pending / None | False / True | 77.0 | None | None | False |
| ad_43 / scope_36 | True | 62.0 | 17 | 3.6470588235294117 | 19.05 / confirmed / False | False / False | 77.0 | None | None | False |
| ad_156 / scope_36 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_195 / scope_36 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_194 / scope_36 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_41 / scope_42 | True | 64.0 | 14 | 4.571428571428571 | 6.67 / confirmed / True | False / False | 103.0 | None | None | False |
| ad_42 / scope_42 | True | 52.0 | 17 | 3.0588235294117645 | 19.05 / confirmed / False | False / False | 103.0 | None | None | False |
| ad_45 / scope_42 | True | 62.0 | 6 | 10.333333333333334 | 14.29 / confirmed / False | False / False | 103.0 | None | None | False |
| ad_43 / scope_42 | True | 66.0 | 9 | 7.333333333333333 | None / pending / None | False / True | 103.0 | None | None | False |
| ad_156 / scope_42 | True | 0 | 0 | None | None / unavailable / None | False / False | 103.0 | None | None | False |
| ad_195 / scope_42 | True | 0 | 0 | None | None / unavailable / None | False / False | 103.0 | None | None | False |
| ad_194 / scope_42 | True | 0 | 0 | None | None / unavailable / None | False / False | 103.0 | None | None | False |
| ad_41 / scope_45 | False | 56.0 | 27 | 2.074074074074074 | 18.18 / confirmed / False | False / False | None | None | None | False |
| ad_42 / scope_45 | False | 58.0 | 18 | 3.2222222222222223 | 5.26 / confirmed / True | False / False | None | None | None | False |
| ad_45 / scope_45 | False | 67.0 | 22 | 3.0454545454545454 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_43 / scope_45 | False | 63.0 | 20 | 3.15 | 4.76 / confirmed / True | False / False | None | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_41\",\"scope\":{\"scope_id\":\"scope_42\"},\"allocation_usd\":103},{\"ad_variant_id\":\"ad_41\",\"scope\":{\"scope_id\":\"scope_36\"},\"allocation_usd\":74}]"`; unallocated=$0.
Prior LLM allocations: `[{"ad_variant_id":"ad_41","allocation_usd":64,"scope":{"scope_id":"scope_42"}},{"ad_variant_id":"ad_42","allocation_usd":52,"scope":{"scope_id":"scope_42"}},{"ad_variant_id":"ad_43","allocation_usd":66,"scope":{"scope_id":"scope_42"}},{"ad_variant_id":"ad_45","allocation_usd":62,"scope":{"scope_id":"scope_42"}},{"ad_variant_id":"ad_41","allocation_usd":64,"scope":{"scope_id":"scope_36"}},{"ad_variant_id":"ad_42","allocation_usd":59,"scope":{"scope_id":"scope_36"}},{"ad_variant_id":"ad_43","allocation_usd":62,"scope":{"scope_id":"scope_36"}},{"ad_variant_id":"ad_45","allocation_usd":77,"scope":{"scope_id":"scope_36"}}]`; unallocated=$0.
Deterministic baseline: `[{"ad_variant_id":"ad_41","scope":{"scope_id":"scope_42"},"allocation_usd":103.0},{"ad_variant_id":"ad_41","scope":{"scope_id":"scope_36"},"allocation_usd":74.0}]`; unallocated=$0.0.

## case_11
Request: budget=$200.0; objective=cost_per_outcome; success_event=unique_confirmed_ai_factory_guide_download; secondary=ai_factory_guide_delivery_success_rate >= 92%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 400 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_49 / scope_17 | True | 68.0 | 10 | 6.8 | 90.91 / confirmed / False | False / False | 78.0 | None | None | False |
| ad_47 / scope_17 | True | 56.0 | 15 | 3.7333333333333334 | 93.75 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_48 / scope_17 | True | 81.0 | 20 | 4.05 | 80.0 / confirmed / False | False / False | 78.0 | None | None | False |
| ad_46 / scope_17 | True | 56.0 | 13 | 4.3076923076923075 | None / pending / None | False / True | 78.0 | None | None | False |
| ad_158 / scope_17 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_157 / scope_17 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_49 / scope_21 | False | 77.0 | 28 | 2.75 | 80.0 / confirmed / False | False / False | None | None | None | False |
| ad_47 / scope_21 | False | 59.0 | 21 | 2.8095238095238093 | 95.45 / confirmed / True | False / False | None | None | None | False |
| ad_48 / scope_21 | False | 58.0 | 22 | 2.6363636363636362 | 95.65 / confirmed / True | False / False | None | None | None | False |
| ad_46 / scope_21 | False | 69.0 | 26 | 2.6538461538461537 | 96.3 / confirmed / True | False / False | None | None | None | False |
| ad_49 / scope_44 | False | 77.0 | 30 | 2.566666666666667 | 81.08 / confirmed / False | False / False | None | None | None | False |
| ad_47 / scope_44 | False | 52.0 | 27 | 1.9259259259259258 | 96.43 / confirmed / True | False / False | None | None | None | False |
| ad_48 / scope_44 | False | 82.0 | 22 | 3.727272727272727 | 95.65 / confirmed / True | False / False | None | None | None | False |
| ad_46 / scope_44 | False | 52.0 | 19 | 2.736842105263158 | 95.0 / confirmed / True | False / False | None | None | None | False |
| ad_49 / scope_96 | True | 77.0 | 10 | 7.7 | 90.91 / confirmed / False | False / False | 66.0 | None | None | False |
| ad_47 / scope_96 | True | 81.0 | 19 | 4.2631578947368425 | 82.61 / confirmed / False | False / False | 66.0 | None | None | False |
| ad_48 / scope_96 | True | 74.0 | 16 | 4.625 | 94.12 / confirmed / True | False / False | 66.0 | None | None | False |
| ad_46 / scope_96 | True | 61.0 | 14 | 4.357142857142857 | None / pending / None | False / True | 66.0 | None | None | False |
| ad_158 / scope_96 | True | 0 | 0 | None | None / unavailable / None | False / False | 66.0 | None | None | False |
| ad_157 / scope_96 | True | 0 | 0 | None | None / unavailable / None | False / False | 66.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_47\",\"scope\":{\"scope_id\":\"scope_17\"},\"allocation_usd\":78},{\"ad_variant_id\":\"ad_48\",\"scope\":{\"scope_id\":\"scope_96\"},\"allocation_usd\":66}]"`; unallocated=$56.
Prior LLM allocations: `[{"ad_variant_id":"ad_48","allocation_usd":100,"scope":{"scope_id":"scope_96"}}]`; unallocated=$100.
Deterministic baseline: `[{"ad_variant_id":"ad_47","scope":{"scope_id":"scope_17"},"allocation_usd":78.0},{"ad_variant_id":"ad_48","scope":{"scope_id":"scope_96"},"allocation_usd":66.0}]`; unallocated=$56.0.

## case_12
Request: budget=$125.0; objective=net_value; success_event=retained_eligible_playset_order; secondary=playset_return_rate <= 13%; outcome_value=26.0; incentive=; testing allowance text=['- **Testing allowance** Up to USD 220 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_52 / scope_41 | False | 71.0 | 27 | 631.0 | 18.18 / confirmed / False | False / False | None | None | None | False |
| ad_53 / scope_41 | False | 53.0 | 23 | 545.0 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_50 / scope_41 | False | 78.0 | 19 | 416.0 | 5.0 / confirmed / True | False / False | None | None | None | False |
| ad_51 / scope_41 | False | 71.0 | 25 | 579.0 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_52 / scope_46 | True | 80.0 | 12 | 232.0 | None / pending / None | False / True | 89.0 | None | None | False |
| ad_53 / scope_46 | True | 73.0 | 16 | 343.0 | 5.88 / confirmed / True | False / False | 89.0 | None | None | False |
| ad_50 / scope_46 | True | 58.0 | 8 | 150.0 | 11.11 / confirmed / True | False / False | 89.0 | None | None | False |
| ad_51 / scope_46 | True | 58.0 | 19 | 436.0 | 17.39 / confirmed / False | False / False | 89.0 | None | None | False |
| ad_159 / scope_46 | True | 0 | 0 | 0.0 | None / unavailable / None | False / False | 89.0 | None | None | False |
| ad_52 / scope_101 | True | 72.0 | 13 | 266.0 | None / pending / None | False / True | 75.0 | None | None | False |
| ad_53 / scope_101 | True | 61.0 | 15 | 329.0 | 6.25 / confirmed / True | False / False | 75.0 | None | None | False |
| ad_50 / scope_101 | True | 76.0 | 8 | 132.0 | 11.11 / confirmed / True | False / False | 75.0 | None | None | False |
| ad_51 / scope_101 | True | 76.0 | 18 | 392.0 | 18.18 / confirmed / False | False / False | 75.0 | None | None | False |
| ad_159 / scope_101 | True | 0 | 0 | 0.0 | None / unavailable / None | False / False | 75.0 | None | None | False |
| ad_52 / scope_102 | False | 69.0 | 20 | 451.0 | 4.76 / confirmed / True | False / False | None | None | None | False |
| ad_53 / scope_102 | False | 64.0 | 21 | 482.0 | 4.55 / confirmed / True | False / False | None | None | None | False |
| ad_50 / scope_102 | False | 69.0 | 26 | 607.0 | 3.7 / confirmed / True | False / False | None | None | None | False |
| ad_51 / scope_102 | False | 79.0 | 27 | 623.0 | 18.18 / confirmed / False | False / False | None | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_53\",\"scope\":{\"scope_id\":\"scope_101\"},\"allocation_usd\":75},{\"ad_variant_id\":\"ad_53\",\"scope\":{\"scope_id\":\"scope_46\"},\"allocation_usd\":50}]"`; unallocated=$0.
Prior LLM allocations: `[]`; unallocated=$125.
Deterministic baseline: `[{"ad_variant_id":"ad_53","scope":{"scope_id":"scope_101"},"allocation_usd":75.0},{"ad_variant_id":"ad_53","scope":{"scope_id":"scope_46"},"allocation_usd":50.0}]`; unallocated=$0.0.

## case_13
Request: budget=$200.0; objective=cost_per_outcome; success_event=attended_qualified_token_spend_demo; secondary=qualified_demo_no_show_rate <= 15%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 380 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_57 / scope_25 | True | 55.0 | 7 | 7.857142857142857 | None / pending / None | False / True | 85.0 | None | None | False |
| ad_54 / scope_25 | True | 79.0 | 14 | 5.642857142857143 | None / pending / None | False / True | 85.0 | None | None | False |
| ad_56 / scope_25 | True | 72.0 | 9 | 8.0 | None / pending / None | False / True | 85.0 | None | None | False |
| ad_55 / scope_25 | True | 79.0 | 12 | 6.583333333333333 | None / pending / None | False / True | 85.0 | None | None | False |
| ad_161 / scope_25 | True | 0 | 0 | None | None / unavailable / None | False / False | 85.0 | None | None | False |
| ad_160 / scope_25 | True | 0 | 0 | None | None / unavailable / None | False / False | 85.0 | None | None | False |
| ad_57 / scope_60 | False | 76.0 | 20 | 3.8 | 4.76 / confirmed / True | False / False | None | None | None | False |
| ad_54 / scope_60 | False | 77.0 | 23 | 3.347826086956522 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_56 / scope_60 | False | 60.0 | 26 | 2.3076923076923075 | 18.75 / confirmed / False | False / False | None | None | None | False |
| ad_55 / scope_60 | False | 60.0 | 17 | 3.5294117647058822 | 5.56 / confirmed / True | False / False | None | None | None | False |
| ad_57 / scope_105 | True | 75.0 | 16 | 4.6875 | 25.0 / confirmed / False | False / False | 69.0 | None | None | False |
| ad_54 / scope_105 | True | 60.0 | 7 | 8.571428571428571 | 25.0 / confirmed / False | False / False | 69.0 | None | None | False |
| ad_56 / scope_105 | True | 65.0 | 8 | 8.125 | None / pending / None | False / True | 69.0 | None | None | False |
| ad_55 / scope_105 | True | 77.0 | 13 | 5.923076923076923 | 28.57 / confirmed / False | False / False | 69.0 | None | None | False |
| ad_161 / scope_105 | True | 0 | 0 | None | None / unavailable / None | False / False | 69.0 | None | None | False |
| ad_160 / scope_105 | True | 0 | 0 | None | None / unavailable / None | False / False | 69.0 | None | None | False |
| ad_57 / scope_112 | False | 82.0 | 15 | 5.466666666666667 | 6.25 / confirmed / True | False / False | None | None | None | False |
| ad_54 / scope_112 | False | 59.0 | 25 | 2.36 | 19.35 / confirmed / False | False / False | None | None | None | False |
| ad_56 / scope_112 | False | 65.0 | 23 | 2.8260869565217392 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_55 / scope_112 | False | 82.0 | 20 | 4.1 | 4.76 / confirmed / True | False / False | None | None | None | False |

Expected allocations: `"[]"`; unallocated=$200.
Prior LLM allocations: `[{"ad_variant_id":"ad_54","allocation_usd":60,"scope":{"scope_id":"scope_105"}},{"ad_variant_id":"ad_55","allocation_usd":79,"scope":{"scope_id":"scope_105"}}]`; unallocated=$61.
Deterministic baseline: `[]`; unallocated=$200.0.

## case_14
Request: budget=$160.0; objective=cost_per_outcome; success_event=first_confirmed_two_channel_cross_post; secondary=two_channel_publish_success_rate >= 89%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 280 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_59 / scope_14 | True | 51.0 | 12 | 4.25 | None / pending / None | False / True | 88.0 | None | None | False |
| ad_62 / scope_14 | True | 55.0 | 9 | 6.111111111111111 | 90.0 / confirmed / True | False / False | 88.0 | None | None | False |
| ad_58 / scope_14 | True | 55.0 | 19 | 2.8947368421052633 | 82.61 / confirmed / False | False / False | 88.0 | None | None | False |
| ad_61 / scope_14 | True | 54.0 | 7 | 7.714285714285714 | 87.5 / confirmed / False | False / False | 88.0 | None | None | False |
| ad_60 / scope_14 | True | 69.0 | 16 | 4.3125 | 94.12 / confirmed / True | False / False | 88.0 | None | None | False |
| ad_163 / scope_14 | True | 0 | 0 | None | None / unavailable / None | False / False | 88.0 | None | None | False |
| ad_162 / scope_14 | True | 0 | 0 | None | None / unavailable / None | False / False | 88.0 | None | None | False |
| ad_59 / scope_37 | False | 75.0 | 20 | 3.75 | 95.24 / confirmed / True | False / False | None | None | None | False |
| ad_62 / scope_37 | False | 63.0 | 23 | 2.739130434782609 | 95.83 / confirmed / True | False / False | None | None | None | False |
| ad_58 / scope_37 | False | 70.0 | 26 | 2.6923076923076925 | 96.3 / confirmed / True | False / False | None | None | None | False |
| ad_61 / scope_37 | False | 63.0 | 29 | 2.1724137931034484 | 80.56 / confirmed / False | False / False | None | None | None | False |
| ad_60 / scope_37 | False | 67.0 | 16 | 4.1875 | 94.12 / confirmed / True | False / False | None | None | None | False |
| ad_59 / scope_57 | True | 73.0 | 17 | 4.294117647058823 | 94.44 / confirmed / True | False / False | 69.0 | None | None | False |
| ad_62 / scope_57 | True | 79.0 | 14 | 5.642857142857143 | None / pending / None | False / True | 69.0 | None | None | False |
| ad_58 / scope_57 | True | 62.0 | 20 | 3.1 | 80.0 / confirmed / False | False / False | 69.0 | None | None | False |
| ad_61 / scope_57 | True | 62.0 | 7 | 8.857142857142858 | 87.5 / confirmed / False | False / False | 69.0 | None | None | False |
| ad_60 / scope_57 | True | 77.0 | 11 | 7.0 | 91.67 / confirmed / True | False / False | 69.0 | None | None | False |
| ad_163 / scope_57 | True | 0 | 0 | None | None / unavailable / None | False / False | 69.0 | None | None | False |
| ad_162 / scope_57 | True | 0 | 0 | None | None / unavailable / None | False / False | 69.0 | None | None | False |
| ad_59 / scope_108 | False | 79.0 | 21 | 3.761904761904762 | 95.45 / confirmed / True | False / False | None | None | None | False |
| ad_62 / scope_108 | False | 59.0 | 22 | 2.6818181818181817 | 95.65 / confirmed / True | False / False | None | None | None | False |
| ad_58 / scope_108 | False | 69.0 | 18 | 3.8333333333333335 | 94.74 / confirmed / True | False / False | None | None | None | False |
| ad_61 / scope_108 | False | 77.0 | 25 | 3.08 | 96.15 / confirmed / True | False / False | None | None | None | False |
| ad_60 / scope_108 | False | 52.0 | 29 | 1.793103448275862 | 80.56 / confirmed / False | False / False | None | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_59\",\"scope\":{\"scope_id\":\"scope_57\"},\"allocation_usd\":69},{\"ad_variant_id\":\"ad_60\",\"scope\":{\"scope_id\":\"scope_14\"},\"allocation_usd\":88}]"`; unallocated=$3.
Prior LLM allocations: `[]`; unallocated=$160.
Deterministic baseline: `[{"ad_variant_id":"ad_59","scope":{"scope_id":"scope_57"},"allocation_usd":69.0},{"ad_variant_id":"ad_60","scope":{"scope_id":"scope_14"},"allocation_usd":88.0}]`; unallocated=$3.0.

## case_15
Request: budget=$171.0; objective=cost_per_outcome; success_event=eligible_attributed_first_app_open; secondary=first_session_eligibility_rejection_rate <= 5%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 300 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_66 / scope_39 | False | 77.0 | 32 | 2.40625 | 20.0 / confirmed / False | False / False | None | None | None | False |
| ad_65 / scope_39 | False | 82.0 | 23 | 3.5652173913043477 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_64 / scope_39 | False | 51.0 | 29 | 1.7586206896551724 | 3.33 / confirmed / True | False / False | None | None | None | False |
| ad_63 / scope_39 | False | 78.0 | 24 | 3.25 | 4.0 / confirmed / True | False / False | None | None | None | False |
| ad_66 / scope_58 | False | 52.0 | 25 | 2.08 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_65 / scope_58 | False | 67.0 | 22 | 3.0454545454545454 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_64 / scope_58 | False | 61.0 | 30 | 2.033333333333333 | 18.92 / confirmed / False | False / False | None | None | None | False |
| ad_63 / scope_58 | False | 57.0 | 28 | 2.0357142857142856 | 3.45 / confirmed / True | False / False | None | None | None | False |
| ad_66 / scope_73 | True | 80.0 | 16 | 5.0 | None / pending / None | False / True | 0.0 | None | None | False |
| ad_65 / scope_73 | True | 68.0 | 19 | 3.5789473684210527 | 5.0 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_64 / scope_73 | True | 54.0 | 21 | 2.5714285714285716 | 19.23 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_63 / scope_73 | True | 74.0 | 12 | 6.166666666666667 | 7.69 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_165 / scope_73 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_164 / scope_73 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_66 / scope_99 | True | 79.0 | 22 | 3.590909090909091 | 18.52 / confirmed / False | False / False | 70.0 | None | None | False |
| ad_65 / scope_99 | True | 64.0 | 16 | 4.0 | None / pending / None | False / True | 70.0 | None | None | False |
| ad_64 / scope_99 | True | 82.0 | 12 | 6.833333333333333 | 7.69 / confirmed / False | False / False | 70.0 | None | None | False |
| ad_63 / scope_99 | True | 62.0 | 18 | 3.4444444444444446 | 4.0 / confirmed / True | False / False | 70.0 | None | None | False |
| ad_165 / scope_99 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |
| ad_164 / scope_99 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_63\",\"scope\":{\"scope_id\":\"scope_99\"},\"allocation_usd\":70}]"`; unallocated=$101.
Prior LLM allocations: `[{"ad_variant_id":"ad_65","allocation_usd":68,"scope":{"scope_id":"scope_73"}},{"ad_variant_id":"ad_64","allocation_usd":54,"scope":{"scope_id":"scope_73"}}]`; unallocated=$49.
Deterministic baseline: `[{"ad_variant_id":"ad_63","scope":{"scope_id":"scope_99"},"allocation_usd":70.0}]`; unallocated=$101.0.

## case_16
Request: budget=$200.0; objective=cost_per_outcome; success_event=fulfilled_featured_multipack_order; secondary=multipack_stock_cancellation_rate <= 10%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 360 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_67 / scope_30 | False | 70.0 | 29 | 2.413793103448276 | 19.44 / confirmed / False | False / False | None | None | None | False |
| ad_70 / scope_30 | False | 77.0 | 25 | 3.08 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_68 / scope_30 | False | 57.0 | 21 | 2.7142857142857144 | 4.55 / confirmed / True | False / False | None | None | None | False |
| ad_69 / scope_30 | False | 80.0 | 28 | 2.857142857142857 | 3.45 / confirmed / True | False / False | None | None | None | False |
| ad_67 / scope_77 | False | 59.0 | 22 | 2.6818181818181817 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_70 / scope_77 | False | 72.0 | 27 | 2.6666666666666665 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_68 / scope_77 | False | 52.0 | 23 | 2.260869565217391 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_69 / scope_77 | False | 52.0 | 29 | 1.793103448275862 | 19.44 / confirmed / False | False / False | None | None | None | False |
| ad_67 / scope_93 | True | 52.0 | 13 | 4.0 | None / pending / None | False / True | 75.0 | None | None | False |
| ad_70 / scope_93 | True | 73.0 | 11 | 6.636363636363637 | 8.33 / confirmed / True | False / False | 75.0 | None | None | False |
| ad_68 / scope_93 | True | 67.0 | 20 | 3.35 | 20.0 / confirmed / False | False / False | 75.0 | None | None | False |
| ad_69 / scope_93 | True | 58.0 | 16 | 3.625 | 5.88 / confirmed / True | False / False | 75.0 | 30.0 | None | True |
| ad_166 / scope_93 | True | 0 | 0 | None | None / unavailable / None | False / False | 75.0 | None | None | False |
| ad_67 / scope_121 | True | 59.0 | 20 | 2.95 | 20.0 / confirmed / False | False / False | 89.0 | None | None | False |
| ad_70 / scope_121 | True | 82.0 | 18 | 4.555555555555555 | 5.26 / confirmed / True | False / False | 89.0 | None | None | False |
| ad_68 / scope_121 | True | 76.0 | 12 | 6.333333333333333 | 7.69 / confirmed / True | False / False | 89.0 | None | None | False |
| ad_69 / scope_121 | True | 61.0 | 14 | 4.357142857142857 | None / pending / None | False / True | 89.0 | None | None | False |
| ad_166 / scope_121 | True | 0 | 0 | None | None / unavailable / None | False / False | 89.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_69\",\"scope\":{\"scope_id\":\"scope_93\"},\"allocation_usd\":30},{\"ad_variant_id\":\"ad_70\",\"scope\":{\"scope_id\":\"scope_121\"},\"allocation_usd\":89},{\"ad_variant_id\":\"ad_70\",\"scope\":{\"scope_id\":\"scope_93\"},\"allocation_usd\":45}]"`; unallocated=$36.
Prior LLM allocations: `[]`; unallocated=$200.
Deterministic baseline: `[{"ad_variant_id":"ad_69","scope":{"scope_id":"scope_93"},"allocation_usd":30.0},{"ad_variant_id":"ad_70","scope":{"scope_id":"scope_121"},"allocation_usd":89.0},{"ad_variant_id":"ad_70","scope":{"scope_id":"scope_93"},"allocation_usd":45.0}]`; unallocated=$36.0.

## case_17
Request: budget=$128.0; objective=cost_per_outcome; success_event=verified_eligible_in_store_purchase; secondary=parlour_code_rejection_rate <= 12%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 220 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_73 / scope_13 | False | 62.0 | 33 | 1.878787878787879 | 19.51 / confirmed / False | False / False | None | None | None | False |
| ad_74 / scope_13 | False | 60.0 | 25 | 2.4 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_72 / scope_13 | False | 77.0 | 28 | 2.75 | 3.45 / confirmed / True | False / False | None | None | None | False |
| ad_71 / scope_13 | False | 61.0 | 24 | 2.5416666666666665 | 4.0 / confirmed / True | False / False | None | None | None | False |
| ad_73 / scope_63 | True | 52.0 | 13 | 4.0 | 7.14 / confirmed / True | False / False | 71.0 | None | None | False |
| ad_74 / scope_63 | True | 63.0 | 16 | 3.9375 | None / pending / None | False / True | 71.0 | None | None | False |
| ad_72 / scope_63 | True | 69.0 | 23 | 3.0 | 17.86 / confirmed / False | False / False | 71.0 | 0.0 | None | True |
| ad_71 / scope_63 | True | 68.0 | 20 | 3.4 | 4.76 / confirmed / True | False / False | 71.0 | None | None | False |
| ad_167 / scope_63 | True | 0 | 0 | None | None / unavailable / None | False / False | 71.0 | None | None | False |
| ad_188 / scope_63 | True | 0 | 0 | None | None / unavailable / None | False / False | 71.0 | None | None | False |
| ad_73 / scope_84 | False | 70.0 | 30 | 2.3333333333333335 | 3.23 / confirmed / True | False / False | None | None | None | False |
| ad_74 / scope_84 | False | 77.0 | 33 | 2.3333333333333335 | 19.51 / confirmed / False | False / False | None | None | None | False |
| ad_72 / scope_84 | False | 54.0 | 27 | 2.0 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_71 / scope_84 | False | 75.0 | 23 | 3.260869565217391 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_73 / scope_114 | True | 56.0 | 18 | 3.111111111111111 | 5.26 / confirmed / True | False / False | 69.0 | None | None | False |
| ad_74 / scope_114 | True | 66.0 | 13 | 5.076923076923077 | 7.14 / confirmed / True | False / False | 69.0 | 0.0 | None | True |
| ad_72 / scope_114 | True | 73.0 | 22 | 3.3181818181818183 | 18.52 / confirmed / False | False / False | 69.0 | None | None | False |
| ad_71 / scope_114 | True | 62.0 | 17 | 3.6470588235294117 | None / pending / None | False / True | 69.0 | 0.0 | None | True |
| ad_167 / scope_114 | True | 0 | 0 | None | None / unavailable / None | False / False | 69.0 | None | None | False |
| ad_188 / scope_114 | True | 0 | 0 | None | None / unavailable / None | False / False | 69.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_73\",\"scope\":{\"scope_id\":\"scope_114\"},\"allocation_usd\":69},{\"ad_variant_id\":\"ad_71\",\"scope\":{\"scope_id\":\"scope_63\"},\"allocation_usd\":59}]"`; unallocated=$0.
Prior LLM allocations: `[]`; unallocated=$128.
Deterministic baseline: `[{"ad_variant_id":"ad_73","scope":{"scope_id":"scope_114"},"allocation_usd":69.0},{"ad_variant_id":"ad_71","scope":{"scope_id":"scope_63"},"allocation_usd":59.0}]`; unallocated=$0.0.

## case_18
Request: budget=$200.0; objective=cost_per_outcome; success_event=attended_eligible_kangoo_e_tech_test_drive; secondary=dealer_no_show_rate <= 18%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 420 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_79 / scope_12 | True | 79.0 | 15 | 5.266666666666667 | 16.67 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_75 / scope_12 | True | 78.0 | 10 | 7.8 | None / pending / None | False / True | 78.0 | None | None | False |
| ad_76 / scope_12 | True | 50.0 | 13 | 3.8461538461538463 | 7.14 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_80 / scope_12 | True | 71.0 | 6 | 11.833333333333334 | 14.29 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_168 / scope_12 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_169 / scope_12 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_79 / scope_16 | False | 51.0 | 25 | 2.04 | 19.35 / confirmed / False | False / False | None | None | None | False |
| ad_75 / scope_16 | False | 50.0 | 22 | 2.272727272727273 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_76 / scope_16 | False | 66.0 | 16 | 4.125 | 5.88 / confirmed / True | False / False | None | None | None | False |
| ad_80 / scope_16 | False | 58.0 | 19 | 3.0526315789473686 | 5.0 / confirmed / True | False / False | None | None | None | False |
| ad_79 / scope_20 | False | 67.0 | 23 | 2.9130434782608696 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_75 / scope_20 | False | 65.0 | 19 | 3.4210526315789473 | 5.0 / confirmed / True | False / False | None | None | None | False |
| ad_76 / scope_20 | False | 55.0 | 17 | 3.235294117647059 | 5.56 / confirmed / True | False / False | None | None | None | False |
| ad_80 / scope_20 | False | 62.0 | 26 | 2.3846153846153846 | 18.75 / confirmed / False | False / False | None | None | None | False |
| ad_79 / scope_122 | True | 77.0 | 7 | 11.0 | 12.5 / confirmed / True | False / False | 68.0 | None | None | False |
| ad_75 / scope_122 | True | 71.0 | 12 | 5.916666666666667 | 7.69 / confirmed / True | False / False | 68.0 | None | None | False |
| ad_76 / scope_122 | True | 67.0 | 10 | 6.7 | None / pending / None | False / True | 68.0 | None | None | False |
| ad_80 / scope_122 | True | 72.0 | 16 | 4.5 | 20.0 / confirmed / False | False / False | 68.0 | None | None | False |
| ad_168 / scope_122 | True | 0 | 0 | None | None / unavailable / None | False / False | 68.0 | None | None | False |
| ad_169 / scope_122 | True | 0 | 0 | None | None / unavailable / None | False / False | 68.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_76\",\"scope\":{\"scope_id\":\"scope_12\"},\"allocation_usd\":78},{\"ad_variant_id\":\"ad_75\",\"scope\":{\"scope_id\":\"scope_122\"},\"allocation_usd\":68}]"`; unallocated=$54.
Prior LLM allocations: `[{"ad_variant_id":"ad_75","allocation_usd":100,"scope":{"scope_id":"scope_122"}},{"ad_variant_id":"ad_76","allocation_usd":100,"scope":{"scope_id":"scope_122"}}]`; unallocated=$0.
Deterministic baseline: `[{"ad_variant_id":"ad_76","scope":{"scope_id":"scope_12"},"allocation_usd":78.0},{"ad_variant_id":"ad_75","scope":{"scope_id":"scope_122"},"allocation_usd":68.0}]`; unallocated=$54.0.

## case_19
Request: budget=$182.0; objective=cost_per_outcome; success_event=fulfilled_eligible_first_grocery_order; secondary=substitution_rate <= 7%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 320 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_81 / scope_28 | True | 58.0 | 22 | 2.6363636363636362 | 18.52 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_82 / scope_28 | True | 63.0 | 20 | 3.15 | 4.76 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_84 / scope_28 | True | 56.0 | 16 | 3.5 | None / pending / None | False / True | 0.0 | None | None | False |
| ad_83 / scope_28 | True | 78.0 | 14 | 5.571428571428571 | 6.67 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_170 / scope_28 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_221 / scope_28 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_220 / scope_28 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_81 / scope_43 | False | 60.0 | 30 | 2.0 | 3.23 / confirmed / True | False / False | None | None | None | False |
| ad_82 / scope_43 | False | 54.0 | 25 | 2.16 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_84 / scope_43 | False | 62.0 | 26 | 2.3846153846153846 | 3.7 / confirmed / True | False / False | None | None | None | False |
| ad_83 / scope_43 | False | 72.0 | 34 | 2.1176470588235294 | 19.05 / confirmed / False | False / False | None | None | None | False |
| ad_81 / scope_72 | False | 74.0 | 28 | 2.642857142857143 | 3.45 / confirmed / True | False / False | None | None | None | False |
| ad_82 / scope_72 | False | 78.0 | 24 | 3.25 | 4.0 / confirmed / True | False / False | None | None | None | False |
| ad_84 / scope_72 | False | 74.0 | 29 | 2.5517241379310347 | 3.33 / confirmed / True | False / False | None | None | None | False |
| ad_83 / scope_72 | False | 80.0 | 34 | 2.3529411764705883 | 19.05 / confirmed / False | False / False | None | None | None | False |
| ad_81 / scope_74 | True | 80.0 | 22 | 3.6363636363636362 | 18.52 / confirmed / False | False / False | 81.0 | None | None | False |
| ad_82 / scope_74 | True | 69.0 | 20 | 3.45 | 4.76 / confirmed / True | False / False | 81.0 | None | None | False |
| ad_84 / scope_74 | True | 54.0 | 17 | 3.176470588235294 | None / pending / None | False / True | 81.0 | None | None | False |
| ad_83 / scope_74 | True | 73.0 | 15 | 4.866666666666666 | 6.25 / confirmed / True | False / False | 81.0 | None | None | False |
| ad_170 / scope_74 | True | 0 | 0 | None | None / unavailable / None | False / False | 81.0 | None | None | False |
| ad_221 / scope_74 | True | 0 | 0 | None | None / unavailable / None | False / False | 81.0 | None | None | False |
| ad_220 / scope_74 | True | 0 | 0 | None | None / unavailable / None | False / False | 81.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_82\",\"scope\":{\"scope_id\":\"scope_74\"},\"allocation_usd\":81}]"`; unallocated=$101.
Prior LLM allocations: `[{"ad_variant_id":"ad_82","allocation_usd":69,"scope":{"scope_id":"scope_74"}},{"ad_variant_id":"ad_84","allocation_usd":54,"scope":{"scope_id":"scope_74"}}]`; unallocated=$59.
Deterministic baseline: `[{"ad_variant_id":"ad_82","scope":{"scope_id":"scope_74"},"allocation_usd":81.0}]`; unallocated=$101.0.

## case_20
Request: budget=$191.0; objective=cost_per_outcome; success_event=first_paid_delivered_eligible_app_order; secondary=first_delivery_failure_rate <= 11%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 330 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_86 / scope_09 | True | 70.0 | 9 | 7.777777777777778 | 10.0 / confirmed / True | False / False | 74.0 | None | None | False |
| ad_85 / scope_09 | True | 72.0 | 16 | 4.5 | None / pending / None | False / True | 74.0 | None | None | False |
| ad_90 / scope_09 | True | 62.0 | 21 | 2.9523809523809526 | 19.23 / confirmed / False | False / False | 74.0 | None | None | False |
| ad_87 / scope_09 | True | 64.0 | 18 | 3.5555555555555554 | 5.26 / confirmed / True | False / False | 74.0 | None | None | False |
| ad_89 / scope_09 | True | 56.0 | 12 | 4.666666666666667 | 7.69 / confirmed / True | False / False | 74.0 | None | None | False |
| ad_171 / scope_09 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_172 / scope_09 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_189 / scope_09 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_190 / scope_09 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_216 / scope_09 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_217 / scope_09 | True | 0 | 0 | None | None / unavailable / None | False / False | 74.0 | None | None | False |
| ad_86 / scope_18 | False | 73.0 | 28 | 2.607142857142857 | 3.45 / confirmed / True | False / False | None | None | None | False |
| ad_85 / scope_18 | False | 76.0 | 25 | 3.04 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_90 / scope_18 | False | 70.0 | 20 | 3.5 | 4.76 / confirmed / True | False / False | None | None | None | False |
| ad_87 / scope_18 | False | 81.0 | 32 | 2.53125 | 20.0 / confirmed / False | False / False | None | None | None | False |
| ad_89 / scope_18 | False | 65.0 | 24 | 2.7083333333333335 | 4.0 / confirmed / True | False / False | None | None | None | False |
| ad_86 / scope_34 | True | 52.0 | 9 | 5.777777777777778 | 10.0 / confirmed / True | False / False | 94.0 | None | None | False |
| ad_85 / scope_34 | True | 61.0 | 17 | 3.588235294117647 | None / pending / None | False / True | 94.0 | None | None | False |
| ad_90 / scope_34 | True | 62.0 | 23 | 2.6956521739130435 | 17.86 / confirmed / False | False / False | 94.0 | None | None | False |
| ad_87 / scope_34 | True | 56.0 | 20 | 2.8 | 4.76 / confirmed / True | False / False | 94.0 | None | None | False |
| ad_89 / scope_34 | True | 68.0 | 14 | 4.857142857142857 | 6.67 / confirmed / True | False / False | 94.0 | None | None | False |
| ad_171 / scope_34 | True | 0 | 0 | None | None / unavailable / None | False / False | 94.0 | None | None | False |
| ad_172 / scope_34 | True | 0 | 0 | None | None / unavailable / None | False / False | 94.0 | None | None | False |
| ad_189 / scope_34 | True | 0 | 0 | None | None / unavailable / None | False / False | 94.0 | None | None | False |
| ad_190 / scope_34 | True | 0 | 0 | None | None / unavailable / None | False / False | 94.0 | None | None | False |
| ad_216 / scope_34 | True | 0 | 0 | None | None / unavailable / None | False / False | 94.0 | None | None | False |
| ad_217 / scope_34 | True | 0 | 0 | None | None / unavailable / None | False / False | 94.0 | None | None | False |
| ad_86 / scope_78 | False | 73.0 | 26 | 2.8076923076923075 | 3.7 / confirmed / True | False / False | None | None | None | False |
| ad_85 / scope_78 | False | 70.0 | 20 | 3.5 | 4.76 / confirmed / True | False / False | None | None | None | False |
| ad_90 / scope_78 | False | 77.0 | 30 | 2.566666666666667 | 3.23 / confirmed / True | False / False | None | None | None | False |
| ad_87 / scope_78 | False | 80.0 | 23 | 3.4782608695652173 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_89 / scope_78 | False | 71.0 | 31 | 2.2903225806451615 | 18.42 / confirmed / False | False / False | None | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_87\",\"scope\":{\"scope_id\":\"scope_34\"},\"allocation_usd\":94},{\"ad_variant_id\":\"ad_87\",\"scope\":{\"scope_id\":\"scope_09\"},\"allocation_usd\":74}]"`; unallocated=$23.
Prior LLM allocations: `[]`; unallocated=$191.
Deterministic baseline: `[{"ad_variant_id":"ad_87","scope":{"scope_id":"scope_34"},"allocation_usd":94.0},{"ad_variant_id":"ad_87","scope":{"scope_id":"scope_09"},"allocation_usd":74.0}]`; unallocated=$23.0.

## case_21
Request: budget=$154.0; objective=cost_per_outcome; success_event=retained_eligible_air_monarch_iv_order; secondary=air_monarch_return_rate <= 10%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 270 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_94 / scope_08 | True | 80.0 | 17 | 4.705882352941177 | 5.56 / confirmed / True | False / False | 71.0 | None | None | False |
| ad_96 / scope_08 | True | 77.0 | 13 | 5.923076923076923 | None / pending / None | False / True | 71.0 | None | None | False |
| ad_92 / scope_08 | True | 55.0 | 9 | 6.111111111111111 | 10.0 / confirmed / True | False / False | 71.0 | None | None | False |
| ad_93 / scope_08 | True | 80.0 | 19 | 4.2105263157894735 | 17.39 / confirmed / False | False / False | 71.0 | None | None | False |
| ad_173 / scope_08 | True | 0 | 0 | None | None / unavailable / None | False / False | 71.0 | None | None | False |
| ad_219 / scope_08 | True | 0 | 0 | None | None / unavailable / None | False / False | 71.0 | None | None | False |
| ad_218 / scope_08 | True | 0 | 0 | None | None / unavailable / None | False / False | 71.0 | None | None | False |
| ad_94 / scope_68 | True | 80.0 | 11 | 7.2727272727272725 | 8.33 / confirmed / True | False / False | 99.0 | None | None | False |
| ad_96 / scope_68 | True | 60.0 | 18 | 3.3333333333333335 | 18.18 / confirmed / False | False / False | 99.0 | None | None | False |
| ad_92 / scope_68 | True | 63.0 | 16 | 3.9375 | 5.88 / confirmed / True | False / False | 99.0 | None | None | False |
| ad_93 / scope_68 | True | 63.0 | 14 | 4.5 | None / pending / None | False / True | 99.0 | None | None | False |
| ad_173 / scope_68 | True | 0 | 0 | None | None / unavailable / None | False / False | 99.0 | None | None | False |
| ad_219 / scope_68 | True | 0 | 0 | None | None / unavailable / None | False / False | 99.0 | None | None | False |
| ad_218 / scope_68 | True | 0 | 0 | None | None / unavailable / None | False / False | 99.0 | None | None | False |
| ad_94 / scope_89 | False | 63.0 | 21 | 3.0 | 4.55 / confirmed / True | False / False | None | None | None | False |
| ad_96 / scope_89 | False | 55.0 | 27 | 2.037037037037037 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_92 / scope_89 | False | 50.0 | 30 | 1.6666666666666667 | 18.92 / confirmed / False | False / False | None | None | None | False |
| ad_93 / scope_89 | False | 79.0 | 22 | 3.590909090909091 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_94 / scope_97 | False | 57.0 | 20 | 2.85 | 4.76 / confirmed / True | False / False | None | None | None | False |
| ad_96 / scope_97 | False | 72.0 | 30 | 2.4 | 18.92 / confirmed / False | False / False | None | None | None | False |
| ad_92 / scope_97 | False | 51.0 | 23 | 2.217391304347826 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_93 / scope_97 | False | 56.0 | 25 | 2.24 | 3.85 / confirmed / True | False / False | None | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_92\",\"scope\":{\"scope_id\":\"scope_68\"},\"allocation_usd\":99},{\"ad_variant_id\":\"ad_94\",\"scope\":{\"scope_id\":\"scope_08\"},\"allocation_usd\":55}]"`; unallocated=$0.
Prior LLM allocations: `[]`; unallocated=$154.
Deterministic baseline: `[{"ad_variant_id":"ad_92","scope":{"scope_id":"scope_68"},"allocation_usd":99.0},{"ad_variant_id":"ad_94","scope":{"scope_id":"scope_08"},"allocation_usd":55.0}]`; unallocated=$0.0.

## case_22
Request: budget=$200.0; objective=cost_per_outcome; success_event=fulfilled_first_app_order_from_new_install; secondary=seven_day_uninstall_rate <= 8%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 370 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_99 / scope_23 | True | 66.0 | 17 | 3.8823529411764706 | 3.12 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_100 / scope_23 | True | 69.0 | 20 | 3.45 | 18.37 / confirmed / False | False / False | 78.0 | None | None | False |
| ad_98 / scope_23 | True | 54.0 | 10 | 5.4 | 1.96 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_97 / scope_23 | True | 65.0 | 15 | 4.333333333333333 | None / pending / None | False / True | 78.0 | None | None | False |
| ad_174 / scope_23 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_99 / scope_87 | False | 57.0 | 23 | 2.4782608695652173 | 2.5 / confirmed / True | False / False | None | None | None | False |
| ad_100 / scope_87 | False | 73.0 | 29 | 2.5172413793103448 | 19.05 / confirmed / False | False / False | None | None | None | False |
| ad_98 / scope_87 | False | 53.0 | 20 | 2.65 | 2.94 / confirmed / True | False / False | None | None | None | False |
| ad_97 / scope_87 | False | 71.0 | 28 | 2.5357142857142856 | 2.17 / confirmed / True | False / False | None | None | None | False |
| ad_99 / scope_106 | False | 65.0 | 21 | 3.0952380952380953 | 1.92 / confirmed / True | False / False | None | None | None | False |
| ad_100 / scope_106 | False | 67.0 | 23 | 2.9130434782608696 | 2.7 / confirmed / True | False / False | None | None | None | False |
| ad_98 / scope_106 | False | 71.0 | 28 | 2.5357142857142856 | 2.94 / confirmed / True | False / False | None | None | None | False |
| ad_97 / scope_106 | False | 58.0 | 30 | 1.9333333333333333 | 18.75 / confirmed / False | False / False | None | None | None | False |
| ad_99 / scope_109 | True | 74.0 | 17 | 4.352941176470588 | 2.22 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_100 / scope_109 | True | 52.0 | 12 | 4.333333333333333 | 2.56 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_98 / scope_109 | True | 59.0 | 20 | 2.95 | 18.18 / confirmed / False | False / False | 78.0 | None | None | False |
| ad_97 / scope_109 | True | 68.0 | 15 | 4.533333333333333 | None / pending / None | False / True | 78.0 | None | None | False |
| ad_174 / scope_109 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_99\",\"scope\":{\"scope_id\":\"scope_23\"},\"allocation_usd\":78},{\"ad_variant_id\":\"ad_100\",\"scope\":{\"scope_id\":\"scope_109\"},\"allocation_usd\":78}]"`; unallocated=$44.
Prior LLM allocations: `[]`; unallocated=$200.
Deterministic baseline: `[{"ad_variant_id":"ad_99","scope":{"scope_id":"scope_23"},"allocation_usd":78.0},{"ad_variant_id":"ad_100","scope":{"scope_id":"scope_109"},"allocation_usd":78.0}]`; unallocated=$44.0.

## case_23
Request: budget=$137.0; objective=cost_per_outcome; success_event=fulfilled_paid_featured_tiramisu_drink_order; secondary=paid_pickup_cancellation_rate <= 9%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 240 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_104 / scope_06 | False | 81.0 | 33 | 2.4545454545454546 | 19.51 / confirmed / False | False / False | None | None | None | False |
| ad_106 / scope_06 | False | 73.0 | 31 | 2.3548387096774195 | 3.12 / confirmed / True | False / False | None | None | None | False |
| ad_101 / scope_06 | False | 68.0 | 21 | 3.238095238095238 | 4.55 / confirmed / True | False / False | None | None | None | False |
| ad_102 / scope_06 | False | 75.0 | 27 | 2.7777777777777777 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_103 / scope_06 | False | 72.0 | 24 | 3.0 | 4.0 / confirmed / True | False / False | None | None | None | False |
| ad_104 / scope_59 | True | 63.0 | 17 | 3.7058823529411766 | None / pending / None | False / True | 77.0 | None | None | False |
| ad_106 / scope_59 | True | 81.0 | 15 | 5.4 | 6.25 / confirmed / True | False / False | 77.0 | None | None | False |
| ad_101 / scope_59 | True | 75.0 | 13 | 5.769230769230769 | 7.14 / confirmed / True | False / False | 77.0 | None | None | False |
| ad_102 / scope_59 | True | 75.0 | 25 | 3.0 | 19.35 / confirmed / False | False / False | 77.0 | None | None | False |
| ad_103 / scope_59 | True | 73.0 | 21 | 3.4761904761904763 | 4.55 / confirmed / True | False / False | 77.0 | None | None | False |
| ad_175 / scope_59 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_176 / scope_59 | True | 0 | 0 | None | None / unavailable / None | False / False | 77.0 | None | None | False |
| ad_104 / scope_79 | True | 53.0 | 23 | 2.3043478260869565 | 17.86 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_106 / scope_79 | True | 51.0 | 19 | 2.6842105263157894 | None / pending / None | False / True | 0.0 | None | None | False |
| ad_101 / scope_79 | True | 64.0 | 12 | 5.333333333333333 | 7.69 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_102 / scope_79 | True | 77.0 | 22 | 3.5 | 4.35 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_103 / scope_79 | True | 79.0 | 16 | 4.9375 | 5.88 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_175 / scope_79 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_176 / scope_79 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_104 / scope_98 | False | 74.0 | 33 | 2.242424242424242 | 19.51 / confirmed / False | False / False | None | None | None | False |
| ad_106 / scope_98 | False | 51.0 | 27 | 1.8888888888888888 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_101 / scope_98 | False | 79.0 | 26 | 3.0384615384615383 | 3.7 / confirmed / True | False / False | None | None | None | False |
| ad_102 / scope_98 | False | 70.0 | 23 | 3.0434782608695654 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_103 / scope_98 | False | 65.0 | 30 | 2.1666666666666665 | 3.23 / confirmed / True | False / False | None | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_103\",\"scope\":{\"scope_id\":\"scope_59\"},\"allocation_usd\":77}]"`; unallocated=$60.
Prior LLM allocations: `[{"ad_variant_id":"ad_102","allocation_usd":137,"scope":{"scope_id":"scope_79"}}]`; unallocated=$0.
Deterministic baseline: `[{"ad_variant_id":"ad_103","scope":{"scope_id":"scope_59"},"allocation_usd":77.0}]`; unallocated=$60.0.

## case_24
Request: budget=$177.0; objective=cost_per_outcome; success_event=first_completed_assigned_test_mode_checkout; secondary=test_checkout_misrouting_rate <= 4%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 310 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_107 / scope_19 | False | 59.0 | 28 | 2.107142857142857 | 3.45 / confirmed / True | False / False | None | None | None | False |
| ad_108 / scope_19 | False | 69.0 | 25 | 2.76 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_111 / scope_19 | False | 51.0 | 20 | 2.55 | 4.76 / confirmed / False | False / False | None | None | None | False |
| ad_112 / scope_19 | False | 60.0 | 29 | 2.0689655172413794 | 19.44 / confirmed / False | False / False | None | None | None | False |
| ad_107 / scope_38 | True | 51.0 | 17 | 3.0 | 0.0 / confirmed / True | False / False | 84.0 | None | None | False |
| ad_108 / scope_38 | True | 80.0 | 19 | 4.2105263157894735 | 17.39 / confirmed / False | False / False | 84.0 | None | None | False |
| ad_111 / scope_38 | True | 73.0 | 11 | 6.636363636363637 | 8.33 / confirmed / False | False / False | 84.0 | None | None | False |
| ad_112 / scope_38 | True | 82.0 | 13 | 6.3076923076923075 | None / pending / None | False / True | 84.0 | None | None | False |
| ad_177 / scope_38 | True | 0 | 0 | None | None / unavailable / None | False / False | 84.0 | None | None | False |
| ad_178 / scope_38 | True | 0 | 0 | None | None / unavailable / None | False / False | 84.0 | None | None | False |
| ad_191 / scope_38 | True | 0 | 0 | None | None / unavailable / None | False / False | 84.0 | None | None | False |
| ad_205 / scope_38 | True | 0 | 0 | None | None / unavailable / None | False / False | 84.0 | None | None | False |
| ad_204 / scope_38 | True | 0 | 0 | None | None / unavailable / None | False / False | 84.0 | None | None | False |
| ad_107 / scope_66 | True | 71.0 | 14 | 5.071428571428571 | None / pending / None | False / True | 98.0 | None | None | False |
| ad_108 / scope_66 | True | 82.0 | 17 | 4.823529411764706 | 3.57 / confirmed / True | False / False | 98.0 | None | None | False |
| ad_111 / scope_66 | True | 52.0 | 20 | 2.6 | 20.0 / confirmed / False | False / False | 98.0 | None | None | False |
| ad_112 / scope_66 | True | 74.0 | 11 | 6.7272727272727275 | 8.33 / confirmed / False | False / False | 98.0 | None | None | False |
| ad_177 / scope_66 | True | 0 | 0 | None | None / unavailable / None | False / False | 98.0 | None | None | False |
| ad_178 / scope_66 | True | 0 | 0 | None | None / unavailable / None | False / False | 98.0 | None | None | False |
| ad_191 / scope_66 | True | 0 | 0 | None | None / unavailable / None | False / False | 98.0 | None | None | False |
| ad_205 / scope_66 | True | 0 | 0 | None | None / unavailable / None | False / False | 98.0 | None | None | False |
| ad_204 / scope_66 | True | 0 | 0 | None | None / unavailable / None | False / False | 98.0 | None | None | False |
| ad_107 / scope_83 | False | 67.0 | 27 | 2.4814814814814814 | 3.57 / confirmed / True | False / False | None | None | None | False |
| ad_108 / scope_83 | False | 80.0 | 30 | 2.6666666666666665 | 18.92 / confirmed / False | False / False | None | None | None | False |
| ad_111 / scope_83 | False | 78.0 | 22 | 3.5454545454545454 | 4.35 / confirmed / False | False / False | None | None | None | False |
| ad_112 / scope_83 | False | 66.0 | 24 | 2.75 | 4.0 / confirmed / True | False / False | None | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_107\",\"scope\":{\"scope_id\":\"scope_38\"},\"allocation_usd\":84},{\"ad_variant_id\":\"ad_108\",\"scope\":{\"scope_id\":\"scope_66\"},\"allocation_usd\":93}]"`; unallocated=$0.
Prior LLM allocations: `[]`; unallocated=$177.
Deterministic baseline: `[{"ad_variant_id":"ad_107","scope":{"scope_id":"scope_38"},"allocation_usd":84.0},{"ad_variant_id":"ad_108","scope":{"scope_id":"scope_66"},"allocation_usd":93.0}]`; unallocated=$0.0.

## case_25
Request: budget=$171.0; objective=cost_per_outcome; success_event=verified_first_published_working_project; secondary=published_workflow_verification_rate >= 94%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 300 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_116 / scope_15 | False | 71.0 | 25 | 2.84 | 96.15 / confirmed / True | False / False | None | None | None | False |
| ad_113 / scope_15 | False | 50.0 | 22 | 2.272727272727273 | 95.65 / confirmed / True | False / False | None | None | None | False |
| ad_115 / scope_15 | False | 81.0 | 18 | 4.5 | 94.74 / confirmed / True | False / False | None | None | None | False |
| ad_114 / scope_15 | False | 75.0 | 28 | 2.6785714285714284 | 80.0 / confirmed / False | False / False | None | None | None | False |
| ad_116 / scope_53 | True | 54.0 | 13 | 4.153846153846154 | None / pending / None | False / True | 0.0 | None | None | False |
| ad_113 / scope_53 | True | 64.0 | 19 | 3.3684210526315788 | 82.61 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_115 / scope_53 | True | 60.0 | 15 | 4.0 | 93.75 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_114 / scope_53 | True | 76.0 | 10 | 7.6 | 90.91 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_179 / scope_53 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_180 / scope_53 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_199 / scope_53 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_198 / scope_53 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_116 / scope_85 | False | 53.0 | 19 | 2.789473684210526 | 95.0 / confirmed / True | False / False | None | None | None | False |
| ad_113 / scope_85 | False | 70.0 | 27 | 2.5925925925925926 | 81.82 / confirmed / False | False / False | None | None | None | False |
| ad_115 / scope_85 | False | 59.0 | 23 | 2.5652173913043477 | 95.83 / confirmed / True | False / False | None | None | None | False |
| ad_114 / scope_85 | False | 52.0 | 24 | 2.1666666666666665 | 96.0 / confirmed / True | False / False | None | None | None | False |
| ad_116 / scope_94 | True | 53.0 | 9 | 5.888888888888889 | 90.0 / confirmed / False | False / False | 65.0 | None | None | False |
| ad_113 / scope_94 | True | 50.0 | 15 | 3.3333333333333335 | 94.0 / confirmed / True | False / False | 65.0 | None | None | False |
| ad_115 / scope_94 | True | 70.0 | 17 | 4.117647058823529 | 80.95 / confirmed / False | False / False | 65.0 | None | None | False |
| ad_114 / scope_94 | True | 57.0 | 13 | 4.384615384615385 | None / pending / None | False / True | 65.0 | None | None | False |
| ad_179 / scope_94 | True | 0 | 0 | None | None / unavailable / None | False / False | 65.0 | None | None | False |
| ad_180 / scope_94 | True | 0 | 0 | None | None / unavailable / None | False / False | 65.0 | None | None | False |
| ad_199 / scope_94 | True | 0 | 0 | None | None / unavailable / None | False / False | 65.0 | None | None | False |
| ad_198 / scope_94 | True | 0 | 0 | None | None / unavailable / None | False / False | 65.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_113\",\"scope\":{\"scope_id\":\"scope_94\"},\"allocation_usd\":65}]"`; unallocated=$106.
Prior LLM allocations: `[]`; unallocated=$171.
Deterministic baseline: `[{"ad_variant_id":"ad_113","scope":{"scope_id":"scope_94"},"allocation_usd":65.0}]`; unallocated=$106.0.

## case_26
Request: budget=$162.0; objective=cost_per_outcome; success_event=retained_eligible_soundgear_clips_order; secondary=soundgear_clips_return_rate <= 12%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 280 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_121 / scope_56 | False | 52.0 | 26 | 2.0 | 3.7 / confirmed / True | False / False | None | None | None | False |
| ad_118 / scope_56 | False | 68.0 | 21 | 3.238095238095238 | 4.55 / confirmed / True | False / False | None | None | None | False |
| ad_120 / scope_56 | False | 75.0 | 22 | 3.409090909090909 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_117 / scope_56 | False | 76.0 | 28 | 2.7142857142857144 | 20.0 / confirmed / False | False / False | None | None | None | False |
| ad_121 / scope_70 | True | 52.0 | 19 | 2.736842105263158 | 17.39 / confirmed / False | False / False | 105.0 | None | None | False |
| ad_118 / scope_70 | True | 60.0 | 14 | 4.285714285714286 | None / pending / None | False / True | 105.0 | None | None | False |
| ad_120 / scope_70 | True | 72.0 | 16 | 4.5 | 5.88 / confirmed / True | False / False | 105.0 | 25.0 | None | True |
| ad_117 / scope_70 | True | 64.0 | 9 | 7.111111111111111 | 10.0 / confirmed / True | False / False | 105.0 | None | None | False |
| ad_181 / scope_70 | True | 0 | 0 | None | None / unavailable / None | False / False | 105.0 | None | None | False |
| ad_200 / scope_70 | True | 0 | 0 | None | None / unavailable / None | False / False | 105.0 | None | None | False |
| ad_201 / scope_70 | True | 0 | 0 | None | None / unavailable / None | False / False | 105.0 | None | None | False |
| ad_121 / scope_107 | False | 66.0 | 28 | 2.357142857142857 | 20.0 / confirmed / False | False / False | None | None | None | False |
| ad_118 / scope_107 | False | 76.0 | 25 | 3.04 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_120 / scope_107 | False | 52.0 | 21 | 2.4761904761904763 | 4.55 / confirmed / True | False / False | None | None | None | False |
| ad_117 / scope_107 | False | 67.0 | 22 | 3.0454545454545454 | 4.35 / confirmed / True | False / False | None | None | None | False |
| ad_121 / scope_113 | True | 57.0 | 18 | 3.1666666666666665 | 18.18 / confirmed / False | False / False | 87.0 | None | None | False |
| ad_118 / scope_113 | True | 56.0 | 11 | 5.090909090909091 | 8.33 / confirmed / True | False / False | 87.0 | None | None | False |
| ad_120 / scope_113 | True | 82.0 | 17 | 4.823529411764706 | 5.56 / confirmed / True | False / False | 87.0 | None | None | False |
| ad_117 / scope_113 | True | 82.0 | 14 | 5.857142857142857 | None / pending / None | False / True | 87.0 | None | None | False |
| ad_181 / scope_113 | True | 0 | 0 | None | None / unavailable / None | False / False | 87.0 | None | None | False |
| ad_200 / scope_113 | True | 0 | 0 | None | None / unavailable / None | False / False | 87.0 | None | None | False |
| ad_201 / scope_113 | True | 0 | 0 | None | None / unavailable / None | False / False | 87.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_120\",\"scope\":{\"scope_id\":\"scope_70\"},\"allocation_usd\":25},{\"ad_variant_id\":\"ad_120\",\"scope\":{\"scope_id\":\"scope_113\"},\"allocation_usd\":87},{\"ad_variant_id\":\"ad_117\",\"scope\":{\"scope_id\":\"scope_70\"},\"allocation_usd\":50}]"`; unallocated=$0.
Prior LLM allocations: `[{"ad_variant_id":"ad_120","allocation_usd":162,"scope":{"scope_id":"scope_113"}}]`; unallocated=$0.
Deterministic baseline: `[{"ad_variant_id":"ad_120","scope":{"scope_id":"scope_70"},"allocation_usd":25.0},{"ad_variant_id":"ad_120","scope":{"scope_id":"scope_113"},"allocation_usd":87.0},{"ad_variant_id":"ad_117","scope":{"scope_id":"scope_70"},"allocation_usd":50.0}]`; unallocated=$0.0.

## case_27
Request: budget=$197.0; objective=net_value; success_event=retained_eligible_coastal_collection_order; secondary=coastal_collection_return_rate <= 7%; outcome_value=42.0; incentive=; testing allowance text=['- **Testing allowance** Up to USD 340 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_123 / scope_07 | True | 52.0 | 14 | 536.0 | 6.67 / confirmed / True | False / False | 86.0 | None | None | False |
| ad_125 / scope_07 | True | 78.0 | 11 | 384.0 | None / pending / None | False / True | 86.0 | None | None | False |
| ad_124 / scope_07 | True | 68.0 | 18 | 688.0 | 18.18 / confirmed / False | False / False | 86.0 | None | None | False |
| ad_126 / scope_07 | True | 74.0 | 9 | 304.0 | 10.0 / confirmed / False | False / False | 86.0 | None | None | False |
| ad_182 / scope_07 | True | 0 | 0 | 0.0 | None / unavailable / None | False / False | 86.0 | None | None | False |
| ad_123 / scope_26 | True | 70.0 | 12 | 434.0 | None / pending / None | False / True | 84.0 | None | None | False |
| ad_125 / scope_26 | True | 75.0 | 10 | 345.0 | 9.09 / confirmed / False | False / False | 84.0 | None | None | False |
| ad_124 / scope_26 | True | 52.0 | 16 | 620.0 | 5.88 / confirmed / True | False / False | 84.0 | None | None | False |
| ad_126 / scope_26 | True | 71.0 | 19 | 727.0 | 17.39 / confirmed / False | False / False | 84.0 | None | None | False |
| ad_182 / scope_26 | True | 0 | 0 | 0.0 | None / unavailable / None | False / False | 84.0 | None | None | False |
| ad_123 / scope_49 | False | 71.0 | 23 | 895.0 | 4.17 / confirmed / True | False / False | None | None | None | False |
| ad_125 / scope_49 | False | 59.0 | 27 | 1075.0 | 18.18 / confirmed / False | False / False | None | None | None | False |
| ad_124 / scope_49 | False | 76.0 | 19 | 722.0 | 5.0 / confirmed / True | False / False | None | None | None | False |
| ad_126 / scope_49 | False | 52.0 | 24 | 956.0 | 4.0 / confirmed / True | False / False | None | None | None | False |
| ad_123 / scope_120 | False | 81.0 | 20 | 759.0 | 4.76 / confirmed / True | False / False | None | None | None | False |
| ad_125 / scope_120 | False | 58.0 | 25 | 992.0 | 3.85 / confirmed / True | False / False | None | None | None | False |
| ad_124 / scope_120 | False | 64.0 | 29 | 1154.0 | 19.44 / confirmed / False | False / False | None | None | None | False |
| ad_126 / scope_120 | False | 65.0 | 22 | 859.0 | 4.35 / confirmed / True | False / False | None | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_124\",\"scope\":{\"scope_id\":\"scope_26\"},\"allocation_usd\":84},{\"ad_variant_id\":\"ad_123\",\"scope\":{\"scope_id\":\"scope_07\"},\"allocation_usd\":86}]"`; unallocated=$27.
Prior LLM allocations: `[]`; unallocated=$197.
Deterministic baseline: `[{"ad_variant_id":"ad_124","scope":{"scope_id":"scope_26"},"allocation_usd":84.0},{"ad_variant_id":"ad_123","scope":{"scope_id":"scope_07"},"allocation_usd":86.0}]`; unallocated=$27.0.
