# Held-out candidate diff

Partition: last 10 sample IDs after sorting lexically.
This diagnostic reads worked plans only for evaluation; the runtime agent does not load them.

## case_28
Request: budget=$177.0; objective=cost_per_outcome; success_event=retained_order_with_featured_creme_bar; secondary=featured_bar_substitution_rate <= 9%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 310 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_130 / scope_22 | True | 67.0 | 15 | 4.466666666666667 | None / pending / None | False / True | 78.0 | None | None | False |
| ad_128 / scope_22 | True | 82.0 | 20 | 4.1 | 4.76 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_129 / scope_22 | True | 62.0 | 13 | 4.769230769230769 | 7.14 / confirmed / True | False / False | 78.0 | None | None | False |
| ad_127 / scope_22 | True | 64.0 | 23 | 2.782608695652174 | 17.86 / confirmed / False | False / False | 78.0 | None | None | False |
| ad_183 / scope_22 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_208 / scope_22 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_209 / scope_22 | True | 0 | 0 | None | None / unavailable / None | False / False | 78.0 | None | None | False |
| ad_130 / scope_81 | True | 51.0 | 17 | 3.0 | None / pending / None | False / True | 76.0 | None | None | False |
| ad_128 / scope_81 | True | 82.0 | 22 | 3.727272727272727 | 18.52 / confirmed / False | False / False | 76.0 | None | None | False |
| ad_129 / scope_81 | True | 69.0 | 14 | 4.928571428571429 | 6.67 / confirmed / True | False / False | 76.0 | None | None | False |
| ad_127 / scope_81 | True | 54.0 | 20 | 2.7 | 4.76 / confirmed / True | False / False | 76.0 | None | None | False |
| ad_183 / scope_81 | True | 0 | 0 | None | None / unavailable / None | False / False | 76.0 | None | None | False |
| ad_208 / scope_81 | True | 0 | 0 | None | None / unavailable / None | False / False | 76.0 | None | None | False |
| ad_209 / scope_81 | True | 0 | 0 | None | None / unavailable / None | False / False | 76.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_127\",\"scope\":{\"scope_id\":\"scope_81\"},\"allocation_usd\":76},{\"ad_variant_id\":\"ad_128\",\"scope\":{\"scope_id\":\"scope_22\"},\"allocation_usd\":78}]"`; unallocated=$23.
Deterministic baseline: `[{"ad_variant_id":"ad_127","scope":{"scope_id":"scope_81"},"allocation_usd":76.0},{"ad_variant_id":"ad_128","scope":{"scope_id":"scope_22"},"allocation_usd":78.0}]`; unallocated=$23.0.

## case_29
Request: budget=$145.0; objective=cost_per_outcome; success_event=verified_first_sandbox_campaign_published; secondary=sandbox_publish_verification_rate >= 90%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 250 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_132 / scope_47 | True | 51.0 | 15 | 3.4 | 93.75 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_133 / scope_47 | True | 56.0 | 11 | 5.090909090909091 | None / pending / None | False / True | 0.0 | None | None | False |
| ad_134 / scope_47 | True | 80.0 | 16 | 5.0 | 80.0 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_131 / scope_47 | True | 61.0 | 8 | 7.625 | 88.89 / confirmed / False | False / False | 0.0 | None | None | False |
| ad_184 / scope_47 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_132 / scope_55 | True | 60.0 | 15 | 4.0 | 93.75 / confirmed / True | False / False | 96.0 | None | None | False |
| ad_133 / scope_55 | True | 51.0 | 17 | 3.0 | 80.95 / confirmed / False | False / False | 96.0 | None | None | False |
| ad_134 / scope_55 | True | 73.0 | 7 | 10.428571428571429 | 87.5 / confirmed / False | False / False | 96.0 | None | None | False |
| ad_131 / scope_55 | True | 52.0 | 10 | 5.2 | None / pending / None | False / True | 96.0 | None | None | False |
| ad_184 / scope_55 | True | 0 | 0 | None | None / unavailable / None | False / False | 96.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_132\",\"scope\":{\"scope_id\":\"scope_55\"},\"allocation_usd\":96}]"`; unallocated=$49.
Deterministic baseline: `[{"ad_variant_id":"ad_132","scope":{"scope_id":"scope_55"},"allocation_usd":96.0}]`; unallocated=$49.0.

## case_30
Request: budget=$188.0; objective=cost_per_outcome; success_event=first_submitted_review_of_passing_agent_change; secondary=starter_review_test_failure_rate <= 16%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 330 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_136 / scope_27 | True | 79.0 | 11 | 7.181818181818182 | None / pending / None | False / True | 81.0 | None | None | False |
| ad_138 / scope_27 | True | 53.0 | 8 | 6.625 | 11.11 / confirmed / True | False / False | 81.0 | None | None | False |
| ad_137 / scope_27 | True | 55.0 | 14 | 3.9285714285714284 | 6.67 / confirmed / True | False / False | 81.0 | None | None | False |
| ad_135 / scope_27 | True | 66.0 | 17 | 3.8823529411764706 | 19.05 / confirmed / False | False / False | 81.0 | None | None | False |
| ad_186 / scope_27 | True | 0 | 0 | None | None / unavailable / None | False / False | 81.0 | None | None | False |
| ad_185 / scope_27 | True | 0 | 0 | None | None / unavailable / None | False / False | 81.0 | None | None | False |
| ad_206 / scope_27 | True | 0 | 0 | None | None / unavailable / None | False / False | 81.0 | None | None | False |
| ad_207 / scope_27 | True | 0 | 0 | None | None / unavailable / None | False / False | 81.0 | None | None | False |
| ad_136 / scope_71 | True | 53.0 | 17 | 3.1176470588235294 | 19.05 / confirmed / False | False / False | 71.0 | None | None | False |
| ad_138 / scope_71 | True | 77.0 | 11 | 7.0 | None / pending / None | False / True | 71.0 | None | None | False |
| ad_137 / scope_71 | True | 56.0 | 10 | 5.6 | 9.09 / confirmed / True | False / False | 71.0 | None | None | False |
| ad_135 / scope_71 | True | 58.0 | 16 | 3.625 | 5.88 / confirmed / True | False / False | 71.0 | None | None | False |
| ad_186 / scope_71 | True | 0 | 0 | None | None / unavailable / None | False / False | 71.0 | None | None | False |
| ad_185 / scope_71 | True | 0 | 0 | None | None / unavailable / None | False / False | 71.0 | None | None | False |
| ad_206 / scope_71 | True | 0 | 0 | None | None / unavailable / None | False / False | 71.0 | None | None | False |
| ad_207 / scope_71 | True | 0 | 0 | None | None / unavailable / None | False / False | 71.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_135\",\"scope\":{\"scope_id\":\"scope_71\"},\"allocation_usd\":71},{\"ad_variant_id\":\"ad_137\",\"scope\":{\"scope_id\":\"scope_27\"},\"allocation_usd\":81}]"`; unallocated=$36.
Deterministic baseline: `[{"ad_variant_id":"ad_135","scope":{"scope_id":"scope_71"},"allocation_usd":71.0},{"ad_variant_id":"ad_137","scope":{"scope_id":"scope_27"},"allocation_usd":81.0}]`; unallocated=$36.0.

## case_31
Request: budget=$151.0; objective=cost_per_outcome; success_event=first_verified_assigned_workflow_after_install; secondary=workflow_verification_failure_rate <= 6%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 260 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_141 / scope_61 | True | 74.0 | 20 | 3.7 | 20.0 / confirmed / False | False / False | 79.0 | None | None | False |
| ad_142 / scope_61 | True | 56.0 | 9 | 6.222222222222222 | 10.0 / confirmed / False | False / False | 79.0 | None | None | False |
| ad_139 / scope_61 | True | 60.0 | 16 | 3.75 | 5.88 / confirmed / True | False / False | 79.0 | None | None | False |
| ad_140 / scope_61 | True | 69.0 | 13 | 5.3076923076923075 | None / pending / None | False / True | 79.0 | None | None | False |
| ad_187 / scope_61 | True | 0 | 0 | None | None / unavailable / None | False / False | 79.0 | None | None | False |
| ad_202 / scope_61 | True | 0 | 0 | None | None / unavailable / None | False / False | 79.0 | None | None | False |
| ad_203 / scope_61 | True | 0 | 0 | None | None / unavailable / None | False / False | 79.0 | None | None | False |
| ad_141 / scope_82 | True | 79.0 | 19 | 4.157894736842105 | 17.39 / confirmed / False | False / False | 79.0 | None | None | False |
| ad_142 / scope_82 | True | 52.0 | 12 | 4.333333333333333 | None / pending / None | False / True | 79.0 | None | None | False |
| ad_139 / scope_82 | True | 52.0 | 17 | 3.0588235294117645 | 5.56 / confirmed / True | False / False | 79.0 | None | None | False |
| ad_140 / scope_82 | True | 74.0 | 10 | 7.4 | 9.09 / confirmed / False | False / False | 79.0 | None | None | False |
| ad_187 / scope_82 | True | 0 | 0 | None | None / unavailable / None | False / False | 79.0 | None | None | False |
| ad_202 / scope_82 | True | 0 | 0 | None | None / unavailable / None | False / False | 79.0 | None | None | False |
| ad_203 / scope_82 | True | 0 | 0 | None | None / unavailable / None | False / False | 79.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_139\",\"scope\":{\"scope_id\":\"scope_82\"},\"allocation_usd\":79},{\"ad_variant_id\":\"ad_139\",\"scope\":{\"scope_id\":\"scope_61\"},\"allocation_usd\":72}]"`; unallocated=$0.
Deterministic baseline: `[{"ad_variant_id":"ad_139","scope":{"scope_id":"scope_82"},"allocation_usd":79.0},{"ad_variant_id":"ad_139","scope":{"scope_id":"scope_61"},"allocation_usd":72.0}]`; unallocated=$0.0.

## case_32
Request: budget=$40; objective=cost_per_outcome; success_event=fulfilled_paid_featured_tiramisu_drink_order; secondary=paid_pickup_cancellation_rate <= 8%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 240 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_104 / scope_123 | True | 0 | 0 | None | None / unavailable / None | False / False | 40.0 | None | None | False |
| ad_106 / scope_123 | True | 0 | 0 | None | None / unavailable / None | False / False | 40.0 | None | None | False |
| ad_101 / scope_123 | True | 36.0 | 12 | 3.0 | 3.0 / confirmed / True | False / False | 40.0 | None | None | False |
| ad_102 / scope_123 | True | 36.0 | 18 | 2.0 | 2.0 / confirmed / True | False / False | 40.0 | None | None | False |
| ad_103 / scope_123 | True | 0 | 0 | None | None / unavailable / None | False / False | 40.0 | None | None | False |
| ad_175 / scope_123 | True | 0 | 0 | None | None / unavailable / None | False / False | 40.0 | None | None | False |
| ad_176 / scope_123 | True | 0 | 0 | None | None / unavailable / None | False / False | 40.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_102\",\"scope\":{\"scope_id\":\"scope_123\"},\"allocation_usd\":40}]"`; unallocated=$0.
Deterministic baseline: `[{"ad_variant_id":"ad_102","scope":{"scope_id":"scope_123"},"allocation_usd":40.0}]`; unallocated=$0.0.

## case_33
Request: budget=$50; objective=cost_per_outcome; success_event=first_paid_delivered_eligible_app_order; secondary=first_order_delivery_failure_rate <= 10%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 330 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_86 / scope_124 | True | 0 | 0 | None | None / unavailable / None | False / False | 50.0 | None | None | False |
| ad_85 / scope_124 | True | 40.0 | 10 | 4.0 | 4.0 / confirmed / True | False / False | 50.0 | None | None | False |
| ad_90 / scope_124 | True | 0 | 0 | None | None / unavailable / None | False / False | 50.0 | None | None | False |
| ad_87 / scope_124 | True | 0 | 0 | None | None / unavailable / None | False / False | 50.0 | None | None | False |
| ad_89 / scope_124 | True | 0 | 0 | None | None / unavailable / None | False / False | 50.0 | None | None | False |
| ad_171 / scope_124 | True | 0 | 0 | None | None / unavailable / None | False / False | 50.0 | None | None | False |
| ad_172 / scope_124 | True | 0 | 0 | None | None / unavailable / None | False / False | 50.0 | None | None | False |
| ad_189 / scope_124 | True | 0 | 0 | None | None / unavailable / None | False / False | 50.0 | None | None | False |
| ad_190 / scope_124 | True | 0 | 0 | None | None / unavailable / None | False / False | 50.0 | None | None | False |
| ad_216 / scope_124 | True | 0 | 0 | None | None / unavailable / None | False / False | 50.0 | None | None | False |
| ad_217 / scope_124 | True | 0 | 0 | None | None / unavailable / None | False / False | 50.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_85\",\"scope\":{\"scope_id\":\"scope_124\"},\"allocation_usd\":50}]"`; unallocated=$0.
Deterministic baseline: `[{"ad_variant_id":"ad_85","scope":{"scope_id":"scope_124"},"allocation_usd":50.0}]`; unallocated=$0.0.

## case_34
Request: budget=$0; objective=cost_per_outcome; success_event=first_fulfilled_attributed_app_order; secondary=seven_day_uninstall_rate <= 10%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 280 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_12 / scope_125 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_16 / scope_125 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_13 / scope_125 | True | 54.0 | 9 | 6.0 | 7.14 / confirmed / True | False / False | 0.0 | None | None | False |
| ad_14 / scope_125 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_15 / scope_125 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_146 / scope_125 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_192 / scope_125 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |
| ad_193 / scope_125 | True | 0 | 0 | None | None / unavailable / None | False / False | 0.0 | None | None | False |

Expected allocations: `"[]"`; unallocated=$0.
Deterministic baseline: `[]`; unallocated=$0.0.

## case_35
Request: budget=$70; objective=cost_per_outcome; success_event=attended_eligible_kangoo_e_tech_test_drive; secondary=dealer_no_show_rate <= 18%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 420 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_79 / scope_126 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |
| ad_75 / scope_126 | True | 45.0 | 15 | 3.0 | 10.0 / confirmed / True | False / False | 70.0 | 0.0 | None | True |
| ad_76 / scope_126 | True | 60.0 | 12 | 5.0 | 10.0 / confirmed / True | False / False | 70.0 | 50.0 | None | True |
| ad_80 / scope_126 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |
| ad_168 / scope_126 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |
| ad_169 / scope_126 | True | 0 | 0 | None | None / unavailable / None | False / False | 70.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_76\",\"scope\":{\"scope_id\":\"scope_126\"},\"allocation_usd\":50}]"`; unallocated=$20.
Deterministic baseline: `[{"ad_variant_id":"ad_76","scope":{"scope_id":"scope_126"},"allocation_usd":50.0}]`; unallocated=$20.0.

## case_636
Request: budget=$150; objective=cost_per_outcome; success_event=first_verified_assigned_workflow_after_install; secondary=workflow_verification_failure_rate <= 6%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 260 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_141 / scope_327 | True | 0 | 0 | None | None / unavailable / None | False / False | 150.0 | None | None | False |
| ad_142 / scope_327 | True | 80.0 | 22 | 3.6363636363636362 | 8.33 / confirmed / False | False / False | 150.0 | None | None | False |
| ad_139 / scope_327 | True | 80.0 | 19 | 4.2105263157894735 | 5.0 / confirmed / True | False / False | 150.0 | 90.0 | None | True |
| ad_140 / scope_327 | True | 0 | 0 | None | None / unavailable / None | False / False | 150.0 | None | None | False |
| ad_187 / scope_327 | True | 0 | 0 | None | None / unavailable / None | False / False | 150.0 | None | None | False |
| ad_202 / scope_327 | True | 0 | 0 | None | None / unavailable / None | False / False | 150.0 | None | None | False |
| ad_203 / scope_327 | True | 0 | 0 | None | None / unavailable / None | False / False | 150.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_139\",\"scope\":{\"scope_id\":\"scope_327\"},\"allocation_usd\":90}]"`; unallocated=$60.
Deterministic baseline: `[{"ad_variant_id":"ad_139","scope":{"scope_id":"scope_327"},"allocation_usd":90.0}]`; unallocated=$60.0.

## case_637
Request: budget=$150; objective=cost_per_outcome; success_event=first_verified_assigned_workflow_after_install; secondary=workflow_verification_failure_rate <= 6%; outcome_value=; incentive=; testing allowance text=['- **Testing allowance** Up to USD 260 of the total.']

| Candidate | Eligible | Spend | Outcomes | Objective value | Secondary % / status / pass | Pending outcome / secondary | Scope cap | Ad limit | Remaining capacity | Approval |
|---|---:|---:|---:|---:|---|---|---:|---:|---:|---|
| ad_141 / scope_328 | True | 0 | 0 | None | None / unavailable / None | False / False | 150.0 | None | None | False |
| ad_142 / scope_328 | True | 80.0 | 22 | 3.6363636363636362 | 8.33 / confirmed / False | False / False | 150.0 | None | None | False |
| ad_139 / scope_328 | True | 80.0 | 19 | 4.2105263157894735 | 5.0 / confirmed / True | False / False | 150.0 | 120.0 | None | True |
| ad_140 / scope_328 | True | 0 | 0 | None | None / unavailable / None | False / False | 150.0 | None | None | False |
| ad_187 / scope_328 | True | 0 | 0 | None | None / unavailable / None | False / False | 150.0 | None | None | False |
| ad_202 / scope_328 | True | 0 | 0 | None | None / unavailable / None | False / False | 150.0 | None | None | False |
| ad_203 / scope_328 | True | 0 | 0 | None | None / unavailable / None | False / False | 150.0 | None | None | False |

Expected allocations: `"[{\"ad_variant_id\":\"ad_139\",\"scope\":{\"scope_id\":\"scope_328\"},\"allocation_usd\":120}]"`; unallocated=$30.
Deterministic baseline: `[{"ad_variant_id":"ad_139","scope":{"scope_id":"scope_328"},"allocation_usd":120.0}]`; unallocated=$30.0.
