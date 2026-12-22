# Evidence reference diff — tuning

Expected references are classified using the ad/scope pair behind each source record. The request row is grouped with funded; source records without a funded pair are grouped with excluded/non-funded. This report reads worked plans for evaluation only; runtime uses source tables and never loads samples.

Source-ID inclusion match: 27/27 cases.

## case_01

Expected evidence IDs: 13; deterministic builder IDs: 24; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_01` — $180 remaining and 10% maximum uninstall rate
- `ab-test_01` — Boston video versus text comparison
- `outcome-report_04` — Text produced 8 qualifying Boston orders
- `secondary-report_02` — Boston text had 1 uninstall from 25 reviewed installs
- `ad-limit_01` — Boston text is capped at $55
- `outcome-report_06` — Video produced 15 qualifying Seattle orders
- `secondary-report_03` — Seattle video had 1 uninstall from 30 reviewed installs
- `video-segment_02` — Phone shot and “Order ahead in the app” at 00:03–00:04

### Expected IDs and wording for excluded or non-funded candidates

- `outcome-report_02` — Video produced 12 qualifying Boston orders
- `secondary-report_01` — Boston video had 3 uninstalls from 25 reviewed installs
- `secondary-report_04` — Seattle text uninstall count was pending
- `scope_29` — Seattle allocation limit is $110
- `delivery_04` — ad_12 ran in Seattle on May 31. $90 spent, 7,430 impressions, 151 clicks.

### Detail wording differences for shared source IDs

- `case_01` expected: $180 remaining and 10% maximum uninstall rate / ours: cost_per_outcome objective; budget $180; evidence cutoff 2026-06-05.
- `ab-test_01` expected: Boston video versus text comparison / ours: Completed comparison ab-test_01 arm arm_01 for ad_13.
- `outcome-report_02` expected: Video produced 12 qualifying Boston orders / ours: Boston qualifying outcome report for ad_13.
- `secondary-report_01` expected: Boston video had 3 uninstalls from 25 reviewed installs / ours: seven_day_uninstall_rate was 3 of 25 over 7 days.
- `outcome-report_04` expected: Text produced 8 qualifying Boston orders / ours: Boston qualifying outcome report for ad_12.
- `secondary-report_02` expected: Boston text had 1 uninstall from 25 reviewed installs / ours: seven_day_uninstall_rate was 1 of 25 over 7 days.
- `ad-limit_01` expected: Boston text is capped at $55 / ours: Boston operations cleared up to $55 of additional spend for this placement and variant.
- `outcome-report_06` expected: Video produced 15 qualifying Seattle orders / ours: Seattle qualifying outcome report for ad_13.
- `secondary-report_03` expected: Seattle video had 1 uninstall from 30 reviewed installs / ours: seven_day_uninstall_rate was 1 of 30 over 7 days.
- `secondary-report_04` expected: Seattle text uninstall count was pending / ours: seven_day_uninstall_rate is pending. Expected Jun 8.
- `scope_29` expected: Seattle allocation limit is $110 / ours: Eligible placement in Seattle. Spend cap $110.
- `video-segment_02` expected: Phone shot and “Order ahead in the app” at 00:03–00:04 / ours: Video segment evidence from 3000 to 4000 ms for ad_13.

### Missing expected IDs

- None

## case_02

Expected evidence IDs: 26; deterministic builder IDs: 72; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_02` — Lower cost per confirmed eligible kit request. The budget is $171 and the evidence cutoff is Jan 17.
- `outcome-report_32` — Chicago qualifying outcome report for ad_04
- `secondary-report_18` — Kit request rejection rate was 1 of 20 over 3 days.
- `outcome-report_12` — New York City qualifying outcome report for ad_05
- `secondary-report_07` — Kit request rejection rate was 1 of 20 over 3 days.
- `delivery_06` — ad_05 ran in New York City on Jan 6 and spent $52.
- `delivery_16` — ad_04 ran in Chicago on Jan 6 and spent $75.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_40` — Eligible placement in Chicago. Spend cap $77.
- `outcome-report_36` — Chicago qualifying outcome report for ad_01
- `secondary-report_21` — Kit request rejection rate was 1 of 14 over 3 days.
- `outcome-report_38` — Chicago qualifying outcome report for ad_03
- `secondary-report_22` — Kit request rejection rate was 1 of 11 over 3 days.
- `scope_54` — Eligible placement in New York City. Spend cap $77.
- `outcome-report_16` — New York City qualifying outcome report for ad_03
- `secondary-report_10` — Kit request rejection rate was 1 of 14 over 3 days.
- `outcome-report_34` — Chicago qualifying outcome report for ad_02
- `secondary-report_19` — Kit request rejection rate is pending. Expected Jan 18.
- `outcome-report_30` — Chicago qualifying outcome report for ad_05
- `secondary-report_17` — Kit request rejection rate was 5 of 25 over 3 days.
- `outcome-report_10` — New York City qualifying outcome report for ad_02
- `secondary-report_06` — Kit request rejection rate was 5 of 26 over 3 days.
- `outcome-report_14` — New York City qualifying outcome report for ad_04
- `secondary-report_08` — Kit request rejection rate is pending. Expected Jan 18.
- `outcome-report_18` — New York City qualifying outcome report for ad_01
- `secondary-report_11` — Kit request rejection rate was 1 of 9 over 3 days.
- `delivery_20` — ad_03 ran in Chicago on Jan 5. $63 spent, 3,964 impressions, 106 clicks.

### Detail wording differences for shared source IDs

- `case_02` expected: Lower cost per confirmed eligible kit request. The budget is $171 and the evidence cutoff is Jan 17. / ours: cost_per_outcome objective; budget $171; evidence cutoff 2026-01-17.
- `outcome-report_36` expected: Chicago qualifying outcome report for ad_01 / ours: Chicago qualifying outcome report for ad_01.
- `secondary-report_21` expected: Kit request rejection rate was 1 of 14 over 3 days. / ours: kit_request_rejection_rate was 1 of 14 over 3 days.
- `outcome-report_38` expected: Chicago qualifying outcome report for ad_03 / ours: Chicago qualifying outcome report for ad_03.
- `secondary-report_22` expected: Kit request rejection rate was 1 of 11 over 3 days. / ours: kit_request_rejection_rate was 1 of 11 over 3 days.
- `outcome-report_16` expected: New York City qualifying outcome report for ad_03 / ours: New York City qualifying outcome report for ad_03.
- `secondary-report_10` expected: Kit request rejection rate was 1 of 14 over 3 days. / ours: kit_request_rejection_rate was 1 of 14 over 3 days.
- `outcome-report_34` expected: Chicago qualifying outcome report for ad_02 / ours: Chicago qualifying outcome report for ad_02.
- `secondary-report_19` expected: Kit request rejection rate is pending. Expected Jan 18. / ours: kit_request_rejection_rate is pending. Expected Jan 18.
- `outcome-report_30` expected: Chicago qualifying outcome report for ad_05 / ours: Chicago qualifying outcome report for ad_05.
- `secondary-report_17` expected: Kit request rejection rate was 5 of 25 over 3 days. / ours: kit_request_rejection_rate was 5 of 25 over 3 days.
- `outcome-report_32` expected: Chicago qualifying outcome report for ad_04 / ours: Chicago qualifying outcome report for ad_04.
- `secondary-report_18` expected: Kit request rejection rate was 1 of 20 over 3 days. / ours: kit_request_rejection_rate was 1 of 20 over 3 days.
- `outcome-report_10` expected: New York City qualifying outcome report for ad_02 / ours: New York City qualifying outcome report for ad_02.
- `secondary-report_06` expected: Kit request rejection rate was 5 of 26 over 3 days. / ours: kit_request_rejection_rate was 5 of 26 over 3 days.
- `outcome-report_12` expected: New York City qualifying outcome report for ad_05 / ours: New York City qualifying outcome report for ad_05.
- `secondary-report_07` expected: Kit request rejection rate was 1 of 20 over 3 days. / ours: kit_request_rejection_rate was 1 of 20 over 3 days.
- `outcome-report_14` expected: New York City qualifying outcome report for ad_04 / ours: New York City qualifying outcome report for ad_04.
- `secondary-report_08` expected: Kit request rejection rate is pending. Expected Jan 18. / ours: kit_request_rejection_rate is pending. Expected Jan 18.
- `outcome-report_18` expected: New York City qualifying outcome report for ad_01 / ours: New York City qualifying outcome report for ad_01.
- `secondary-report_11` expected: Kit request rejection rate was 1 of 9 over 3 days. / ours: kit_request_rejection_rate was 1 of 9 over 3 days.
- `delivery_06` expected: ad_05 ran in New York City on Jan 6 and spent $52. / ours: ad_05 ran in New York City on Jan 6. $52 spent, 5,020 impressions, 129 clicks.
- `delivery_16` expected: ad_04 ran in Chicago on Jan 6 and spent $75. / ours: ad_04 ran in Chicago on Jan 6. $75 spent, 8,601 impressions, 98 clicks.

### Missing expected IDs

- None

## case_03

Expected evidence IDs: 25; deterministic builder IDs: 72; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_03` — Maximize confirmed results for net fulfilled featured apple unit. The budget is $185 and the evidence cutoff is Dec 11.
- `outcome-report_72` — Chicago qualifying outcome report for ad_06
- `secondary-report_40` — Late gift fulfillment rate was 1 of 24 over 3 days.
- `delivery_36` — ad_06 ran in Chicago on Nov 29 and spent $64.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_115` — Eligible placement in Twin Cities. Spend cap $0.
- `outcome-report_50` — Twin Cities qualifying outcome report for ad_08
- `secondary-report_28` — Late gift fulfillment rate was 4 of 21 over 3 days.
- `outcome-report_52` — Twin Cities qualifying outcome report for ad_06
- `secondary-report_29` — Late gift fulfillment rate was 1 of 15 over 3 days.
- `outcome-report_56` — Twin Cities qualifying outcome report for ad_09
- `secondary-report_32` — Late gift fulfillment rate was 1 of 9 over 3 days.
- `outcome-report_58` — Twin Cities qualifying outcome report for ad_07
- `secondary-report_33` — Late gift fulfillment rate was 1 of 7 over 3 days.
- `scope_76` — Eligible placement in Chicago. Spend cap $73.
- `outcome-report_78` — Chicago qualifying outcome report for ad_07
- `secondary-report_44` — Late gift fulfillment rate was 1 of 6 over 3 days.
- `outcome-report_54` — Twin Cities qualifying outcome report for ad_11
- `secondary-report_30` — Late gift fulfillment rate is pending. Expected Dec 12.
- `outcome-report_76` — Chicago qualifying outcome report for ad_09
- `secondary-report_43` — Late gift fulfillment rate was 1 of 10 over 3 days.
- `outcome-report_70` — Chicago qualifying outcome report for ad_08
- `secondary-report_39` — Late gift fulfillment rate was 4 of 23 over 3 days.
- `outcome-report_74` — Chicago qualifying outcome report for ad_11
- `secondary-report_41` — Late gift fulfillment rate is pending. Expected Dec 12.
- `delivery_35` — ad_08 ran in Chicago on Nov 30. $64 spent, 7,734 impressions, 152 clicks.

### Detail wording differences for shared source IDs

- `case_03` expected: Maximize confirmed results for net fulfilled featured apple unit. The budget is $185 and the evidence cutoff is Dec 11. / ours: max_confirmed_outcomes objective; budget $185; evidence cutoff 2026-12-11.
- `outcome-report_50` expected: Twin Cities qualifying outcome report for ad_08 / ours: Twin Cities qualifying outcome report for ad_08.
- `secondary-report_28` expected: Late gift fulfillment rate was 4 of 21 over 3 days. / ours: late_gift_fulfillment_rate was 4 of 21 over 3 days.
- `outcome-report_52` expected: Twin Cities qualifying outcome report for ad_06 / ours: Twin Cities qualifying outcome report for ad_06.
- `secondary-report_29` expected: Late gift fulfillment rate was 1 of 15 over 3 days. / ours: late_gift_fulfillment_rate was 1 of 15 over 3 days.
- `outcome-report_56` expected: Twin Cities qualifying outcome report for ad_09 / ours: Twin Cities qualifying outcome report for ad_09.
- `secondary-report_32` expected: Late gift fulfillment rate was 1 of 9 over 3 days. / ours: late_gift_fulfillment_rate was 1 of 9 over 3 days.
- `outcome-report_58` expected: Twin Cities qualifying outcome report for ad_07 / ours: Twin Cities qualifying outcome report for ad_07.
- `secondary-report_33` expected: Late gift fulfillment rate was 1 of 7 over 3 days. / ours: late_gift_fulfillment_rate was 1 of 7 over 3 days.
- `outcome-report_78` expected: Chicago qualifying outcome report for ad_07 / ours: Chicago qualifying outcome report for ad_07.
- `secondary-report_44` expected: Late gift fulfillment rate was 1 of 6 over 3 days. / ours: late_gift_fulfillment_rate was 1 of 6 over 3 days.
- `outcome-report_54` expected: Twin Cities qualifying outcome report for ad_11 / ours: Twin Cities qualifying outcome report for ad_11.
- `secondary-report_30` expected: Late gift fulfillment rate is pending. Expected Dec 12. / ours: late_gift_fulfillment_rate is pending. Expected Dec 12.
- `outcome-report_72` expected: Chicago qualifying outcome report for ad_06 / ours: Chicago qualifying outcome report for ad_06.
- `secondary-report_40` expected: Late gift fulfillment rate was 1 of 24 over 3 days. / ours: late_gift_fulfillment_rate was 1 of 24 over 3 days.
- `outcome-report_76` expected: Chicago qualifying outcome report for ad_09 / ours: Chicago qualifying outcome report for ad_09.
- `secondary-report_43` expected: Late gift fulfillment rate was 1 of 10 over 3 days. / ours: late_gift_fulfillment_rate was 1 of 10 over 3 days.
- `outcome-report_70` expected: Chicago qualifying outcome report for ad_08 / ours: Chicago qualifying outcome report for ad_08.
- `secondary-report_39` expected: Late gift fulfillment rate was 4 of 23 over 3 days. / ours: late_gift_fulfillment_rate was 4 of 23 over 3 days.
- `outcome-report_74` expected: Chicago qualifying outcome report for ad_11 / ours: Chicago qualifying outcome report for ad_11.
- `secondary-report_41` expected: Late gift fulfillment rate is pending. Expected Dec 12. / ours: late_gift_fulfillment_rate is pending. Expected Dec 12.
- `delivery_36` expected: ad_06 ran in Chicago on Nov 29 and spent $64. / ours: ad_06 ran in Chicago on Nov 29. $64 spent, 7,263 impressions, 71 clicks.

### Missing expected IDs

- None

## case_04

Expected evidence IDs: 25; deterministic builder IDs: 104; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_04` — Lower cost per first fulfilled attributed app order. The budget is $165 and the evidence cutoff is May 26.
- `outcome-report_92` — Seattle qualifying outcome report for ad_16
- `secondary-report_51` — Seven-day uninstall rate was 1 of 30 over 7 days.
- `delivery_46` — ad_16 ran in Seattle on May 13 and spent $67.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_69` — Eligible placement in Seattle. Spend cap $81.
- `outcome-report_90` — Seattle qualifying outcome report for ad_14
- `secondary-report_50` — Seven-day uninstall rate was 7 of 38 over 7 days.
- `scope_103` — Eligible placement in Boston. Spend cap $0.
- `outcome-report_112` — Boston qualifying outcome report for ad_12
- `secondary-report_62` — Seven-day uninstall rate was 1 of 40 over 7 days.
- `outcome-report_114` — Boston qualifying outcome report for ad_15
- `secondary-report_63` — Seven-day uninstall rate is pending. Expected May 27.
- `outcome-report_118` — Boston qualifying outcome report for ad_14
- `secondary-report_66` — Seven-day uninstall rate was 1 of 36 over 7 days.
- `outcome-report_94` — Seattle qualifying outcome report for ad_15
- `secondary-report_52` — Seven-day uninstall rate is pending. Expected May 27.
- `outcome-report_110` — Boston qualifying outcome report for ad_13
- `secondary-report_61` — Seven-day uninstall rate was 5 of 29 over 7 days.
- `outcome-report_116` — Boston qualifying outcome report for ad_16
- `secondary-report_65` — Seven-day uninstall rate was 1 of 47 over 7 days.
- `outcome-report_96` — Seattle qualifying outcome report for ad_13
- `secondary-report_54` — Seven-day uninstall rate was 1 of 39 over 7 days.
- `outcome-report_98` — Seattle qualifying outcome report for ad_12
- `secondary-report_55` — Seven-day uninstall rate was 1 of 39 over 7 days.
- `delivery_47` — ad_15 ran in Seattle on May 14. $76 spent, 4,659 impressions, 62 clicks.

### Detail wording differences for shared source IDs

- `case_04` expected: Lower cost per first fulfilled attributed app order. The budget is $165 and the evidence cutoff is May 26. / ours: cost_per_outcome objective; budget $165; evidence cutoff 2026-05-26.
- `outcome-report_90` expected: Seattle qualifying outcome report for ad_14 / ours: Seattle qualifying outcome report for ad_14.
- `secondary-report_50` expected: Seven-day uninstall rate was 7 of 38 over 7 days. / ours: seven_day_uninstall_rate was 7 of 38 over 7 days.
- `outcome-report_92` expected: Seattle qualifying outcome report for ad_16 / ours: Seattle qualifying outcome report for ad_16.
- `secondary-report_51` expected: Seven-day uninstall rate was 1 of 30 over 7 days. / ours: seven_day_uninstall_rate was 1 of 30 over 7 days.
- `outcome-report_112` expected: Boston qualifying outcome report for ad_12 / ours: Boston qualifying outcome report for ad_12.
- `secondary-report_62` expected: Seven-day uninstall rate was 1 of 40 over 7 days. / ours: seven_day_uninstall_rate was 1 of 40 over 7 days.
- `outcome-report_114` expected: Boston qualifying outcome report for ad_15 / ours: Boston qualifying outcome report for ad_15.
- `secondary-report_63` expected: Seven-day uninstall rate is pending. Expected May 27. / ours: seven_day_uninstall_rate is pending. Expected May 27.
- `outcome-report_118` expected: Boston qualifying outcome report for ad_14 / ours: Boston qualifying outcome report for ad_14.
- `secondary-report_66` expected: Seven-day uninstall rate was 1 of 36 over 7 days. / ours: seven_day_uninstall_rate was 1 of 36 over 7 days.
- `outcome-report_94` expected: Seattle qualifying outcome report for ad_15 / ours: Seattle qualifying outcome report for ad_15.
- `secondary-report_52` expected: Seven-day uninstall rate is pending. Expected May 27. / ours: seven_day_uninstall_rate is pending. Expected May 27.
- `outcome-report_110` expected: Boston qualifying outcome report for ad_13 / ours: Boston qualifying outcome report for ad_13.
- `secondary-report_61` expected: Seven-day uninstall rate was 5 of 29 over 7 days. / ours: seven_day_uninstall_rate was 5 of 29 over 7 days.
- `outcome-report_116` expected: Boston qualifying outcome report for ad_16 / ours: Boston qualifying outcome report for ad_16.
- `secondary-report_65` expected: Seven-day uninstall rate was 1 of 47 over 7 days. / ours: seven_day_uninstall_rate was 1 of 47 over 7 days.
- `outcome-report_96` expected: Seattle qualifying outcome report for ad_13 / ours: Seattle qualifying outcome report for ad_13.
- `secondary-report_54` expected: Seven-day uninstall rate was 1 of 39 over 7 days. / ours: seven_day_uninstall_rate was 1 of 39 over 7 days.
- `outcome-report_98` expected: Seattle qualifying outcome report for ad_12 / ours: Seattle qualifying outcome report for ad_12.
- `secondary-report_55` expected: Seven-day uninstall rate was 1 of 39 over 7 days. / ours: seven_day_uninstall_rate was 1 of 39 over 7 days.
- `delivery_46` expected: ad_16 ran in Seattle on May 13 and spent $67. / ours: ad_16 ran in Seattle on May 13. $67 spent, 7,490 impressions, 133 clicks.

### Missing expected IDs

- None

## case_05

Expected evidence IDs: 25; deterministic builder IDs: 112; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_05` — Lower cost per confirmed eligible gift claim. The budget is $182 and the evidence cutoff is Dec 7.
- `outcome-report_152` — West Midlands qualifying outcome report for ad_21
- `secondary-report_84` — Gift claim rejection rate was 1 of 23 over 3 days.
- `outcome-report_132` — Greater London qualifying outcome report for ad_23
- `secondary-report_73` — Gift claim rejection rate was 1 of 23 over 3 days.
- `delivery_76` — ad_21 ran in West Midlands on Nov 25 and spent $53.
- `delivery_66` — ad_23 ran in Greater London on Nov 26 and spent $77.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_88` — Eligible placement in Greater London. Spend cap $74.
- `outcome-report_134` — Greater London qualifying outcome report for ad_22
- `secondary-report_74` — Gift claim rejection rate is pending. Expected Dec 8.
- `outcome-report_138` — Greater London qualifying outcome report for ad_21
- `secondary-report_77` — Gift claim rejection rate was 1 of 15 over 3 days.
- `scope_117` — Eligible placement in West Midlands. Spend cap $87.
- `outcome-report_156` — West Midlands qualifying outcome report for ad_18
- `secondary-report_87` — Gift claim rejection rate was 1 of 18 over 3 days.
- `outcome-report_150` — West Midlands qualifying outcome report for ad_23
- `secondary-report_83` — Gift claim rejection rate was 6 of 32 over 3 days.
- `outcome-report_158` — West Midlands qualifying outcome report for ad_22
- `secondary-report_88` — Gift claim rejection rate was 1 of 14 over 3 days.
- `outcome-report_130` — Greater London qualifying outcome report for ad_19
- `secondary-report_72` — Gift claim rejection rate was 6 of 30 over 3 days.
- `outcome-report_136` — Greater London qualifying outcome report for ad_18
- `secondary-report_76` — Gift claim rejection rate was 1 of 18 over 3 days.
- `outcome-report_154` — West Midlands qualifying outcome report for ad_19
- `secondary-report_85` — Gift claim rejection rate is pending. Expected Dec 8.

### Detail wording differences for shared source IDs

- `case_05` expected: Lower cost per confirmed eligible gift claim. The budget is $182 and the evidence cutoff is Dec 7. / ours: cost_per_outcome objective; budget $182; evidence cutoff 2026-12-07.
- `outcome-report_134` expected: Greater London qualifying outcome report for ad_22 / ours: Greater London qualifying outcome report for ad_22.
- `secondary-report_74` expected: Gift claim rejection rate is pending. Expected Dec 8. / ours: gift_claim_rejection_rate is pending. Expected Dec 8.
- `outcome-report_138` expected: Greater London qualifying outcome report for ad_21 / ours: Greater London qualifying outcome report for ad_21.
- `secondary-report_77` expected: Gift claim rejection rate was 1 of 15 over 3 days. / ours: gift_claim_rejection_rate was 1 of 15 over 3 days.
- `outcome-report_156` expected: West Midlands qualifying outcome report for ad_18 / ours: West Midlands qualifying outcome report for ad_18.
- `secondary-report_87` expected: Gift claim rejection rate was 1 of 18 over 3 days. / ours: gift_claim_rejection_rate was 1 of 18 over 3 days.
- `outcome-report_150` expected: West Midlands qualifying outcome report for ad_23 / ours: West Midlands qualifying outcome report for ad_23.
- `secondary-report_83` expected: Gift claim rejection rate was 6 of 32 over 3 days. / ours: gift_claim_rejection_rate was 6 of 32 over 3 days.
- `outcome-report_152` expected: West Midlands qualifying outcome report for ad_21 / ours: West Midlands qualifying outcome report for ad_21.
- `secondary-report_84` expected: Gift claim rejection rate was 1 of 23 over 3 days. / ours: gift_claim_rejection_rate was 1 of 23 over 3 days.
- `outcome-report_158` expected: West Midlands qualifying outcome report for ad_22 / ours: West Midlands qualifying outcome report for ad_22.
- `secondary-report_88` expected: Gift claim rejection rate was 1 of 14 over 3 days. / ours: gift_claim_rejection_rate was 1 of 14 over 3 days.
- `outcome-report_130` expected: Greater London qualifying outcome report for ad_19 / ours: Greater London qualifying outcome report for ad_19.
- `secondary-report_72` expected: Gift claim rejection rate was 6 of 30 over 3 days. / ours: gift_claim_rejection_rate was 6 of 30 over 3 days.
- `outcome-report_132` expected: Greater London qualifying outcome report for ad_23 / ours: Greater London qualifying outcome report for ad_23.
- `secondary-report_73` expected: Gift claim rejection rate was 1 of 23 over 3 days. / ours: gift_claim_rejection_rate was 1 of 23 over 3 days.
- `outcome-report_136` expected: Greater London qualifying outcome report for ad_18 / ours: Greater London qualifying outcome report for ad_18.
- `secondary-report_76` expected: Gift claim rejection rate was 1 of 18 over 3 days. / ours: gift_claim_rejection_rate was 1 of 18 over 3 days.
- `outcome-report_154` expected: West Midlands qualifying outcome report for ad_19 / ours: West Midlands qualifying outcome report for ad_19.
- `secondary-report_85` expected: Gift claim rejection rate is pending. Expected Dec 8. / ours: gift_claim_rejection_rate is pending. Expected Dec 8.
- `delivery_76` expected: ad_21 ran in West Midlands on Nov 25 and spent $53. / ours: ad_21 ran in West Midlands on Nov 25. $53 spent, 3,683 impressions, 123 clicks.
- `delivery_66` expected: ad_23 ran in Greater London on Nov 26 and spent $77. / ours: ad_23 ran in Greater London on Nov 26. $77 spent, 6,091 impressions, 60 clicks.

### Missing expected IDs

- None

## case_06

Expected evidence IDs: 21; deterministic builder IDs: 59; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_06` — Lower cost per unique confirmed intended guide download. The budget is $160 and the evidence cutoff is Feb 4.
- `outcome-report_172` — United States qualifying outcome report for ad_27
- `secondary-report_95` — Guide delivery failure rate was 1 of 19 over 3 days.
- `outcome-report_188` — Canada qualifying outcome report for ad_27
- `secondary-report_104` — Guide delivery failure rate was 1 of 20 over 3 days.
- `delivery_86` — ad_27 ran in the United States on Jan 22 and spent $51.
- `delivery_94` — ad_27 ran in Canada on Jan 24 and spent $54.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_02` — Eligible placement in the United States. Spend cap $74.
- `scope_104` — Eligible placement in Canada. Spend cap $95.
- `outcome-report_190` — Canada qualifying outcome report for ad_24
- `secondary-report_105` — Guide delivery failure rate is pending. Expected Feb 5.
- `outcome-report_192` — Canada qualifying outcome report for ad_25
- `secondary-report_107` — Guide delivery failure rate was 1 of 13 over 3 days.
- `outcome-report_186` — Canada qualifying outcome report for ad_26
- `secondary-report_103` — Guide delivery failure rate was 5 of 25 over 3 days.
- `outcome-report_170` — United States qualifying outcome report for ad_24
- `secondary-report_94` — Guide delivery failure rate was 5 of 25 over 3 days.
- `outcome-report_174` — United States qualifying outcome report for ad_25
- `secondary-report_96` — Guide delivery failure rate is pending. Expected Feb 5.
- `outcome-report_176` — United States qualifying outcome report for ad_26
- `secondary-report_98` — Guide delivery failure rate was 1 of 14 over 3 days.

### Detail wording differences for shared source IDs

- `case_06` expected: Lower cost per unique confirmed intended guide download. The budget is $160 and the evidence cutoff is Feb 4. / ours: cost_per_outcome objective; budget $160; evidence cutoff 2026-02-04.
- `scope_02` expected: Eligible placement in the United States. Spend cap $74. / ours: Eligible placement in United States. Spend cap $74.
- `outcome-report_172` expected: United States qualifying outcome report for ad_27 / ours: United States qualifying outcome report for ad_27.
- `secondary-report_95` expected: Guide delivery failure rate was 1 of 19 over 3 days. / ours: guide_delivery_failure_rate was 1 of 19 over 3 days.
- `outcome-report_190` expected: Canada qualifying outcome report for ad_24 / ours: Canada qualifying outcome report for ad_24.
- `secondary-report_105` expected: Guide delivery failure rate is pending. Expected Feb 5. / ours: guide_delivery_failure_rate is pending. Expected Feb 5.
- `outcome-report_192` expected: Canada qualifying outcome report for ad_25 / ours: Canada qualifying outcome report for ad_25.
- `secondary-report_107` expected: Guide delivery failure rate was 1 of 13 over 3 days. / ours: guide_delivery_failure_rate was 1 of 13 over 3 days.
- `outcome-report_186` expected: Canada qualifying outcome report for ad_26 / ours: Canada qualifying outcome report for ad_26.
- `secondary-report_103` expected: Guide delivery failure rate was 5 of 25 over 3 days. / ours: guide_delivery_failure_rate was 5 of 25 over 3 days.
- `outcome-report_170` expected: United States qualifying outcome report for ad_24 / ours: United States qualifying outcome report for ad_24.
- `secondary-report_94` expected: Guide delivery failure rate was 5 of 25 over 3 days. / ours: guide_delivery_failure_rate was 5 of 25 over 3 days.
- `outcome-report_174` expected: United States qualifying outcome report for ad_25 / ours: United States qualifying outcome report for ad_25.
- `secondary-report_96` expected: Guide delivery failure rate is pending. Expected Feb 5. / ours: guide_delivery_failure_rate is pending. Expected Feb 5.
- `outcome-report_176` expected: United States qualifying outcome report for ad_26 / ours: United States qualifying outcome report for ad_26.
- `secondary-report_98` expected: Guide delivery failure rate was 1 of 14 over 3 days. / ours: guide_delivery_failure_rate was 1 of 14 over 3 days.
- `outcome-report_188` expected: Canada qualifying outcome report for ad_27 / ours: Canada qualifying outcome report for ad_27.
- `secondary-report_104` expected: Guide delivery failure rate was 1 of 20 over 3 days. / ours: guide_delivery_failure_rate was 1 of 20 over 3 days.
- `delivery_86` expected: ad_27 ran in the United States on Jan 22 and spent $51. / ours: ad_27 ran in United States on Jan 22. $51 spent, 4,540 impressions, 58 clicks.
- `delivery_94` expected: ad_27 ran in Canada on Jan 24 and spent $54. / ours: ad_27 ran in Canada on Jan 24. $54 spent, 9,025 impressions, 136 clicks.

### Missing expected IDs

- None

## case_07

Expected evidence IDs: 21; deterministic builder IDs: 75; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_07` — Lower cost per four distinct lines active and ports complete. The budget is $200 and the evidence cutoff is Mar 10.
- `outcome-report_204` — Dallas–Fort Worth qualifying outcome report for ad_31
- `secondary-report_113` — Port completion failure rate was 1 of 14 over 3 days.
- `outcome-report_220` — Houston qualifying outcome report for ad_28
- `secondary-report_122` — Port completion failure rate was 1 of 14 over 3 days.
- `delivery_102` — ad_31 ran in Dallas–Fort Worth on Feb 26 and spent $66.
- `delivery_110` — ad_28 ran in Houston on Feb 26 and spent $73.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_92` — Eligible placement in Dallas–Fort Worth. Spend cap $65.
- `outcome-report_208` — Dallas–Fort Worth qualifying outcome report for ad_30
- `secondary-report_116` — Port completion failure rate was 1 of 8 over 3 days.
- `scope_48` — Eligible placement in Houston. Spend cap $78.
- `outcome-report_218` — Houston qualifying outcome report for ad_29
- `secondary-report_121` — Port completion failure rate was 3 of 17 over 3 days.
- `outcome-report_202` — Dallas–Fort Worth qualifying outcome report for ad_28
- `secondary-report_112` — Port completion failure rate was 3 of 17 over 3 days.
- `outcome-report_224` — Houston qualifying outcome report for ad_30
- `secondary-report_125` — Port completion failure rate was 1 of 6 over 3 days.
- `outcome-report_206` — Dallas–Fort Worth qualifying outcome report for ad_29
- `secondary-report_114` — Port completion failure rate is pending. Expected Mar 11.
- `outcome-report_222` — Houston qualifying outcome report for ad_31
- `secondary-report_123` — Port completion failure rate is pending. Expected Mar 11.

### Detail wording differences for shared source IDs

- `case_07` expected: Lower cost per four distinct lines active and ports complete. The budget is $200 and the evidence cutoff is Mar 10. / ours: cost_per_outcome objective; budget $200; evidence cutoff 2026-03-10.
- `outcome-report_208` expected: Dallas–Fort Worth qualifying outcome report for ad_30 / ours: Dallas–Fort Worth qualifying outcome report for ad_30.
- `secondary-report_116` expected: Port completion failure rate was 1 of 8 over 3 days. / ours: port_completion_failure_rate was 1 of 8 over 3 days.
- `outcome-report_218` expected: Houston qualifying outcome report for ad_29 / ours: Houston qualifying outcome report for ad_29.
- `secondary-report_121` expected: Port completion failure rate was 3 of 17 over 3 days. / ours: port_completion_failure_rate was 3 of 17 over 3 days.
- `outcome-report_202` expected: Dallas–Fort Worth qualifying outcome report for ad_28 / ours: Dallas–Fort Worth qualifying outcome report for ad_28.
- `secondary-report_112` expected: Port completion failure rate was 3 of 17 over 3 days. / ours: port_completion_failure_rate was 3 of 17 over 3 days.
- `outcome-report_224` expected: Houston qualifying outcome report for ad_30 / ours: Houston qualifying outcome report for ad_30.
- `secondary-report_125` expected: Port completion failure rate was 1 of 6 over 3 days. / ours: port_completion_failure_rate was 1 of 6 over 3 days.
- `outcome-report_204` expected: Dallas–Fort Worth qualifying outcome report for ad_31 / ours: Dallas–Fort Worth qualifying outcome report for ad_31.
- `secondary-report_113` expected: Port completion failure rate was 1 of 14 over 3 days. / ours: port_completion_failure_rate was 1 of 14 over 3 days.
- `outcome-report_206` expected: Dallas–Fort Worth qualifying outcome report for ad_29 / ours: Dallas–Fort Worth qualifying outcome report for ad_29.
- `secondary-report_114` expected: Port completion failure rate is pending. Expected Mar 11. / ours: port_completion_failure_rate is pending. Expected Mar 11.
- `outcome-report_220` expected: Houston qualifying outcome report for ad_28 / ours: Houston qualifying outcome report for ad_28.
- `secondary-report_122` expected: Port completion failure rate was 1 of 14 over 3 days. / ours: port_completion_failure_rate was 1 of 14 over 3 days.
- `outcome-report_222` expected: Houston qualifying outcome report for ad_31 / ours: Houston qualifying outcome report for ad_31.
- `secondary-report_123` expected: Port completion failure rate is pending. Expected Mar 11. / ours: port_completion_failure_rate is pending. Expected Mar 11.
- `delivery_102` expected: ad_31 ran in Dallas–Fort Worth on Feb 26 and spent $66. / ours: ad_31 ran in Dallas–Fort Worth on Feb 26. $66 spent, 4,362 impressions, 94 clicks.
- `delivery_110` expected: ad_28 ran in Houston on Feb 26 and spent $73. / ours: ad_28 ran in Houston on Feb 26. $73 spent, 8,834 impressions, 117 clicks.

### Missing expected IDs

- None

## case_08

Expected evidence IDs: 24; deterministic builder IDs: 88; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_08` — Lower cost per retained eligible stack case order. The budget is $131 and the evidence cutoff is May 7.
- `outcome-report_236` — Mumbai qualifying outcome report for ad_36
- `secondary-report_131` — Compatible case return rate was 1 of 16 over 7 days.
- `delivery_118` — ad_36 ran in Mumbai on Apr 26 and spent $51.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_119` — Eligible placement in Mumbai. Spend cap $82.
- `outcome-report_238` — Mumbai qualifying outcome report for ad_32
- `secondary-report_132` — Compatible case return rate is pending. Expected May 8.
- `scope_24` — Eligible placement in Delhi NCR. Spend cap $0.
- `outcome-report_262` — Delhi NCR qualifying outcome report for ad_33
- `secondary-report_146` — Compatible case return rate was 1 of 8 over 7 days.
- `outcome-report_234` — Mumbai qualifying outcome report for ad_35
- `secondary-report_130` — Compatible case return rate was 5 of 25 over 7 days.
- `outcome-report_256` — Delhi NCR qualifying outcome report for ad_35
- `secondary-report_142` — Compatible case return rate was 1 of 16 over 7 days.
- `outcome-report_258` — Delhi NCR qualifying outcome report for ad_34
- `secondary-report_143` — Compatible case return rate is pending. Expected May 8.
- `outcome-report_260` — Delhi NCR qualifying outcome report for ad_32
- `secondary-report_145` — Compatible case return rate was 1 of 11 over 7 days.
- `outcome-report_240` — Mumbai qualifying outcome report for ad_33
- `secondary-report_134` — Compatible case return rate was 1 of 11 over 7 days.
- `outcome-report_242` — Mumbai qualifying outcome report for ad_34
- `secondary-report_135` — Compatible case return rate was 1 of 9 over 7 days.
- `outcome-report_254` — Delhi NCR qualifying outcome report for ad_36
- `secondary-report_141` — Compatible case return rate was 5 of 25 over 7 days.

### Detail wording differences for shared source IDs

- `case_08` expected: Lower cost per retained eligible stack case order. The budget is $131 and the evidence cutoff is May 7. / ours: cost_per_outcome objective; budget $131; evidence cutoff 2026-05-07.
- `outcome-report_238` expected: Mumbai qualifying outcome report for ad_32 / ours: Mumbai qualifying outcome report for ad_32.
- `secondary-report_132` expected: Compatible case return rate is pending. Expected May 8. / ours: compatible_case_return_rate is pending. Expected May 8.
- `outcome-report_262` expected: Delhi NCR qualifying outcome report for ad_33 / ours: Delhi NCR qualifying outcome report for ad_33.
- `secondary-report_146` expected: Compatible case return rate was 1 of 8 over 7 days. / ours: compatible_case_return_rate was 1 of 8 over 7 days.
- `outcome-report_234` expected: Mumbai qualifying outcome report for ad_35 / ours: Mumbai qualifying outcome report for ad_35.
- `secondary-report_130` expected: Compatible case return rate was 5 of 25 over 7 days. / ours: compatible_case_return_rate was 5 of 25 over 7 days.
- `outcome-report_256` expected: Delhi NCR qualifying outcome report for ad_35 / ours: Delhi NCR qualifying outcome report for ad_35.
- `secondary-report_142` expected: Compatible case return rate was 1 of 16 over 7 days. / ours: compatible_case_return_rate was 1 of 16 over 7 days.
- `outcome-report_258` expected: Delhi NCR qualifying outcome report for ad_34 / ours: Delhi NCR qualifying outcome report for ad_34.
- `secondary-report_143` expected: Compatible case return rate is pending. Expected May 8. / ours: compatible_case_return_rate is pending. Expected May 8.
- `outcome-report_260` expected: Delhi NCR qualifying outcome report for ad_32 / ours: Delhi NCR qualifying outcome report for ad_32.
- `secondary-report_145` expected: Compatible case return rate was 1 of 11 over 7 days. / ours: compatible_case_return_rate was 1 of 11 over 7 days.
- `outcome-report_236` expected: Mumbai qualifying outcome report for ad_36 / ours: Mumbai qualifying outcome report for ad_36.
- `secondary-report_131` expected: Compatible case return rate was 1 of 16 over 7 days. / ours: compatible_case_return_rate was 1 of 16 over 7 days.
- `outcome-report_240` expected: Mumbai qualifying outcome report for ad_33 / ours: Mumbai qualifying outcome report for ad_33.
- `secondary-report_134` expected: Compatible case return rate was 1 of 11 over 7 days. / ours: compatible_case_return_rate was 1 of 11 over 7 days.
- `outcome-report_242` expected: Mumbai qualifying outcome report for ad_34 / ours: Mumbai qualifying outcome report for ad_34.
- `secondary-report_135` expected: Compatible case return rate was 1 of 9 over 7 days. / ours: compatible_case_return_rate was 1 of 9 over 7 days.
- `outcome-report_254` expected: Delhi NCR qualifying outcome report for ad_36 / ours: Delhi NCR qualifying outcome report for ad_36.
- `secondary-report_141` expected: Compatible case return rate was 5 of 25 over 7 days. / ours: compatible_case_return_rate was 5 of 25 over 7 days.
- `delivery_118` expected: ad_36 ran in Mumbai on Apr 26 and spent $51. / ours: ad_36 ran in Mumbai on Apr 26. $51 spent, 5,623 impressions, 121 clicks.

### Missing expected IDs

- None

## case_09

Expected evidence IDs: 23; deterministic builder IDs: 59; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_09` — Lower cost per first completed eligible trade in estimate. The budget is $200 and the evidence cutoff is Nov 7.
- `outcome-report_276` — California qualifying outcome report for ad_38
- `secondary-report_153` — Trade in estimate disqualification rate was 1 of 19 over 3 days.
- `outcome-report_292` — New York qualifying outcome report for ad_40
- `secondary-report_162` — Trade in estimate disqualification rate was 1 of 18 over 3 days.
- `delivery_138` — ad_38 ran in California on Oct 25 and spent $59.
- `delivery_146` — ad_40 ran in New York on Oct 27 and spent $73.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_118` — Eligible placement in California. Spend cap $98.
- `outcome-report_280` — California qualifying outcome report for ad_40
- `secondary-report_156` — Trade in estimate disqualification rate was 1 of 14 over 3 days.
- `scope_90` — Eligible placement in New York. Spend cap $66.
- `outcome-report_290` — New York qualifying outcome report for ad_37
- `secondary-report_161` — Trade in estimate disqualification rate was 5 of 25 over 3 days.
- `outcome-report_296` — New York qualifying outcome report for ad_38
- `secondary-report_165` — Trade in estimate disqualification rate was 1 of 14 over 3 days.
- `outcome-report_274` — California qualifying outcome report for ad_37
- `secondary-report_152` — Trade in estimate disqualification rate was 5 of 25 over 3 days.
- `outcome-report_278` — California qualifying outcome report for ad_39
- `secondary-report_154` — Trade in estimate disqualification rate is pending. Expected Nov 8.
- `outcome-report_294` — New York qualifying outcome report for ad_39
- `secondary-report_163` — Trade in estimate disqualification rate is pending. Expected Nov 8.
- `ad_38` — Apple ad copy, CTA, and linked creative.
- `ad_40` — Apple ad copy, CTA, and linked creative.

### Detail wording differences for shared source IDs

- `case_09` expected: Lower cost per first completed eligible trade in estimate. The budget is $200 and the evidence cutoff is Nov 7. / ours: cost_per_outcome objective; budget $200; evidence cutoff 2026-11-07.
- `outcome-report_276` expected: California qualifying outcome report for ad_38 / ours: California qualifying outcome report for ad_38.
- `secondary-report_153` expected: Trade in estimate disqualification rate was 1 of 19 over 3 days. / ours: trade_in_estimate_disqualification_rate was 1 of 19 over 3 days.
- `outcome-report_280` expected: California qualifying outcome report for ad_40 / ours: California qualifying outcome report for ad_40.
- `secondary-report_156` expected: Trade in estimate disqualification rate was 1 of 14 over 3 days. / ours: trade_in_estimate_disqualification_rate was 1 of 14 over 3 days.
- `outcome-report_290` expected: New York qualifying outcome report for ad_37 / ours: New York qualifying outcome report for ad_37.
- `secondary-report_161` expected: Trade in estimate disqualification rate was 5 of 25 over 3 days. / ours: trade_in_estimate_disqualification_rate was 5 of 25 over 3 days.
- `outcome-report_296` expected: New York qualifying outcome report for ad_38 / ours: New York qualifying outcome report for ad_38.
- `secondary-report_165` expected: Trade in estimate disqualification rate was 1 of 14 over 3 days. / ours: trade_in_estimate_disqualification_rate was 1 of 14 over 3 days.
- `outcome-report_274` expected: California qualifying outcome report for ad_37 / ours: California qualifying outcome report for ad_37.
- `secondary-report_152` expected: Trade in estimate disqualification rate was 5 of 25 over 3 days. / ours: trade_in_estimate_disqualification_rate was 5 of 25 over 3 days.
- `outcome-report_278` expected: California qualifying outcome report for ad_39 / ours: California qualifying outcome report for ad_39.
- `secondary-report_154` expected: Trade in estimate disqualification rate is pending. Expected Nov 8. / ours: trade_in_estimate_disqualification_rate is pending. Expected Nov 8.
- `outcome-report_292` expected: New York qualifying outcome report for ad_40 / ours: New York qualifying outcome report for ad_40.
- `secondary-report_162` expected: Trade in estimate disqualification rate was 1 of 18 over 3 days. / ours: trade_in_estimate_disqualification_rate was 1 of 18 over 3 days.
- `outcome-report_294` expected: New York qualifying outcome report for ad_39 / ours: New York qualifying outcome report for ad_39.
- `secondary-report_163` expected: Trade in estimate disqualification rate is pending. Expected Nov 8. / ours: trade_in_estimate_disqualification_rate is pending. Expected Nov 8.
- `delivery_138` expected: ad_38 ran in California on Oct 25 and spent $59. / ours: ad_38 ran in California on Oct 25. $59 spent, 7,376 impressions, 93 clicks.
- `delivery_146` expected: ad_40 ran in New York on Oct 27 and spent $73. / ours: ad_40 ran in New York on Oct 27. $73 spent, 9,268 impressions, 58 clicks.

### Missing expected IDs

- None

## case_10

Expected evidence IDs: 21; deterministic builder IDs: 91; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_10` — Lower cost per retained eligible Fold8 switcher order. The budget is $177 and the evidence cutoff is Mar 21.
- `outcome-report_308` — California qualifying outcome report for ad_41
- `secondary-report_171` — Fold8 switcher return rate was 1 of 15 over 7 days.
- `outcome-report_324` — Texas qualifying outcome report for ad_41
- `secondary-report_180` — Fold8 switcher return rate was 1 of 14 over 7 days.
- `delivery_154` — ad_41 ran in California on Mar 9 and spent $64.
- `delivery_162` — ad_41 ran in Texas on Mar 9 and spent $64.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_42` — Eligible placement in California. Spend cap $103.
- `outcome-report_306` — California qualifying outcome report for ad_42
- `secondary-report_170` — Fold8 switcher return rate was 4 of 21 over 7 days.
- `outcome-report_312` — California qualifying outcome report for ad_45
- `secondary-report_174` — Fold8 switcher return rate was 1 of 7 over 7 days.
- `scope_36` — Eligible placement in Texas. Spend cap $77.
- `outcome-report_326` — Texas qualifying outcome report for ad_45
- `secondary-report_181` — Fold8 switcher return rate is pending. Expected Mar 22.
- `outcome-report_328` — Texas qualifying outcome report for ad_42
- `secondary-report_183` — Fold8 switcher return rate was 1 of 8 over 7 days.
- `outcome-report_310` — California qualifying outcome report for ad_43
- `secondary-report_172` — Fold8 switcher return rate is pending. Expected Mar 22.
- `outcome-report_322` — Texas qualifying outcome report for ad_43
- `secondary-report_179` — Fold8 switcher return rate was 4 of 21 over 7 days.

### Detail wording differences for shared source IDs

- `case_10` expected: Lower cost per retained eligible Fold8 switcher order. The budget is $177 and the evidence cutoff is Mar 21. / ours: cost_per_outcome objective; budget $177; evidence cutoff 2026-03-21.
- `outcome-report_306` expected: California qualifying outcome report for ad_42 / ours: California qualifying outcome report for ad_42.
- `secondary-report_170` expected: Fold8 switcher return rate was 4 of 21 over 7 days. / ours: fold8_switcher_return_rate was 4 of 21 over 7 days.
- `outcome-report_312` expected: California qualifying outcome report for ad_45 / ours: California qualifying outcome report for ad_45.
- `secondary-report_174` expected: Fold8 switcher return rate was 1 of 7 over 7 days. / ours: fold8_switcher_return_rate was 1 of 7 over 7 days.
- `outcome-report_326` expected: Texas qualifying outcome report for ad_45 / ours: Texas qualifying outcome report for ad_45.
- `secondary-report_181` expected: Fold8 switcher return rate is pending. Expected Mar 22. / ours: fold8_switcher_return_rate is pending. Expected Mar 22.
- `outcome-report_328` expected: Texas qualifying outcome report for ad_42 / ours: Texas qualifying outcome report for ad_42.
- `secondary-report_183` expected: Fold8 switcher return rate was 1 of 8 over 7 days. / ours: fold8_switcher_return_rate was 1 of 8 over 7 days.
- `outcome-report_308` expected: California qualifying outcome report for ad_41 / ours: California qualifying outcome report for ad_41.
- `secondary-report_171` expected: Fold8 switcher return rate was 1 of 15 over 7 days. / ours: fold8_switcher_return_rate was 1 of 15 over 7 days.
- `outcome-report_310` expected: California qualifying outcome report for ad_43 / ours: California qualifying outcome report for ad_43.
- `secondary-report_172` expected: Fold8 switcher return rate is pending. Expected Mar 22. / ours: fold8_switcher_return_rate is pending. Expected Mar 22.
- `outcome-report_322` expected: Texas qualifying outcome report for ad_43 / ours: Texas qualifying outcome report for ad_43.
- `secondary-report_179` expected: Fold8 switcher return rate was 4 of 21 over 7 days. / ours: fold8_switcher_return_rate was 4 of 21 over 7 days.
- `outcome-report_324` expected: Texas qualifying outcome report for ad_41 / ours: Texas qualifying outcome report for ad_41.
- `secondary-report_180` expected: Fold8 switcher return rate was 1 of 14 over 7 days. / ours: fold8_switcher_return_rate was 1 of 14 over 7 days.
- `delivery_154` expected: ad_41 ran in California on Mar 9 and spent $64. / ours: ad_41 ran in California on Mar 9. $64 spent, 3,071 impressions, 154 clicks.
- `delivery_162` expected: ad_41 ran in Texas on Mar 9 and spent $64. / ours: ad_41 ran in Texas on Mar 9. $64 spent, 7,612 impressions, 147 clicks.

### Missing expected IDs

- None

## case_11

Expected evidence IDs: 22; deterministic builder IDs: 59; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_11` — Lower cost per unique confirmed AI factory guide download. The budget is $200 and the evidence cutoff is Aug 7.
- `outcome-report_340` — Northeast qualifying outcome report for ad_47
- `secondary-report_189` — Ai factory guide delivery success rate was 15 of 16 over 3 days.
- `outcome-report_356` — West Coast qualifying outcome report for ad_48
- `secondary-report_198` — Ai factory guide delivery success rate was 16 of 17 over 3 days.
- `delivery_170` — ad_47 ran in the Northeast on Jul 25 and spent $56.
- `delivery_178` — ad_48 ran in the West Coast on Jul 25 and spent $74.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_17` — Eligible placement in the Northeast. Spend cap $78.
- `outcome-report_344` — Northeast qualifying outcome report for ad_49
- `secondary-report_192` — Ai factory guide delivery success rate was 10 of 11 over 3 days.
- `scope_96` — Eligible placement in the West Coast. Spend cap $66.
- `outcome-report_360` — West Coast qualifying outcome report for ad_49
- `secondary-report_201` — Ai factory guide delivery success rate was 10 of 11 over 3 days.
- `outcome-report_342` — Northeast qualifying outcome report for ad_46
- `secondary-report_190` — Ai factory guide delivery success rate is pending. Expected Aug 8.
- `outcome-report_338` — Northeast qualifying outcome report for ad_48
- `secondary-report_188` — Ai factory guide delivery success rate was 20 of 25 over 3 days.
- `outcome-report_354` — West Coast qualifying outcome report for ad_47
- `secondary-report_197` — Ai factory guide delivery success rate was 19 of 23 over 3 days.
- `outcome-report_358` — West Coast qualifying outcome report for ad_46
- `secondary-report_199` — Ai factory guide delivery success rate is pending. Expected Aug 8.
- `delivery_169` — ad_48 ran in the Northeast on Jul 27. $81 spent, 5,867 impressions, 123 clicks.

### Detail wording differences for shared source IDs

- `case_11` expected: Lower cost per unique confirmed AI factory guide download. The budget is $200 and the evidence cutoff is Aug 7. / ours: cost_per_outcome objective; budget $200; evidence cutoff 2026-08-07.
- `scope_17` expected: Eligible placement in the Northeast. Spend cap $78. / ours: Eligible placement in Northeast. Spend cap $78.
- `outcome-report_340` expected: Northeast qualifying outcome report for ad_47 / ours: Northeast qualifying outcome report for ad_47.
- `secondary-report_189` expected: Ai factory guide delivery success rate was 15 of 16 over 3 days. / ours: ai_factory_guide_delivery_success_rate was 15 of 16 over 3 days.
- `outcome-report_344` expected: Northeast qualifying outcome report for ad_49 / ours: Northeast qualifying outcome report for ad_49.
- `secondary-report_192` expected: Ai factory guide delivery success rate was 10 of 11 over 3 days. / ours: ai_factory_guide_delivery_success_rate was 10 of 11 over 3 days.
- `scope_96` expected: Eligible placement in the West Coast. Spend cap $66. / ours: Eligible placement in West Coast. Spend cap $66.
- `outcome-report_356` expected: West Coast qualifying outcome report for ad_48 / ours: West Coast qualifying outcome report for ad_48.
- `secondary-report_198` expected: Ai factory guide delivery success rate was 16 of 17 over 3 days. / ours: ai_factory_guide_delivery_success_rate was 16 of 17 over 3 days.
- `outcome-report_360` expected: West Coast qualifying outcome report for ad_49 / ours: West Coast qualifying outcome report for ad_49.
- `secondary-report_201` expected: Ai factory guide delivery success rate was 10 of 11 over 3 days. / ours: ai_factory_guide_delivery_success_rate was 10 of 11 over 3 days.
- `outcome-report_342` expected: Northeast qualifying outcome report for ad_46 / ours: Northeast qualifying outcome report for ad_46.
- `secondary-report_190` expected: Ai factory guide delivery success rate is pending. Expected Aug 8. / ours: ai_factory_guide_delivery_success_rate is pending. Expected Aug 8.
- `outcome-report_338` expected: Northeast qualifying outcome report for ad_48 / ours: Northeast qualifying outcome report for ad_48.
- `secondary-report_188` expected: Ai factory guide delivery success rate was 20 of 25 over 3 days. / ours: ai_factory_guide_delivery_success_rate was 20 of 25 over 3 days.
- `outcome-report_354` expected: West Coast qualifying outcome report for ad_47 / ours: West Coast qualifying outcome report for ad_47.
- `secondary-report_197` expected: Ai factory guide delivery success rate was 19 of 23 over 3 days. / ours: ai_factory_guide_delivery_success_rate was 19 of 23 over 3 days.
- `outcome-report_358` expected: West Coast qualifying outcome report for ad_46 / ours: West Coast qualifying outcome report for ad_46.
- `secondary-report_199` expected: Ai factory guide delivery success rate is pending. Expected Aug 8. / ours: ai_factory_guide_delivery_success_rate is pending. Expected Aug 8.
- `delivery_170` expected: ad_47 ran in the Northeast on Jul 25 and spent $56. / ours: ad_47 ran in Northeast on Jul 25. $56 spent, 6,888 impressions, 152 clicks.
- `delivery_178` expected: ad_48 ran in the West Coast on Jul 25 and spent $74. / ours: ad_48 ran in West Coast on Jul 25. $74 spent, 5,717 impressions, 58 clicks.
- `delivery_169` expected: ad_48 ran in the Northeast on Jul 27. $81 spent, 5,867 impressions, 123 clicks. / ours: ad_48 ran in Northeast on Jul 27. $81 spent, 5,867 impressions, 123 clicks.

### Missing expected IDs

- None

## case_12

Expected evidence IDs: 21; deterministic builder IDs: 91; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_12` — Maximize net value from retained eligible playset order. The budget is $125 and the evidence cutoff is Dec 16.
- `outcome-report_372` — Northeast qualifying outcome report for ad_53
- `secondary-report_207` — Playset return rate was 1 of 17 over 3 days.
- `outcome-report_388` — Midwest qualifying outcome report for ad_53
- `secondary-report_216` — Playset return rate was 1 of 16 over 3 days.
- `delivery_194` — ad_53 ran in the Midwest on Dec 4 and spent $61.
- `delivery_186` — ad_53 ran in the Northeast on Dec 3 and spent $73.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_46` — Eligible placement in the Northeast. Spend cap $89.
- `outcome-report_370` — Northeast qualifying outcome report for ad_51
- `secondary-report_206` — Playset return rate was 4 of 23 over 3 days.
- `outcome-report_376` — Northeast qualifying outcome report for ad_50
- `secondary-report_210` — Playset return rate was 1 of 9 over 3 days.
- `scope_101` — Eligible placement in the Midwest. Spend cap $75.
- `outcome-report_390` — Midwest qualifying outcome report for ad_52
- `secondary-report_217` — Playset return rate is pending. Expected Dec 17.
- `outcome-report_392` — Midwest qualifying outcome report for ad_50
- `secondary-report_219` — Playset return rate was 1 of 9 over 3 days.
- `outcome-report_374` — Northeast qualifying outcome report for ad_52
- `secondary-report_208` — Playset return rate is pending. Expected Dec 17.
- `outcome-report_386` — Midwest qualifying outcome report for ad_51
- `secondary-report_215` — Playset return rate was 4 of 22 over 3 days.

### Detail wording differences for shared source IDs

- `case_12` expected: Maximize net value from retained eligible playset order. The budget is $125 and the evidence cutoff is Dec 16. / ours: net_value objective; budget $125; evidence cutoff 2026-12-16.
- `scope_46` expected: Eligible placement in the Northeast. Spend cap $89. / ours: Eligible placement in Northeast. Spend cap $89.
- `outcome-report_370` expected: Northeast qualifying outcome report for ad_51 / ours: Northeast qualifying outcome report for ad_51.
- `secondary-report_206` expected: Playset return rate was 4 of 23 over 3 days. / ours: playset_return_rate was 4 of 23 over 3 days.
- `outcome-report_372` expected: Northeast qualifying outcome report for ad_53 / ours: Northeast qualifying outcome report for ad_53.
- `secondary-report_207` expected: Playset return rate was 1 of 17 over 3 days. / ours: playset_return_rate was 1 of 17 over 3 days.
- `outcome-report_376` expected: Northeast qualifying outcome report for ad_50 / ours: Northeast qualifying outcome report for ad_50.
- `secondary-report_210` expected: Playset return rate was 1 of 9 over 3 days. / ours: playset_return_rate was 1 of 9 over 3 days.
- `scope_101` expected: Eligible placement in the Midwest. Spend cap $75. / ours: Eligible placement in Midwest. Spend cap $75.
- `outcome-report_388` expected: Midwest qualifying outcome report for ad_53 / ours: Midwest qualifying outcome report for ad_53.
- `secondary-report_216` expected: Playset return rate was 1 of 16 over 3 days. / ours: playset_return_rate was 1 of 16 over 3 days.
- `outcome-report_390` expected: Midwest qualifying outcome report for ad_52 / ours: Midwest qualifying outcome report for ad_52.
- `secondary-report_217` expected: Playset return rate is pending. Expected Dec 17. / ours: playset_return_rate is pending. Expected Dec 17.
- `outcome-report_392` expected: Midwest qualifying outcome report for ad_50 / ours: Midwest qualifying outcome report for ad_50.
- `secondary-report_219` expected: Playset return rate was 1 of 9 over 3 days. / ours: playset_return_rate was 1 of 9 over 3 days.
- `outcome-report_374` expected: Northeast qualifying outcome report for ad_52 / ours: Northeast qualifying outcome report for ad_52.
- `secondary-report_208` expected: Playset return rate is pending. Expected Dec 17. / ours: playset_return_rate is pending. Expected Dec 17.
- `outcome-report_386` expected: Midwest qualifying outcome report for ad_51 / ours: Midwest qualifying outcome report for ad_51.
- `secondary-report_215` expected: Playset return rate was 4 of 22 over 3 days. / ours: playset_return_rate was 4 of 22 over 3 days.
- `delivery_194` expected: ad_53 ran in the Midwest on Dec 4 and spent $61. / ours: ad_53 ran in Midwest on Dec 4. $61 spent, 7,649 impressions, 105 clicks.
- `delivery_186` expected: ad_53 ran in the Northeast on Dec 3 and spent $73. / ours: ad_53 ran in Northeast on Dec 3. $73 spent, 5,251 impressions, 101 clicks.

### Missing expected IDs

- None

## case_13

Expected evidence IDs: 21; deterministic builder IDs: 59; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_13` — Lower cost per attended qualified token spend demo. The budget is $200 and the evidence cutoff is Jan 19.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_105` — Eligible placement in the Northeast. Spend cap $69.
- `outcome-report_402` — Northeast qualifying outcome report for ad_57
- `secondary-report_224` — Qualified demo no-show rate was 5 of 20 over 3 days.
- `outcome-report_406` — Northeast qualifying outcome report for ad_56
- `secondary-report_226` — Qualified demo no-show rate is pending. Expected Jan 20.
- `scope_25` — Eligible placement in the West Coast. Spend cap $85.
- `outcome-report_418` — West Coast qualifying outcome report for ad_54
- `secondary-report_233` — Qualified demo no-show rate is pending. Expected Jan 23.
- `outcome-report_422` — West Coast qualifying outcome report for ad_56
- `secondary-report_235` — Qualified demo no-show rate is pending. Expected Jan 23.
- `outcome-report_424` — West Coast qualifying outcome report for ad_57
- `secondary-report_237` — Qualified demo no-show rate is pending. Expected Jan 23.
- `outcome-report_404` — Northeast qualifying outcome report for ad_55
- `secondary-report_225` — Qualified demo no-show rate was 4 of 14 over 3 days.
- `outcome-report_408` — Northeast qualifying outcome report for ad_54
- `secondary-report_228` — Qualified demo no-show rate was 2 of 8 over 3 days.
- `outcome-report_420` — West Coast qualifying outcome report for ad_55
- `secondary-report_234` — Qualified demo no-show rate is pending. Expected Jan 23.
- `delivery_203` — ad_56 ran in the Northeast on Jan 7. $65 spent, 8,654 impressions, 110 clicks.
- `delivery_209` — ad_54 ran in the West Coast on Jan 7. $79 spent, 4,696 impressions, 135 clicks.

### Detail wording differences for shared source IDs

- `case_13` expected: Lower cost per attended qualified token spend demo. The budget is $200 and the evidence cutoff is Jan 19. / ours: cost_per_outcome objective; budget $200; evidence cutoff 2026-01-19.
- `scope_105` expected: Eligible placement in the Northeast. Spend cap $69. / ours: Eligible placement in Northeast. Spend cap $69.
- `outcome-report_402` expected: Northeast qualifying outcome report for ad_57 / ours: Northeast qualifying outcome report for ad_57.
- `secondary-report_224` expected: Qualified demo no-show rate was 5 of 20 over 3 days. / ours: qualified_demo_no_show_rate was 5 of 20 over 3 days.
- `outcome-report_406` expected: Northeast qualifying outcome report for ad_56 / ours: Northeast qualifying outcome report for ad_56.
- `secondary-report_226` expected: Qualified demo no-show rate is pending. Expected Jan 20. / ours: qualified_demo_no_show_rate is pending. Expected Jan 20.
- `scope_25` expected: Eligible placement in the West Coast. Spend cap $85. / ours: Eligible placement in West Coast. Spend cap $85.
- `outcome-report_418` expected: West Coast qualifying outcome report for ad_54 / ours: West Coast qualifying outcome report for ad_54.
- `secondary-report_233` expected: Qualified demo no-show rate is pending. Expected Jan 23. / ours: qualified_demo_no_show_rate is pending. Expected Jan 23.
- `outcome-report_422` expected: West Coast qualifying outcome report for ad_56 / ours: West Coast qualifying outcome report for ad_56.
- `secondary-report_235` expected: Qualified demo no-show rate is pending. Expected Jan 23. / ours: qualified_demo_no_show_rate is pending. Expected Jan 23.
- `outcome-report_424` expected: West Coast qualifying outcome report for ad_57 / ours: West Coast qualifying outcome report for ad_57.
- `secondary-report_237` expected: Qualified demo no-show rate is pending. Expected Jan 23. / ours: qualified_demo_no_show_rate is pending. Expected Jan 23.
- `outcome-report_404` expected: Northeast qualifying outcome report for ad_55 / ours: Northeast qualifying outcome report for ad_55.
- `secondary-report_225` expected: Qualified demo no-show rate was 4 of 14 over 3 days. / ours: qualified_demo_no_show_rate was 4 of 14 over 3 days.
- `outcome-report_408` expected: Northeast qualifying outcome report for ad_54 / ours: Northeast qualifying outcome report for ad_54.
- `secondary-report_228` expected: Qualified demo no-show rate was 2 of 8 over 3 days. / ours: qualified_demo_no_show_rate was 2 of 8 over 3 days.
- `outcome-report_420` expected: West Coast qualifying outcome report for ad_55 / ours: West Coast qualifying outcome report for ad_55.
- `secondary-report_234` expected: Qualified demo no-show rate is pending. Expected Jan 23. / ours: qualified_demo_no_show_rate is pending. Expected Jan 23.
- `delivery_203` expected: ad_56 ran in the Northeast on Jan 7. $65 spent, 8,654 impressions, 110 clicks. / ours: ad_56 ran in Northeast on Jan 7. $65 spent, 8,654 impressions, 110 clicks.
- `delivery_209` expected: ad_54 ran in the West Coast on Jan 7. $79 spent, 4,696 impressions, 135 clicks. / ours: ad_54 ran in West Coast on Jan 7. $79 spent, 4,696 impressions, 135 clicks.

### Missing expected IDs

- None

## case_14

Expected evidence IDs: 26; deterministic builder IDs: 72; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_14` — Lower cost per first confirmed two-channel cross post. The budget is $160 and the evidence cutoff is Apr 1.
- `outcome-report_456` — US Pacific qualifying outcome report for ad_59
- `secondary-report_254` — Two-channel publish success rate was 17 of 18 over 3 days.
- `outcome-report_436` — US Eastern qualifying outcome report for ad_60
- `secondary-report_243` — Two-channel publish success rate was 16 of 17 over 3 days.
- `delivery_228` — ad_59 ran in US Pacific on Mar 19 and spent $73.
- `delivery_218` — ad_60 ran in US Eastern on Mar 21 and spent $69.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_14` — Eligible placement in US Eastern. Spend cap $88.
- `outcome-report_440` — US Eastern qualifying outcome report for ad_62
- `secondary-report_246` — Two-channel publish success rate was 9 of 10 over 3 days.
- `scope_57` — Eligible placement in US Pacific. Spend cap $69.
- `outcome-report_460` — US Pacific qualifying outcome report for ad_60
- `secondary-report_257` — Two-channel publish success rate was 11 of 12 over 3 days.
- `outcome-report_438` — US Eastern qualifying outcome report for ad_59
- `secondary-report_244` — Two-channel publish success rate is pending. Expected Apr 2.
- `outcome-report_442` — US Eastern qualifying outcome report for ad_61
- `secondary-report_247` — Two-channel publish success rate was 7 of 8 over 3 days.
- `outcome-report_454` — US Pacific qualifying outcome report for ad_58
- `secondary-report_253` — Two-channel publish success rate was 20 of 25 over 3 days.
- `outcome-report_458` — US Pacific qualifying outcome report for ad_62
- `secondary-report_255` — Two-channel publish success rate is pending. Expected Apr 2.
- `outcome-report_434` — US Eastern qualifying outcome report for ad_58
- `secondary-report_242` — Two-channel publish success rate was 19 of 23 over 3 days.
- `outcome-report_462` — US Pacific qualifying outcome report for ad_61
- `secondary-report_258` — Two-channel publish success rate was 7 of 8 over 3 days.
- `delivery_227` — ad_58 ran in US Pacific on Mar 20. $62 spent, 7,909 impressions, 130 clicks.

### Detail wording differences for shared source IDs

- `case_14` expected: Lower cost per first confirmed two-channel cross post. The budget is $160 and the evidence cutoff is Apr 1. / ours: cost_per_outcome objective; budget $160; evidence cutoff 2026-04-01.
- `outcome-report_440` expected: US Eastern qualifying outcome report for ad_62 / ours: US Eastern qualifying outcome report for ad_62.
- `secondary-report_246` expected: Two-channel publish success rate was 9 of 10 over 3 days. / ours: two_channel_publish_success_rate was 9 of 10 over 3 days.
- `outcome-report_456` expected: US Pacific qualifying outcome report for ad_59 / ours: US Pacific qualifying outcome report for ad_59.
- `secondary-report_254` expected: Two-channel publish success rate was 17 of 18 over 3 days. / ours: two_channel_publish_success_rate was 17 of 18 over 3 days.
- `outcome-report_460` expected: US Pacific qualifying outcome report for ad_60 / ours: US Pacific qualifying outcome report for ad_60.
- `secondary-report_257` expected: Two-channel publish success rate was 11 of 12 over 3 days. / ours: two_channel_publish_success_rate was 11 of 12 over 3 days.
- `outcome-report_438` expected: US Eastern qualifying outcome report for ad_59 / ours: US Eastern qualifying outcome report for ad_59.
- `secondary-report_244` expected: Two-channel publish success rate is pending. Expected Apr 2. / ours: two_channel_publish_success_rate is pending. Expected Apr 2.
- `outcome-report_442` expected: US Eastern qualifying outcome report for ad_61 / ours: US Eastern qualifying outcome report for ad_61.
- `secondary-report_247` expected: Two-channel publish success rate was 7 of 8 over 3 days. / ours: two_channel_publish_success_rate was 7 of 8 over 3 days.
- `outcome-report_454` expected: US Pacific qualifying outcome report for ad_58 / ours: US Pacific qualifying outcome report for ad_58.
- `secondary-report_253` expected: Two-channel publish success rate was 20 of 25 over 3 days. / ours: two_channel_publish_success_rate was 20 of 25 over 3 days.
- `outcome-report_458` expected: US Pacific qualifying outcome report for ad_62 / ours: US Pacific qualifying outcome report for ad_62.
- `secondary-report_255` expected: Two-channel publish success rate is pending. Expected Apr 2. / ours: two_channel_publish_success_rate is pending. Expected Apr 2.
- `outcome-report_434` expected: US Eastern qualifying outcome report for ad_58 / ours: US Eastern qualifying outcome report for ad_58.
- `secondary-report_242` expected: Two-channel publish success rate was 19 of 23 over 3 days. / ours: two_channel_publish_success_rate was 19 of 23 over 3 days.
- `outcome-report_436` expected: US Eastern qualifying outcome report for ad_60 / ours: US Eastern qualifying outcome report for ad_60.
- `secondary-report_243` expected: Two-channel publish success rate was 16 of 17 over 3 days. / ours: two_channel_publish_success_rate was 16 of 17 over 3 days.
- `outcome-report_462` expected: US Pacific qualifying outcome report for ad_61 / ours: US Pacific qualifying outcome report for ad_61.
- `secondary-report_258` expected: Two-channel publish success rate was 7 of 8 over 3 days. / ours: two_channel_publish_success_rate was 7 of 8 over 3 days.
- `delivery_228` expected: ad_59 ran in US Pacific on Mar 19 and spent $73. / ours: ad_59 ran in US Pacific on Mar 19. $73 spent, 9,048 impressions, 140 clicks.
- `delivery_218` expected: ad_60 ran in US Eastern on Mar 21 and spent $69. / ours: ad_60 ran in US Eastern on Mar 21. $69 spent, 8,854 impressions, 134 clicks.

### Missing expected IDs

- None

## case_15

Expected evidence IDs: 21; deterministic builder IDs: 59; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_15` — Lower cost per eligible attributed first app open. The budget is $171 and the evidence cutoff is Sep 20.
- `outcome-report_492` — designated area B qualifying outcome report for ad_63
- `secondary-report_274` — First session eligibility rejection rate was 1 of 25 over 3 days.
- `delivery_246` — ad_63 ran in designated area B on Sep 9 and spent $62.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_99` — Eligible placement in designated area B. Spend cap $70.
- `outcome-report_490` — designated area B qualifying outcome report for ad_66
- `secondary-report_273` — First session eligibility rejection rate was 5 of 27 over 3 days.
- `outcome-report_494` — designated area B qualifying outcome report for ad_65
- `secondary-report_275` — First session eligibility rejection rate is pending. Expected Sep 21.
- `scope_73` — Eligible placement in designated area A. Spend cap $0.
- `outcome-report_476` — designated area A qualifying outcome report for ad_65
- `secondary-report_265` — First session eligibility rejection rate was 1 of 20 over 3 days.
- `outcome-report_496` — designated area B qualifying outcome report for ad_64
- `secondary-report_277` — First session eligibility rejection rate was 1 of 13 over 3 days.
- `outcome-report_474` — designated area A qualifying outcome report for ad_64
- `secondary-report_264` — First session eligibility rejection rate was 5 of 26 over 3 days.
- `outcome-report_478` — designated area A qualifying outcome report for ad_66
- `secondary-report_266` — First session eligibility rejection rate is pending. Expected Sep 21.
- `outcome-report_480` — designated area A qualifying outcome report for ad_63
- `secondary-report_268` — First session eligibility rejection rate was 1 of 13 over 3 days.
- `delivery_249` — ad_64 ran in designated area B on Sep 8. $61 spent, 9,225 impressions, 177 clicks.

### Detail wording differences for shared source IDs

- `case_15` expected: Lower cost per eligible attributed first app open. The budget is $171 and the evidence cutoff is Sep 20. / ours: cost_per_outcome objective; budget $171; evidence cutoff 2026-09-20.
- `outcome-report_490` expected: designated area B qualifying outcome report for ad_66 / ours: designated area B qualifying outcome report for ad_66.
- `secondary-report_273` expected: First session eligibility rejection rate was 5 of 27 over 3 days. / ours: first_session_eligibility_rejection_rate was 5 of 27 over 3 days.
- `outcome-report_494` expected: designated area B qualifying outcome report for ad_65 / ours: designated area B qualifying outcome report for ad_65.
- `secondary-report_275` expected: First session eligibility rejection rate is pending. Expected Sep 21. / ours: first_session_eligibility_rejection_rate is pending. Expected Sep 21.
- `outcome-report_476` expected: designated area A qualifying outcome report for ad_65 / ours: designated area A qualifying outcome report for ad_65.
- `secondary-report_265` expected: First session eligibility rejection rate was 1 of 20 over 3 days. / ours: first_session_eligibility_rejection_rate was 1 of 20 over 3 days.
- `outcome-report_496` expected: designated area B qualifying outcome report for ad_64 / ours: designated area B qualifying outcome report for ad_64.
- `secondary-report_277` expected: First session eligibility rejection rate was 1 of 13 over 3 days. / ours: first_session_eligibility_rejection_rate was 1 of 13 over 3 days.
- `outcome-report_474` expected: designated area A qualifying outcome report for ad_64 / ours: designated area A qualifying outcome report for ad_64.
- `secondary-report_264` expected: First session eligibility rejection rate was 5 of 26 over 3 days. / ours: first_session_eligibility_rejection_rate was 5 of 26 over 3 days.
- `outcome-report_478` expected: designated area A qualifying outcome report for ad_66 / ours: designated area A qualifying outcome report for ad_66.
- `secondary-report_266` expected: First session eligibility rejection rate is pending. Expected Sep 21. / ours: first_session_eligibility_rejection_rate is pending. Expected Sep 21.
- `outcome-report_480` expected: designated area A qualifying outcome report for ad_63 / ours: designated area A qualifying outcome report for ad_63.
- `secondary-report_268` expected: First session eligibility rejection rate was 1 of 13 over 3 days. / ours: first_session_eligibility_rejection_rate was 1 of 13 over 3 days.
- `outcome-report_492` expected: designated area B qualifying outcome report for ad_63 / ours: designated area B qualifying outcome report for ad_63.
- `secondary-report_274` expected: First session eligibility rejection rate was 1 of 25 over 3 days. / ours: first_session_eligibility_rejection_rate was 1 of 25 over 3 days.
- `delivery_246` expected: ad_63 ran in designated area B on Sep 9 and spent $62. / ours: ad_63 ran in designated area B on Sep 9. $62 spent, 2,946 impressions, 109 clicks.

### Missing expected IDs

- None

## case_16

Expected evidence IDs: 23; deterministic builder IDs: 92; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_16` — Lower cost per fulfilled featured multipack order. The budget is $200 and the evidence cutoff is Dec 17.
- `outcome-report_508` — Greater London qualifying outcome report for ad_69
- `secondary-report_283` — Multipack stock cancellation rate was 1 of 17 over 3 days.
- `ad-limit_05` — The available stock supports only $30 of additional spend for this version in the scope.
- `outcome-report_512` — Greater London qualifying outcome report for ad_70
- `secondary-report_286` — Multipack stock cancellation rate was 1 of 12 over 3 days.
- `outcome-report_524` — West Midlands qualifying outcome report for ad_70
- `secondary-report_292` — Multipack stock cancellation rate was 1 of 19 over 3 days.
- `delivery_254` — ad_69 ran in Greater London on Dec 5 and spent $58.
- `delivery_262` — ad_70 ran in West Midlands on Dec 6 and spent $82.
- `delivery_256` — ad_70 ran in Greater London on Dec 6 and spent $73.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_93` — Eligible placement in Greater London. Spend cap $75.
- `outcome-report_510` — Greater London qualifying outcome report for ad_67
- `secondary-report_284` — Multipack stock cancellation rate is pending. Expected Dec 18.
- `scope_121` — Eligible placement in West Midlands. Spend cap $89.
- `outcome-report_522` — West Midlands qualifying outcome report for ad_67
- `secondary-report_291` — Multipack stock cancellation rate was 5 of 25 over 3 days.
- `outcome-report_526` — West Midlands qualifying outcome report for ad_69
- `secondary-report_293` — Multipack stock cancellation rate is pending. Expected Dec 18.
- `outcome-report_528` — West Midlands qualifying outcome report for ad_68
- `secondary-report_295` — Multipack stock cancellation rate was 1 of 13 over 3 days.
- `outcome-report_506` — Greater London qualifying outcome report for ad_68
- `secondary-report_282` — Multipack stock cancellation rate was 5 of 25 over 3 days.

### Detail wording differences for shared source IDs

- `case_16` expected: Lower cost per fulfilled featured multipack order. The budget is $200 and the evidence cutoff is Dec 17. / ours: cost_per_outcome objective; budget $200; evidence cutoff 2026-12-17.
- `outcome-report_510` expected: Greater London qualifying outcome report for ad_67 / ours: Greater London qualifying outcome report for ad_67.
- `secondary-report_284` expected: Multipack stock cancellation rate is pending. Expected Dec 18. / ours: multipack_stock_cancellation_rate is pending. Expected Dec 18.
- `outcome-report_522` expected: West Midlands qualifying outcome report for ad_67 / ours: West Midlands qualifying outcome report for ad_67.
- `secondary-report_291` expected: Multipack stock cancellation rate was 5 of 25 over 3 days. / ours: multipack_stock_cancellation_rate was 5 of 25 over 3 days.
- `outcome-report_526` expected: West Midlands qualifying outcome report for ad_69 / ours: West Midlands qualifying outcome report for ad_69.
- `secondary-report_293` expected: Multipack stock cancellation rate is pending. Expected Dec 18. / ours: multipack_stock_cancellation_rate is pending. Expected Dec 18.
- `outcome-report_528` expected: West Midlands qualifying outcome report for ad_68 / ours: West Midlands qualifying outcome report for ad_68.
- `secondary-report_295` expected: Multipack stock cancellation rate was 1 of 13 over 3 days. / ours: multipack_stock_cancellation_rate was 1 of 13 over 3 days.
- `outcome-report_506` expected: Greater London qualifying outcome report for ad_68 / ours: Greater London qualifying outcome report for ad_68.
- `secondary-report_282` expected: Multipack stock cancellation rate was 5 of 25 over 3 days. / ours: multipack_stock_cancellation_rate was 5 of 25 over 3 days.
- `outcome-report_508` expected: Greater London qualifying outcome report for ad_69 / ours: Greater London qualifying outcome report for ad_69.
- `secondary-report_283` expected: Multipack stock cancellation rate was 1 of 17 over 3 days. / ours: multipack_stock_cancellation_rate was 1 of 17 over 3 days.
- `outcome-report_512` expected: Greater London qualifying outcome report for ad_70 / ours: Greater London qualifying outcome report for ad_70.
- `secondary-report_286` expected: Multipack stock cancellation rate was 1 of 12 over 3 days. / ours: multipack_stock_cancellation_rate was 1 of 12 over 3 days.
- `outcome-report_524` expected: West Midlands qualifying outcome report for ad_70 / ours: West Midlands qualifying outcome report for ad_70.
- `secondary-report_292` expected: Multipack stock cancellation rate was 1 of 19 over 3 days. / ours: multipack_stock_cancellation_rate was 1 of 19 over 3 days.
- `delivery_254` expected: ad_69 ran in Greater London on Dec 5 and spent $58. / ours: ad_69 ran in Greater London on Dec 5. $58 spent, 6,384 impressions, 132 clicks.
- `delivery_262` expected: ad_70 ran in West Midlands on Dec 6 and spent $82. / ours: ad_70 ran in West Midlands on Dec 6. $82 spent, 5,252 impressions, 61 clicks.
- `delivery_256` expected: ad_70 ran in Greater London on Dec 6 and spent $73. / ours: ad_70 ran in Greater London on Dec 6. $73 spent, 7,324 impressions, 93 clicks.

### Missing expected IDs

- None

## case_17

Expected evidence IDs: 27; deterministic builder IDs: 62; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_17` — Lower cost per verified eligible in-store purchase. The budget is $128 and the evidence cutoff is May 10.
- `outcome-report_556` — Nashik qualifying outcome report for ad_71
- `secondary-report_310` — Parlour code rejection rate was 1 of 21 over 3 days.
- `outcome-report_540` — Parbhani qualifying outcome report for ad_73
- `secondary-report_301` — Parlour code rejection rate was 1 of 19 over 3 days.
- `delivery_270` — ad_73 ran in Parbhani on Apr 29 and spent $56.
- `delivery_278` — ad_71 ran in Nashik on Apr 28 and spent $68.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_114` — Eligible placement in Parbhani. Spend cap $69.
- `outcome-report_542` — Parbhani qualifying outcome report for ad_71
- `secondary-report_302` — Parlour code rejection rate is pending. Expected May 11.
- `ad-limit_02` — The creative names the other market's parlour.
- `outcome-report_544` — Parbhani qualifying outcome report for ad_74
- `secondary-report_304` — Parlour code rejection rate was 1 of 14 over 3 days.
- `ad-limit_03` — The creative names the other market's parlour.
- `scope_63` — Eligible placement in Nashik. Spend cap $71.
- `outcome-report_560` — Nashik qualifying outcome report for ad_73
- `secondary-report_313` — Parlour code rejection rate was 1 of 14 over 3 days.
- `outcome-report_538` — Parbhani qualifying outcome report for ad_72
- `secondary-report_300` — Parlour code rejection rate was 5 of 27 over 3 days.
- `outcome-report_558` — Nashik qualifying outcome report for ad_74
- `secondary-report_311` — Parlour code rejection rate is pending. Expected May 11.
- `outcome-report_554` — Nashik qualifying outcome report for ad_72
- `secondary-report_309` — Parlour code rejection rate was 5 of 28 over 3 days.
- `ad-limit_04` — The creative names the other market's parlour.
- `ad_71` — Amul ad copy, CTA, and linked creative.
- `ad_73` — Amul ad copy, CTA, and linked creative.
- `delivery_271` — ad_71 ran in Parbhani on Apr 27. $62 spent, 8,205 impressions, 82 clicks.

### Detail wording differences for shared source IDs

- `case_17` expected: Lower cost per verified eligible in-store purchase. The budget is $128 and the evidence cutoff is May 10. / ours: cost_per_outcome objective; budget $128; evidence cutoff 2026-05-10.
- `outcome-report_542` expected: Parbhani qualifying outcome report for ad_71 / ours: Parbhani qualifying outcome report for ad_71.
- `secondary-report_302` expected: Parlour code rejection rate is pending. Expected May 11. / ours: parlour_code_rejection_rate is pending. Expected May 11.
- `outcome-report_544` expected: Parbhani qualifying outcome report for ad_74 / ours: Parbhani qualifying outcome report for ad_74.
- `secondary-report_304` expected: Parlour code rejection rate was 1 of 14 over 3 days. / ours: parlour_code_rejection_rate was 1 of 14 over 3 days.
- `outcome-report_560` expected: Nashik qualifying outcome report for ad_73 / ours: Nashik qualifying outcome report for ad_73.
- `secondary-report_313` expected: Parlour code rejection rate was 1 of 14 over 3 days. / ours: parlour_code_rejection_rate was 1 of 14 over 3 days.
- `outcome-report_538` expected: Parbhani qualifying outcome report for ad_72 / ours: Parbhani qualifying outcome report for ad_72.
- `secondary-report_300` expected: Parlour code rejection rate was 5 of 27 over 3 days. / ours: parlour_code_rejection_rate was 5 of 27 over 3 days.
- `outcome-report_556` expected: Nashik qualifying outcome report for ad_71 / ours: Nashik qualifying outcome report for ad_71.
- `secondary-report_310` expected: Parlour code rejection rate was 1 of 21 over 3 days. / ours: parlour_code_rejection_rate was 1 of 21 over 3 days.
- `outcome-report_558` expected: Nashik qualifying outcome report for ad_74 / ours: Nashik qualifying outcome report for ad_74.
- `secondary-report_311` expected: Parlour code rejection rate is pending. Expected May 11. / ours: parlour_code_rejection_rate is pending. Expected May 11.
- `outcome-report_540` expected: Parbhani qualifying outcome report for ad_73 / ours: Parbhani qualifying outcome report for ad_73.
- `secondary-report_301` expected: Parlour code rejection rate was 1 of 19 over 3 days. / ours: parlour_code_rejection_rate was 1 of 19 over 3 days.
- `outcome-report_554` expected: Nashik qualifying outcome report for ad_72 / ours: Nashik qualifying outcome report for ad_72.
- `secondary-report_309` expected: Parlour code rejection rate was 5 of 28 over 3 days. / ours: parlour_code_rejection_rate was 5 of 28 over 3 days.
- `delivery_270` expected: ad_73 ran in Parbhani on Apr 29 and spent $56. / ours: ad_73 ran in Parbhani on Apr 29. $56 spent, 4,351 impressions, 129 clicks.
- `delivery_278` expected: ad_71 ran in Nashik on Apr 28 and spent $68. / ours: ad_71 ran in Nashik on Apr 28. $68 spent, 4,110 impressions, 63 clicks.

### Missing expected IDs

- None

## case_18

Expected evidence IDs: 21; deterministic builder IDs: 59; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_18` — Lower cost per attended eligible kangoo e tech test drive. The budget is $200 and the evidence cutoff is Apr 13.
- `outcome-report_588` — West Midlands qualifying outcome report for ad_76
- `secondary-report_328` — Dealer no-show rate was 1 of 14 over 3 days.
- `outcome-report_572` — Greater London qualifying outcome report for ad_75
- `secondary-report_319` — Dealer no-show rate was 1 of 13 over 3 days.
- `delivery_294` — ad_76 ran in West Midlands on Apr 1 and spent $50.
- `delivery_286` — ad_75 ran in Greater London on Apr 2 and spent $71.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_122` — Eligible placement in Greater London. Spend cap $68.
- `outcome-report_576` — Greater London qualifying outcome report for ad_79
- `secondary-report_322` — Dealer no-show rate was 1 of 8 over 3 days.
- `scope_12` — Eligible placement in West Midlands. Spend cap $78.
- `outcome-report_592` — West Midlands qualifying outcome report for ad_80
- `secondary-report_331` — Dealer no-show rate was 1 of 7 over 3 days.
- `outcome-report_570` — Greater London qualifying outcome report for ad_80
- `secondary-report_318` — Dealer no-show rate was 4 of 20 over 3 days.
- `outcome-report_586` — West Midlands qualifying outcome report for ad_79
- `secondary-report_327` — Dealer no-show rate was 3 of 18 over 3 days.
- `outcome-report_574` — Greater London qualifying outcome report for ad_76
- `secondary-report_320` — Dealer no-show rate is pending. Expected Apr 14.
- `outcome-report_590` — West Midlands qualifying outcome report for ad_75
- `secondary-report_329` — Dealer no-show rate is pending. Expected Apr 14.

### Detail wording differences for shared source IDs

- `case_18` expected: Lower cost per attended eligible kangoo e tech test drive. The budget is $200 and the evidence cutoff is Apr 13. / ours: cost_per_outcome objective; budget $200; evidence cutoff 2026-04-13.
- `outcome-report_576` expected: Greater London qualifying outcome report for ad_79 / ours: Greater London qualifying outcome report for ad_79.
- `secondary-report_322` expected: Dealer no-show rate was 1 of 8 over 3 days. / ours: dealer_no_show_rate was 1 of 8 over 3 days.
- `outcome-report_592` expected: West Midlands qualifying outcome report for ad_80 / ours: West Midlands qualifying outcome report for ad_80.
- `secondary-report_331` expected: Dealer no-show rate was 1 of 7 over 3 days. / ours: dealer_no_show_rate was 1 of 7 over 3 days.
- `outcome-report_570` expected: Greater London qualifying outcome report for ad_80 / ours: Greater London qualifying outcome report for ad_80.
- `secondary-report_318` expected: Dealer no-show rate was 4 of 20 over 3 days. / ours: dealer_no_show_rate was 4 of 20 over 3 days.
- `outcome-report_586` expected: West Midlands qualifying outcome report for ad_79 / ours: West Midlands qualifying outcome report for ad_79.
- `secondary-report_327` expected: Dealer no-show rate was 3 of 18 over 3 days. / ours: dealer_no_show_rate was 3 of 18 over 3 days.
- `outcome-report_588` expected: West Midlands qualifying outcome report for ad_76 / ours: West Midlands qualifying outcome report for ad_76.
- `secondary-report_328` expected: Dealer no-show rate was 1 of 14 over 3 days. / ours: dealer_no_show_rate was 1 of 14 over 3 days.
- `outcome-report_572` expected: Greater London qualifying outcome report for ad_75 / ours: Greater London qualifying outcome report for ad_75.
- `secondary-report_319` expected: Dealer no-show rate was 1 of 13 over 3 days. / ours: dealer_no_show_rate was 1 of 13 over 3 days.
- `outcome-report_574` expected: Greater London qualifying outcome report for ad_76 / ours: Greater London qualifying outcome report for ad_76.
- `secondary-report_320` expected: Dealer no-show rate is pending. Expected Apr 14. / ours: dealer_no_show_rate is pending. Expected Apr 14.
- `outcome-report_590` expected: West Midlands qualifying outcome report for ad_75 / ours: West Midlands qualifying outcome report for ad_75.
- `secondary-report_329` expected: Dealer no-show rate is pending. Expected Apr 14. / ours: dealer_no_show_rate is pending. Expected Apr 14.
- `delivery_294` expected: ad_76 ran in West Midlands on Apr 1 and spent $50. / ours: ad_76 ran in West Midlands on Apr 1. $50 spent, 6,669 impressions, 94 clicks.
- `delivery_286` expected: ad_75 ran in Greater London on Apr 2 and spent $71. / ours: ad_75 ran in Greater London on Apr 2. $71 spent, 6,523 impressions, 149 clicks.

### Missing expected IDs

- None

## case_19

Expected evidence IDs: 21; deterministic builder IDs: 91; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_19` — Lower cost per fulfilled eligible first grocery order. The budget is $182 and the evidence cutoff is Jul 7.
- `outcome-report_604` — Atlanta qualifying outcome report for ad_82
- `secondary-report_337` — Substitution rate was 1 of 21 over 3 days.
- `delivery_302` — ad_82 ran in Atlanta on Jun 25 and spent $69.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_74` — Eligible placement in Atlanta. Spend cap $81.
- `outcome-report_608` — Atlanta qualifying outcome report for ad_83
- `secondary-report_340` — Substitution rate was 1 of 16 over 3 days.
- `scope_28` — Eligible placement in Chicago. Spend cap $0.
- `outcome-report_618` — Chicago qualifying outcome report for ad_81
- `secondary-report_345` — Substitution rate was 5 of 27 over 3 days.
- `outcome-report_602` — Atlanta qualifying outcome report for ad_81
- `secondary-report_336` — Substitution rate was 5 of 27 over 3 days.
- `outcome-report_622` — Chicago qualifying outcome report for ad_84
- `secondary-report_347` — Substitution rate is pending. Expected Jul 8.
- `outcome-report_624` — Chicago qualifying outcome report for ad_83
- `secondary-report_349` — Substitution rate was 1 of 15 over 3 days.
- `outcome-report_606` — Atlanta qualifying outcome report for ad_84
- `secondary-report_338` — Substitution rate is pending. Expected Jul 8.
- `outcome-report_620` — Chicago qualifying outcome report for ad_82
- `secondary-report_346` — Substitution rate was 1 of 21 over 3 days.
- `delivery_303` — ad_84 ran in Atlanta on Jun 26. $54 spent, 3,315 impressions, 75 clicks.

### Detail wording differences for shared source IDs

- `case_19` expected: Lower cost per fulfilled eligible first grocery order. The budget is $182 and the evidence cutoff is Jul 7. / ours: cost_per_outcome objective; budget $182; evidence cutoff 2026-07-07.
- `outcome-report_608` expected: Atlanta qualifying outcome report for ad_83 / ours: Atlanta qualifying outcome report for ad_83.
- `secondary-report_340` expected: Substitution rate was 1 of 16 over 3 days. / ours: substitution_rate was 1 of 16 over 3 days.
- `outcome-report_618` expected: Chicago qualifying outcome report for ad_81 / ours: Chicago qualifying outcome report for ad_81.
- `secondary-report_345` expected: Substitution rate was 5 of 27 over 3 days. / ours: substitution_rate was 5 of 27 over 3 days.
- `outcome-report_602` expected: Atlanta qualifying outcome report for ad_81 / ours: Atlanta qualifying outcome report for ad_81.
- `secondary-report_336` expected: Substitution rate was 5 of 27 over 3 days. / ours: substitution_rate was 5 of 27 over 3 days.
- `outcome-report_604` expected: Atlanta qualifying outcome report for ad_82 / ours: Atlanta qualifying outcome report for ad_82.
- `secondary-report_337` expected: Substitution rate was 1 of 21 over 3 days. / ours: substitution_rate was 1 of 21 over 3 days.
- `outcome-report_622` expected: Chicago qualifying outcome report for ad_84 / ours: Chicago qualifying outcome report for ad_84.
- `secondary-report_347` expected: Substitution rate is pending. Expected Jul 8. / ours: substitution_rate is pending. Expected Jul 8.
- `outcome-report_624` expected: Chicago qualifying outcome report for ad_83 / ours: Chicago qualifying outcome report for ad_83.
- `secondary-report_349` expected: Substitution rate was 1 of 15 over 3 days. / ours: substitution_rate was 1 of 15 over 3 days.
- `outcome-report_606` expected: Atlanta qualifying outcome report for ad_84 / ours: Atlanta qualifying outcome report for ad_84.
- `secondary-report_338` expected: Substitution rate is pending. Expected Jul 8. / ours: substitution_rate is pending. Expected Jul 8.
- `outcome-report_620` expected: Chicago qualifying outcome report for ad_82 / ours: Chicago qualifying outcome report for ad_82.
- `secondary-report_346` expected: Substitution rate was 1 of 21 over 3 days. / ours: substitution_rate was 1 of 21 over 3 days.
- `delivery_302` expected: ad_82 ran in Atlanta on Jun 25 and spent $69. / ours: ad_82 ran in Atlanta on Jun 25. $69 spent, 3,188 impressions, 84 clicks.

### Missing expected IDs

- None

## case_20

Expected evidence IDs: 25; deterministic builder IDs: 72; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_20` — Lower cost per first paid delivered eligible app order. The budget is $191 and the evidence cutoff is Nov 27.
- `outcome-report_636` — Hyderabad qualifying outcome report for ad_87
- `secondary-report_355` — First delivery failure rate was 1 of 21 over 3 days.
- `outcome-report_656` — Pune qualifying outcome report for ad_87
- `secondary-report_366` — First delivery failure rate was 1 of 19 over 3 days.
- `delivery_318` — ad_87 ran in Hyderabad on Nov 15 and spent $56.
- `delivery_328` — ad_87 ran in Pune on Nov 15 and spent $64.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_09` — Eligible placement in Pune. Spend cap $74.
- `outcome-report_654` — Pune qualifying outcome report for ad_90
- `secondary-report_365` — First delivery failure rate was 5 of 26 over 3 days.
- `scope_34` — Eligible placement in Hyderabad. Spend cap $94.
- `outcome-report_634` — Hyderabad qualifying outcome report for ad_90
- `secondary-report_354` — First delivery failure rate was 5 of 28 over 3 days.
- `outcome-report_638` — Hyderabad qualifying outcome report for ad_85
- `secondary-report_356` — First delivery failure rate is pending. Expected Nov 28.
- `outcome-report_640` — Hyderabad qualifying outcome report for ad_89
- `secondary-report_358` — First delivery failure rate was 1 of 15 over 3 days.
- `outcome-report_660` — Pune qualifying outcome report for ad_89
- `secondary-report_369` — First delivery failure rate was 1 of 13 over 3 days.
- `outcome-report_662` — Pune qualifying outcome report for ad_86
- `secondary-report_370` — First delivery failure rate was 1 of 10 over 3 days.
- `outcome-report_642` — Hyderabad qualifying outcome report for ad_86
- `secondary-report_359` — First delivery failure rate was 1 of 10 over 3 days.
- `outcome-report_658` — Pune qualifying outcome report for ad_85
- `secondary-report_367` — First delivery failure rate is pending. Expected Nov 28.

### Detail wording differences for shared source IDs

- `case_20` expected: Lower cost per first paid delivered eligible app order. The budget is $191 and the evidence cutoff is Nov 27. / ours: cost_per_outcome objective; budget $191; evidence cutoff 2026-11-27.
- `outcome-report_654` expected: Pune qualifying outcome report for ad_90 / ours: Pune qualifying outcome report for ad_90.
- `secondary-report_365` expected: First delivery failure rate was 5 of 26 over 3 days. / ours: first_delivery_failure_rate was 5 of 26 over 3 days.
- `outcome-report_634` expected: Hyderabad qualifying outcome report for ad_90 / ours: Hyderabad qualifying outcome report for ad_90.
- `secondary-report_354` expected: First delivery failure rate was 5 of 28 over 3 days. / ours: first_delivery_failure_rate was 5 of 28 over 3 days.
- `outcome-report_636` expected: Hyderabad qualifying outcome report for ad_87 / ours: Hyderabad qualifying outcome report for ad_87.
- `secondary-report_355` expected: First delivery failure rate was 1 of 21 over 3 days. / ours: first_delivery_failure_rate was 1 of 21 over 3 days.
- `outcome-report_638` expected: Hyderabad qualifying outcome report for ad_85 / ours: Hyderabad qualifying outcome report for ad_85.
- `secondary-report_356` expected: First delivery failure rate is pending. Expected Nov 28. / ours: first_delivery_failure_rate is pending. Expected Nov 28.
- `outcome-report_640` expected: Hyderabad qualifying outcome report for ad_89 / ours: Hyderabad qualifying outcome report for ad_89.
- `secondary-report_358` expected: First delivery failure rate was 1 of 15 over 3 days. / ours: first_delivery_failure_rate was 1 of 15 over 3 days.
- `outcome-report_656` expected: Pune qualifying outcome report for ad_87 / ours: Pune qualifying outcome report for ad_87.
- `secondary-report_366` expected: First delivery failure rate was 1 of 19 over 3 days. / ours: first_delivery_failure_rate was 1 of 19 over 3 days.
- `outcome-report_660` expected: Pune qualifying outcome report for ad_89 / ours: Pune qualifying outcome report for ad_89.
- `secondary-report_369` expected: First delivery failure rate was 1 of 13 over 3 days. / ours: first_delivery_failure_rate was 1 of 13 over 3 days.
- `outcome-report_662` expected: Pune qualifying outcome report for ad_86 / ours: Pune qualifying outcome report for ad_86.
- `secondary-report_370` expected: First delivery failure rate was 1 of 10 over 3 days. / ours: first_delivery_failure_rate was 1 of 10 over 3 days.
- `outcome-report_642` expected: Hyderabad qualifying outcome report for ad_86 / ours: Hyderabad qualifying outcome report for ad_86.
- `secondary-report_359` expected: First delivery failure rate was 1 of 10 over 3 days. / ours: first_delivery_failure_rate was 1 of 10 over 3 days.
- `outcome-report_658` expected: Pune qualifying outcome report for ad_85 / ours: Pune qualifying outcome report for ad_85.
- `secondary-report_367` expected: First delivery failure rate is pending. Expected Nov 28. / ours: first_delivery_failure_rate is pending. Expected Nov 28.
- `delivery_318` expected: ad_87 ran in Hyderabad on Nov 15 and spent $56. / ours: ad_87 ran in Hyderabad on Nov 15. $56 spent, 9,195 impressions, 97 clicks.
- `delivery_328` expected: ad_87 ran in Pune on Nov 15 and spent $64. / ours: ad_87 ran in Pune on Nov 15. $64 spent, 3,468 impressions, 72 clicks.

### Missing expected IDs

- None

## case_21

Expected evidence IDs: 21; deterministic builder IDs: 59; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_21` — Lower cost per retained eligible air monarch iv order. The budget is $154 and the evidence cutoff is Sep 30.
- `outcome-report_676` — California qualifying outcome report for ad_92
- `secondary-report_377` — Air monarch return rate was 1 of 17 over 7 days.
- `outcome-report_692` — New York qualifying outcome report for ad_94
- `secondary-report_386` — Air monarch return rate was 1 of 18 over 7 days.
- `delivery_338` — ad_92 ran in California on Sep 16 and spent $63.
- `delivery_346` — ad_94 ran in New York on Sep 18 and spent $80.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_68` — Eligible placement in California. Spend cap $99.
- `scope_08` — Eligible placement in New York. Spend cap $71.
- `outcome-report_690` — New York qualifying outcome report for ad_93
- `secondary-report_385` — Air monarch return rate was 4 of 23 over 7 days.
- `outcome-report_696` — New York qualifying outcome report for ad_92
- `secondary-report_389` — Air monarch return rate was 1 of 10 over 7 days.
- `outcome-report_674` — California qualifying outcome report for ad_96
- `secondary-report_376` — Air monarch return rate was 4 of 22 over 7 days.
- `outcome-report_678` — California qualifying outcome report for ad_93
- `secondary-report_378` — Air monarch return rate is pending. Expected Oct 1.
- `outcome-report_680` — California qualifying outcome report for ad_94
- `secondary-report_380` — Air monarch return rate was 1 of 12 over 7 days.
- `outcome-report_694` — New York qualifying outcome report for ad_96
- `secondary-report_387` — Air monarch return rate is pending. Expected Oct 1.

### Detail wording differences for shared source IDs

- `case_21` expected: Lower cost per retained eligible air monarch iv order. The budget is $154 and the evidence cutoff is Sep 30. / ours: cost_per_outcome objective; budget $154; evidence cutoff 2026-09-30.
- `outcome-report_676` expected: California qualifying outcome report for ad_92 / ours: California qualifying outcome report for ad_92.
- `secondary-report_377` expected: Air monarch return rate was 1 of 17 over 7 days. / ours: air_monarch_return_rate was 1 of 17 over 7 days.
- `outcome-report_690` expected: New York qualifying outcome report for ad_93 / ours: New York qualifying outcome report for ad_93.
- `secondary-report_385` expected: Air monarch return rate was 4 of 23 over 7 days. / ours: air_monarch_return_rate was 4 of 23 over 7 days.
- `outcome-report_696` expected: New York qualifying outcome report for ad_92 / ours: New York qualifying outcome report for ad_92.
- `secondary-report_389` expected: Air monarch return rate was 1 of 10 over 7 days. / ours: air_monarch_return_rate was 1 of 10 over 7 days.
- `outcome-report_674` expected: California qualifying outcome report for ad_96 / ours: California qualifying outcome report for ad_96.
- `secondary-report_376` expected: Air monarch return rate was 4 of 22 over 7 days. / ours: air_monarch_return_rate was 4 of 22 over 7 days.
- `outcome-report_678` expected: California qualifying outcome report for ad_93 / ours: California qualifying outcome report for ad_93.
- `secondary-report_378` expected: Air monarch return rate is pending. Expected Oct 1. / ours: air_monarch_return_rate is pending. Expected Oct 1.
- `outcome-report_680` expected: California qualifying outcome report for ad_94 / ours: California qualifying outcome report for ad_94.
- `secondary-report_380` expected: Air monarch return rate was 1 of 12 over 7 days. / ours: air_monarch_return_rate was 1 of 12 over 7 days.
- `outcome-report_692` expected: New York qualifying outcome report for ad_94 / ours: New York qualifying outcome report for ad_94.
- `secondary-report_386` expected: Air monarch return rate was 1 of 18 over 7 days. / ours: air_monarch_return_rate was 1 of 18 over 7 days.
- `outcome-report_694` expected: New York qualifying outcome report for ad_96 / ours: New York qualifying outcome report for ad_96.
- `secondary-report_387` expected: Air monarch return rate is pending. Expected Oct 1. / ours: air_monarch_return_rate is pending. Expected Oct 1.
- `delivery_338` expected: ad_92 ran in California on Sep 16 and spent $63. / ours: ad_92 ran in California on Sep 16. $63 spent, 8,260 impressions, 129 clicks.
- `delivery_346` expected: ad_94 ran in New York on Sep 18 and spent $80. / ours: ad_94 ran in New York on Sep 18. $80 spent, 6,497 impressions, 140 clicks.

### Missing expected IDs

- None

## case_22

Expected evidence IDs: 23; deterministic builder IDs: 59; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_22` — Lower cost per fulfilled first app order from new install. The budget is $200 and the evidence cutoff is Oct 16.
- `outcome-report_724` — Texas qualifying outcome report for ad_99
- `secondary-report_404` — Seven-day uninstall rate was 1 of 32 over 7 days.
- `outcome-report_712` — Colorado qualifying outcome report for ad_100
- `secondary-report_398` — Seven-day uninstall rate was 1 of 39 over 7 days.
- `delivery_362` — ad_99 ran in Texas on Oct 4 and spent $66.
- `delivery_356` — ad_100 ran in Colorado on Oct 5 and spent $52.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_109` — Eligible placement in Colorado. Spend cap $78.
- `outcome-report_706` — Colorado qualifying outcome report for ad_98
- `secondary-report_394` — Seven-day uninstall rate was 8 of 44 over 7 days.
- `outcome-report_710` — Colorado qualifying outcome report for ad_97
- `secondary-report_396` — Seven-day uninstall rate is pending. Expected Oct 17.
- `scope_23` — Eligible placement in Texas. Spend cap $78.
- `outcome-report_722` — Texas qualifying outcome report for ad_100
- `secondary-report_403` — Seven-day uninstall rate was 9 of 49 over 7 days.
- `outcome-report_728` — Texas qualifying outcome report for ad_98
- `secondary-report_407` — Seven-day uninstall rate was 1 of 51 over 7 days.
- `outcome-report_708` — Colorado qualifying outcome report for ad_99
- `secondary-report_395` — Seven-day uninstall rate was 1 of 45 over 7 days.
- `outcome-report_726` — Texas qualifying outcome report for ad_97
- `secondary-report_405` — Seven-day uninstall rate is pending. Expected Oct 17.
- `delivery_364` — ad_98 ran in Texas on Oct 3. $54 spent, 7,013 impressions, 98 clicks.
- `delivery_355` — ad_97 ran in Colorado on Oct 3. $68 spent, 5,394 impressions, 102 clicks.

### Detail wording differences for shared source IDs

- `case_22` expected: Lower cost per fulfilled first app order from new install. The budget is $200 and the evidence cutoff is Oct 16. / ours: cost_per_outcome objective; budget $200; evidence cutoff 2026-10-16.
- `outcome-report_706` expected: Colorado qualifying outcome report for ad_98 / ours: Colorado qualifying outcome report for ad_98.
- `secondary-report_394` expected: Seven-day uninstall rate was 8 of 44 over 7 days. / ours: seven_day_uninstall_rate was 8 of 44 over 7 days.
- `outcome-report_710` expected: Colorado qualifying outcome report for ad_97 / ours: Colorado qualifying outcome report for ad_97.
- `secondary-report_396` expected: Seven-day uninstall rate is pending. Expected Oct 17. / ours: seven_day_uninstall_rate is pending. Expected Oct 17.
- `outcome-report_722` expected: Texas qualifying outcome report for ad_100 / ours: Texas qualifying outcome report for ad_100.
- `secondary-report_403` expected: Seven-day uninstall rate was 9 of 49 over 7 days. / ours: seven_day_uninstall_rate was 9 of 49 over 7 days.
- `outcome-report_728` expected: Texas qualifying outcome report for ad_98 / ours: Texas qualifying outcome report for ad_98.
- `secondary-report_407` expected: Seven-day uninstall rate was 1 of 51 over 7 days. / ours: seven_day_uninstall_rate was 1 of 51 over 7 days.
- `outcome-report_708` expected: Colorado qualifying outcome report for ad_99 / ours: Colorado qualifying outcome report for ad_99.
- `secondary-report_395` expected: Seven-day uninstall rate was 1 of 45 over 7 days. / ours: seven_day_uninstall_rate was 1 of 45 over 7 days.
- `outcome-report_724` expected: Texas qualifying outcome report for ad_99 / ours: Texas qualifying outcome report for ad_99.
- `secondary-report_404` expected: Seven-day uninstall rate was 1 of 32 over 7 days. / ours: seven_day_uninstall_rate was 1 of 32 over 7 days.
- `outcome-report_726` expected: Texas qualifying outcome report for ad_97 / ours: Texas qualifying outcome report for ad_97.
- `secondary-report_405` expected: Seven-day uninstall rate is pending. Expected Oct 17. / ours: seven_day_uninstall_rate is pending. Expected Oct 17.
- `outcome-report_712` expected: Colorado qualifying outcome report for ad_100 / ours: Colorado qualifying outcome report for ad_100.
- `secondary-report_398` expected: Seven-day uninstall rate was 1 of 39 over 7 days. / ours: seven_day_uninstall_rate was 1 of 39 over 7 days.
- `delivery_362` expected: ad_99 ran in Texas on Oct 4 and spent $66. / ours: ad_99 ran in Texas on Oct 4. $66 spent, 6,517 impressions, 132 clicks.
- `delivery_356` expected: ad_100 ran in Colorado on Oct 5 and spent $52. / ours: ad_100 ran in Colorado on Oct 5. $52 spent, 7,919 impressions, 98 clicks.

### Missing expected IDs

- None

## case_23

Expected evidence IDs: 25; deterministic builder IDs: 72; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_23` — Lower cost per fulfilled paid featured tiramisu drink order. The budget is $137 and the evidence cutoff is Jul 19.
- `outcome-report_760` — Orange County qualifying outcome report for ad_103
- `secondary-report_424` — Paid pickup cancellation rate was 1 of 22 over 3 days.
- `delivery_380` — ad_103 ran in Orange County on Jul 6 and spent $73.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_79` — Eligible placement in Los Angeles. Spend cap $0.
- `outcome-report_740` — Los Angeles qualifying outcome report for ad_102
- `secondary-report_413` — Paid pickup cancellation rate was 1 of 23 over 3 days.
- `outcome-report_746` — Los Angeles qualifying outcome report for ad_101
- `secondary-report_417` — Paid pickup cancellation rate was 1 of 13 over 3 days.
- `scope_59` — Eligible placement in Orange County. Spend cap $77.
- `outcome-report_758` — Orange County qualifying outcome report for ad_102
- `secondary-report_423` — Paid pickup cancellation rate was 6 of 31 over 3 days.
- `outcome-report_762` — Orange County qualifying outcome report for ad_104
- `secondary-report_425` — Paid pickup cancellation rate is pending. Expected Jul 20.
- `outcome-report_738` — Los Angeles qualifying outcome report for ad_104
- `secondary-report_412` — Paid pickup cancellation rate was 5 of 28 over 3 days.
- `outcome-report_742` — Los Angeles qualifying outcome report for ad_106
- `secondary-report_414` — Paid pickup cancellation rate is pending. Expected Jul 20.
- `outcome-report_744` — Los Angeles qualifying outcome report for ad_103
- `secondary-report_416` — Paid pickup cancellation rate was 1 of 17 over 3 days.
- `outcome-report_764` — Orange County qualifying outcome report for ad_106
- `secondary-report_427` — Paid pickup cancellation rate was 1 of 16 over 3 days.
- `outcome-report_766` — Orange County qualifying outcome report for ad_101
- `secondary-report_428` — Paid pickup cancellation rate was 1 of 14 over 3 days.
- `delivery_379` — ad_102 ran in Orange County on Jul 6. $75 spent, 7,455 impressions, 139 clicks.

### Detail wording differences for shared source IDs

- `case_23` expected: Lower cost per fulfilled paid featured tiramisu drink order. The budget is $137 and the evidence cutoff is Jul 19. / ours: cost_per_outcome objective; budget $137; evidence cutoff 2026-07-19.
- `outcome-report_740` expected: Los Angeles qualifying outcome report for ad_102 / ours: Los Angeles qualifying outcome report for ad_102.
- `secondary-report_413` expected: Paid pickup cancellation rate was 1 of 23 over 3 days. / ours: paid_pickup_cancellation_rate was 1 of 23 over 3 days.
- `outcome-report_746` expected: Los Angeles qualifying outcome report for ad_101 / ours: Los Angeles qualifying outcome report for ad_101.
- `secondary-report_417` expected: Paid pickup cancellation rate was 1 of 13 over 3 days. / ours: paid_pickup_cancellation_rate was 1 of 13 over 3 days.
- `outcome-report_758` expected: Orange County qualifying outcome report for ad_102 / ours: Orange County qualifying outcome report for ad_102.
- `secondary-report_423` expected: Paid pickup cancellation rate was 6 of 31 over 3 days. / ours: paid_pickup_cancellation_rate was 6 of 31 over 3 days.
- `outcome-report_760` expected: Orange County qualifying outcome report for ad_103 / ours: Orange County qualifying outcome report for ad_103.
- `secondary-report_424` expected: Paid pickup cancellation rate was 1 of 22 over 3 days. / ours: paid_pickup_cancellation_rate was 1 of 22 over 3 days.
- `outcome-report_762` expected: Orange County qualifying outcome report for ad_104 / ours: Orange County qualifying outcome report for ad_104.
- `secondary-report_425` expected: Paid pickup cancellation rate is pending. Expected Jul 20. / ours: paid_pickup_cancellation_rate is pending. Expected Jul 20.
- `outcome-report_738` expected: Los Angeles qualifying outcome report for ad_104 / ours: Los Angeles qualifying outcome report for ad_104.
- `secondary-report_412` expected: Paid pickup cancellation rate was 5 of 28 over 3 days. / ours: paid_pickup_cancellation_rate was 5 of 28 over 3 days.
- `outcome-report_742` expected: Los Angeles qualifying outcome report for ad_106 / ours: Los Angeles qualifying outcome report for ad_106.
- `secondary-report_414` expected: Paid pickup cancellation rate is pending. Expected Jul 20. / ours: paid_pickup_cancellation_rate is pending. Expected Jul 20.
- `outcome-report_744` expected: Los Angeles qualifying outcome report for ad_103 / ours: Los Angeles qualifying outcome report for ad_103.
- `secondary-report_416` expected: Paid pickup cancellation rate was 1 of 17 over 3 days. / ours: paid_pickup_cancellation_rate was 1 of 17 over 3 days.
- `outcome-report_764` expected: Orange County qualifying outcome report for ad_106 / ours: Orange County qualifying outcome report for ad_106.
- `secondary-report_427` expected: Paid pickup cancellation rate was 1 of 16 over 3 days. / ours: paid_pickup_cancellation_rate was 1 of 16 over 3 days.
- `outcome-report_766` expected: Orange County qualifying outcome report for ad_101 / ours: Orange County qualifying outcome report for ad_101.
- `secondary-report_428` expected: Paid pickup cancellation rate was 1 of 14 over 3 days. / ours: paid_pickup_cancellation_rate was 1 of 14 over 3 days.
- `delivery_380` expected: ad_103 ran in Orange County on Jul 6 and spent $73. / ours: ad_103 ran in Orange County on Jul 6. $73 spent, 5,629 impressions, 138 clicks.

### Missing expected IDs

- None

## case_24

Expected evidence IDs: 22; deterministic builder IDs: 91; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_24` — Lower cost per first completed assigned test-mode checkout. The budget is $177 and the evidence cutoff is Oct 8.
- `outcome-report_780` — US Eastern qualifying outcome report for ad_107
- `secondary-report_435` — Test checkout misrouting rate was 0 of 30 over 3 days.
- `outcome-report_796` — US Pacific qualifying outcome report for ad_108
- `secondary-report_444` — Test checkout misrouting rate was 1 of 28 over 3 days.
- `delivery_390` — ad_107 ran in US Eastern on Sep 26 and spent $51.
- `delivery_398` — ad_108 ran in US Pacific on Sep 26 and spent $82.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_38` — Eligible placement in US Eastern. Spend cap $84.
- `outcome-report_782` — US Eastern qualifying outcome report for ad_112
- `secondary-report_436` — Test checkout misrouting rate is pending. Expected Oct 9.
- `outcome-report_784` — US Eastern qualifying outcome report for ad_111
- `secondary-report_438` — Test checkout misrouting rate was 1 of 12 over 3 days.
- `scope_66` — Eligible placement in US Pacific. Spend cap $98.
- `outcome-report_800` — US Pacific qualifying outcome report for ad_112
- `secondary-report_447` — Test checkout misrouting rate was 1 of 12 over 3 days.
- `outcome-report_778` — US Eastern qualifying outcome report for ad_108
- `secondary-report_434` — Test checkout misrouting rate was 4 of 23 over 3 days.
- `outcome-report_798` — US Pacific qualifying outcome report for ad_107
- `secondary-report_445` — Test checkout misrouting rate is pending. Expected Oct 9.
- `outcome-report_794` — US Pacific qualifying outcome report for ad_111
- `secondary-report_443` — Test checkout misrouting rate was 5 of 25 over 3 days.
- `delivery_391` — ad_112 ran in US Eastern on Sep 25. $82 spent, 4,559 impressions, 151 clicks.

### Detail wording differences for shared source IDs

- `case_24` expected: Lower cost per first completed assigned test-mode checkout. The budget is $177 and the evidence cutoff is Oct 8. / ours: cost_per_outcome objective; budget $177; evidence cutoff 2026-10-08.
- `outcome-report_782` expected: US Eastern qualifying outcome report for ad_112 / ours: US Eastern qualifying outcome report for ad_112.
- `secondary-report_436` expected: Test checkout misrouting rate is pending. Expected Oct 9. / ours: test_checkout_misrouting_rate is pending. Expected Oct 9.
- `outcome-report_784` expected: US Eastern qualifying outcome report for ad_111 / ours: US Eastern qualifying outcome report for ad_111.
- `secondary-report_438` expected: Test checkout misrouting rate was 1 of 12 over 3 days. / ours: test_checkout_misrouting_rate was 1 of 12 over 3 days.
- `outcome-report_800` expected: US Pacific qualifying outcome report for ad_112 / ours: US Pacific qualifying outcome report for ad_112.
- `secondary-report_447` expected: Test checkout misrouting rate was 1 of 12 over 3 days. / ours: test_checkout_misrouting_rate was 1 of 12 over 3 days.
- `outcome-report_778` expected: US Eastern qualifying outcome report for ad_108 / ours: US Eastern qualifying outcome report for ad_108.
- `secondary-report_434` expected: Test checkout misrouting rate was 4 of 23 over 3 days. / ours: test_checkout_misrouting_rate was 4 of 23 over 3 days.
- `outcome-report_780` expected: US Eastern qualifying outcome report for ad_107 / ours: US Eastern qualifying outcome report for ad_107.
- `secondary-report_435` expected: Test checkout misrouting rate was 0 of 30 over 3 days. / ours: test_checkout_misrouting_rate was 0 of 30 over 3 days.
- `outcome-report_796` expected: US Pacific qualifying outcome report for ad_108 / ours: US Pacific qualifying outcome report for ad_108.
- `secondary-report_444` expected: Test checkout misrouting rate was 1 of 28 over 3 days. / ours: test_checkout_misrouting_rate was 1 of 28 over 3 days.
- `outcome-report_798` expected: US Pacific qualifying outcome report for ad_107 / ours: US Pacific qualifying outcome report for ad_107.
- `secondary-report_445` expected: Test checkout misrouting rate is pending. Expected Oct 9. / ours: test_checkout_misrouting_rate is pending. Expected Oct 9.
- `outcome-report_794` expected: US Pacific qualifying outcome report for ad_111 / ours: US Pacific qualifying outcome report for ad_111.
- `secondary-report_443` expected: Test checkout misrouting rate was 5 of 25 over 3 days. / ours: test_checkout_misrouting_rate was 5 of 25 over 3 days.
- `delivery_390` expected: ad_107 ran in US Eastern on Sep 26 and spent $51. / ours: ad_107 ran in US Eastern on Sep 26. $51 spent, 2,953 impressions, 104 clicks.
- `delivery_398` expected: ad_108 ran in US Pacific on Sep 26 and spent $82. / ours: ad_108 ran in US Pacific on Sep 26. $82 spent, 5,254 impressions, 147 clicks.

### Missing expected IDs

- None

## case_25

Expected evidence IDs: 20; deterministic builder IDs: 91; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_25` — Lower cost per verified first published working project. The budget is $171 and the evidence cutoff is Feb 15.
- `outcome-report_828` — West Coast qualifying outcome report for ad_113
- `secondary-report_462` — Published workflow verification rate was 47 of 50 over 3 days.
- `delivery_414` — ad_113 ran in the West Coast on Feb 2 and spent $50.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_53` — Eligible placement in the Northeast. Spend cap $0.
- `outcome-report_814` — Northeast qualifying outcome report for ad_116
- `secondary-report_454` — Published workflow verification rate is pending. Expected Feb 16.
- `scope_94` — Eligible placement in the West Coast. Spend cap $65.
- `outcome-report_826` — West Coast qualifying outcome report for ad_115
- `secondary-report_461` — Published workflow verification rate was 17 of 21 over 3 days.
- `outcome-report_816` — Northeast qualifying outcome report for ad_114
- `secondary-report_456` — Published workflow verification rate was 10 of 11 over 3 days.
- `outcome-report_830` — West Coast qualifying outcome report for ad_114
- `secondary-report_463` — Published workflow verification rate is pending. Expected Feb 16.
- `outcome-report_832` — West Coast qualifying outcome report for ad_116
- `secondary-report_465` — Published workflow verification rate was 9 of 10 over 3 days.
- `outcome-report_810` — Northeast qualifying outcome report for ad_113
- `secondary-report_452` — Published workflow verification rate was 19 of 23 over 3 days.
- `outcome-report_812` — Northeast qualifying outcome report for ad_115
- `secondary-report_453` — Published workflow verification rate was 15 of 16 over 3 days.

### Detail wording differences for shared source IDs

- `case_25` expected: Lower cost per verified first published working project. The budget is $171 and the evidence cutoff is Feb 15. / ours: cost_per_outcome objective; budget $171; evidence cutoff 2026-02-15.
- `scope_53` expected: Eligible placement in the Northeast. Spend cap $0. / ours: Eligible placement in Northeast. Spend cap $0.
- `outcome-report_814` expected: Northeast qualifying outcome report for ad_116 / ours: Northeast qualifying outcome report for ad_116.
- `secondary-report_454` expected: Published workflow verification rate is pending. Expected Feb 16. / ours: published_workflow_verification_rate is pending. Expected Feb 16.
- `scope_94` expected: Eligible placement in the West Coast. Spend cap $65. / ours: Eligible placement in West Coast. Spend cap $65.
- `outcome-report_826` expected: West Coast qualifying outcome report for ad_115 / ours: West Coast qualifying outcome report for ad_115.
- `secondary-report_461` expected: Published workflow verification rate was 17 of 21 over 3 days. / ours: published_workflow_verification_rate was 17 of 21 over 3 days.
- `outcome-report_828` expected: West Coast qualifying outcome report for ad_113 / ours: West Coast qualifying outcome report for ad_113.
- `secondary-report_462` expected: Published workflow verification rate was 47 of 50 over 3 days. / ours: published_workflow_verification_rate was 47 of 50 over 3 days.
- `outcome-report_816` expected: Northeast qualifying outcome report for ad_114 / ours: Northeast qualifying outcome report for ad_114.
- `secondary-report_456` expected: Published workflow verification rate was 10 of 11 over 3 days. / ours: published_workflow_verification_rate was 10 of 11 over 3 days.
- `outcome-report_830` expected: West Coast qualifying outcome report for ad_114 / ours: West Coast qualifying outcome report for ad_114.
- `secondary-report_463` expected: Published workflow verification rate is pending. Expected Feb 16. / ours: published_workflow_verification_rate is pending. Expected Feb 16.
- `outcome-report_832` expected: West Coast qualifying outcome report for ad_116 / ours: West Coast qualifying outcome report for ad_116.
- `secondary-report_465` expected: Published workflow verification rate was 9 of 10 over 3 days. / ours: published_workflow_verification_rate was 9 of 10 over 3 days.
- `outcome-report_810` expected: Northeast qualifying outcome report for ad_113 / ours: Northeast qualifying outcome report for ad_113.
- `secondary-report_452` expected: Published workflow verification rate was 19 of 23 over 3 days. / ours: published_workflow_verification_rate was 19 of 23 over 3 days.
- `outcome-report_812` expected: Northeast qualifying outcome report for ad_115 / ours: Northeast qualifying outcome report for ad_115.
- `secondary-report_453` expected: Published workflow verification rate was 15 of 16 over 3 days. / ours: published_workflow_verification_rate was 15 of 16 over 3 days.
- `delivery_414` expected: ad_113 ran in the West Coast on Feb 2 and spent $50. / ours: ad_113 ran in West Coast on Feb 2. $50 spent, 6,403 impressions, 81 clicks.

### Missing expected IDs

- None

## case_26

Expected evidence IDs: 23; deterministic builder IDs: 92; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_26` — Lower cost per retained eligible soundgear clips order. The budget is $162 and the evidence cutoff is Jul 23.
- `outcome-report_864` — Florida qualifying outcome report for ad_117
- `secondary-report_483` — Soundgear clips return rate was 1 of 10 over 7 days.
- `outcome-report_844` — California qualifying outcome report for ad_120
- `secondary-report_471` — Soundgear clips return rate was 1 of 18 over 7 days.
- `outcome-report_860` — Florida qualifying outcome report for ad_120
- `secondary-report_480` — Soundgear clips return rate was 1 of 17 over 7 days.
- `ad-limit_06` — The available stock supports only $25 of additional spend for this version in the scope.
- `delivery_430` — ad_120 ran in Florida on Jul 12 and spent $72.
- `delivery_422` — ad_120 ran in California on Jul 11 and spent $82.
- `delivery_432` — ad_117 ran in Florida on Jul 10 and spent $64.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_113` — Eligible placement in California. Spend cap $87.
- `outcome-report_846` — California qualifying outcome report for ad_117
- `secondary-report_472` — Soundgear clips return rate is pending. Expected Jul 24.
- `outcome-report_848` — California qualifying outcome report for ad_118
- `secondary-report_474` — Soundgear clips return rate was 1 of 12 over 7 days.
- `scope_70` — Eligible placement in Florida. Spend cap $105.
- `outcome-report_842` — California qualifying outcome report for ad_121
- `secondary-report_470` — Soundgear clips return rate was 4 of 22 over 7 days.
- `outcome-report_858` — Florida qualifying outcome report for ad_121
- `secondary-report_479` — Soundgear clips return rate was 4 of 23 over 7 days.
- `outcome-report_862` — Florida qualifying outcome report for ad_118
- `secondary-report_481` — Soundgear clips return rate is pending. Expected Jul 24.

### Detail wording differences for shared source IDs

- `case_26` expected: Lower cost per retained eligible soundgear clips order. The budget is $162 and the evidence cutoff is Jul 23. / ours: cost_per_outcome objective; budget $162; evidence cutoff 2026-07-23.
- `outcome-report_846` expected: California qualifying outcome report for ad_117 / ours: California qualifying outcome report for ad_117.
- `secondary-report_472` expected: Soundgear clips return rate is pending. Expected Jul 24. / ours: soundgear_clips_return_rate is pending. Expected Jul 24.
- `outcome-report_848` expected: California qualifying outcome report for ad_118 / ours: California qualifying outcome report for ad_118.
- `secondary-report_474` expected: Soundgear clips return rate was 1 of 12 over 7 days. / ours: soundgear_clips_return_rate was 1 of 12 over 7 days.
- `outcome-report_864` expected: Florida qualifying outcome report for ad_117 / ours: Florida qualifying outcome report for ad_117.
- `secondary-report_483` expected: Soundgear clips return rate was 1 of 10 over 7 days. / ours: soundgear_clips_return_rate was 1 of 10 over 7 days.
- `outcome-report_842` expected: California qualifying outcome report for ad_121 / ours: California qualifying outcome report for ad_121.
- `secondary-report_470` expected: Soundgear clips return rate was 4 of 22 over 7 days. / ours: soundgear_clips_return_rate was 4 of 22 over 7 days.
- `outcome-report_844` expected: California qualifying outcome report for ad_120 / ours: California qualifying outcome report for ad_120.
- `secondary-report_471` expected: Soundgear clips return rate was 1 of 18 over 7 days. / ours: soundgear_clips_return_rate was 1 of 18 over 7 days.
- `outcome-report_858` expected: Florida qualifying outcome report for ad_121 / ours: Florida qualifying outcome report for ad_121.
- `secondary-report_479` expected: Soundgear clips return rate was 4 of 23 over 7 days. / ours: soundgear_clips_return_rate was 4 of 23 over 7 days.
- `outcome-report_862` expected: Florida qualifying outcome report for ad_118 / ours: Florida qualifying outcome report for ad_118.
- `secondary-report_481` expected: Soundgear clips return rate is pending. Expected Jul 24. / ours: soundgear_clips_return_rate is pending. Expected Jul 24.
- `outcome-report_860` expected: Florida qualifying outcome report for ad_120 / ours: Florida qualifying outcome report for ad_120.
- `secondary-report_480` expected: Soundgear clips return rate was 1 of 17 over 7 days. / ours: soundgear_clips_return_rate was 1 of 17 over 7 days.
- `delivery_430` expected: ad_120 ran in Florida on Jul 12 and spent $72. / ours: ad_120 ran in Florida on Jul 12. $72 spent, 3,701 impressions, 83 clicks.
- `delivery_422` expected: ad_120 ran in California on Jul 11 and spent $82. / ours: ad_120 ran in California on Jul 11. $82 spent, 2,970 impressions, 130 clicks.
- `delivery_432` expected: ad_117 ran in Florida on Jul 10 and spent $64. / ours: ad_117 ran in Florida on Jul 10. $64 spent, 7,241 impressions, 115 clicks.

### Missing expected IDs

- None

## case_27

Expected evidence IDs: 21; deterministic builder IDs: 75; expected-ID inclusion: True.

### Expected IDs and wording for funded placements / request

- `case_27` — Maximize net value from retained eligible coastal collection order. The budget is $197 and the evidence cutoff is Jun 27.
- `outcome-report_892` — Massachusetts qualifying outcome report for ad_123
- `secondary-report_498` — Coastal collection return rate was 1 of 15 over 3 days.
- `outcome-report_876` — New York qualifying outcome report for ad_124
- `secondary-report_489` — Coastal collection return rate was 1 of 17 over 3 days.
- `delivery_438` — ad_124 ran in New York on Jun 14 and spent $52.
- `delivery_446` — ad_123 ran in Massachusetts on Jun 13 and spent $52.

### Expected IDs and wording for excluded or non-funded candidates

- `scope_26` — Eligible placement in New York. Spend cap $84.
- `outcome-report_874` — New York qualifying outcome report for ad_126
- `secondary-report_488` — Coastal collection return rate was 4 of 23 over 3 days.
- `outcome-report_880` — New York qualifying outcome report for ad_125
- `secondary-report_492` — Coastal collection return rate was 1 of 11 over 3 days.
- `scope_07` — Eligible placement in Massachusetts. Spend cap $86.
- `outcome-report_890` — Massachusetts qualifying outcome report for ad_124
- `secondary-report_497` — Coastal collection return rate was 4 of 22 over 3 days.
- `outcome-report_878` — New York qualifying outcome report for ad_123
- `secondary-report_490` — Coastal collection return rate is pending. Expected Jun 28.
- `outcome-report_894` — Massachusetts qualifying outcome report for ad_125
- `secondary-report_499` — Coastal collection return rate is pending. Expected Jun 28.
- `outcome-report_896` — Massachusetts qualifying outcome report for ad_126
- `secondary-report_501` — Coastal collection return rate was 1 of 10 over 3 days.

### Detail wording differences for shared source IDs

- `case_27` expected: Maximize net value from retained eligible coastal collection order. The budget is $197 and the evidence cutoff is Jun 27. / ours: net_value objective; budget $197; evidence cutoff 2026-06-27.
- `outcome-report_874` expected: New York qualifying outcome report for ad_126 / ours: New York qualifying outcome report for ad_126.
- `secondary-report_488` expected: Coastal collection return rate was 4 of 23 over 3 days. / ours: coastal_collection_return_rate was 4 of 23 over 3 days.
- `outcome-report_880` expected: New York qualifying outcome report for ad_125 / ours: New York qualifying outcome report for ad_125.
- `secondary-report_492` expected: Coastal collection return rate was 1 of 11 over 3 days. / ours: coastal_collection_return_rate was 1 of 11 over 3 days.
- `outcome-report_890` expected: Massachusetts qualifying outcome report for ad_124 / ours: Massachusetts qualifying outcome report for ad_124.
- `secondary-report_497` expected: Coastal collection return rate was 4 of 22 over 3 days. / ours: coastal_collection_return_rate was 4 of 22 over 3 days.
- `outcome-report_892` expected: Massachusetts qualifying outcome report for ad_123 / ours: Massachusetts qualifying outcome report for ad_123.
- `secondary-report_498` expected: Coastal collection return rate was 1 of 15 over 3 days. / ours: coastal_collection_return_rate was 1 of 15 over 3 days.
- `outcome-report_876` expected: New York qualifying outcome report for ad_124 / ours: New York qualifying outcome report for ad_124.
- `secondary-report_489` expected: Coastal collection return rate was 1 of 17 over 3 days. / ours: coastal_collection_return_rate was 1 of 17 over 3 days.
- `outcome-report_878` expected: New York qualifying outcome report for ad_123 / ours: New York qualifying outcome report for ad_123.
- `secondary-report_490` expected: Coastal collection return rate is pending. Expected Jun 28. / ours: coastal_collection_return_rate is pending. Expected Jun 28.
- `outcome-report_894` expected: Massachusetts qualifying outcome report for ad_125 / ours: Massachusetts qualifying outcome report for ad_125.
- `secondary-report_499` expected: Coastal collection return rate is pending. Expected Jun 28. / ours: coastal_collection_return_rate is pending. Expected Jun 28.
- `outcome-report_896` expected: Massachusetts qualifying outcome report for ad_126 / ours: Massachusetts qualifying outcome report for ad_126.
- `secondary-report_501` expected: Coastal collection return rate was 1 of 10 over 3 days. / ours: coastal_collection_return_rate was 1 of 10 over 3 days.
- `delivery_438` expected: ad_124 ran in New York on Jun 14 and spent $52. / ours: ad_124 ran in New York on Jun 14. $52 spent, 5,296 impressions, 59 clicks.
- `delivery_446` expected: ad_123 ran in Massachusetts on Jun 13 and spent $52. / ours: ad_123 ran in Massachusetts on Jun 13. $52 spent, 6,222 impressions, 92 clicks.

### Missing expected IDs

- None
