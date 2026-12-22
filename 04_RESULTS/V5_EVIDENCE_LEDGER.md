# V5.0 Scientific Evidence Ledger

Total verified result files under `04_RESULTS/`: **258**

## 1. Critical Finding: DV_pressure Complete Outage (Preprocessing vs Physical Information Loss)

| Event | Plain XGB Clean MCC | M0 Median Imputation MCC (TP, FP) | Frozen Native NaN MCC (TP, FP) | Retrained Native NaN MCC (TP, FP) | Best in M0 | Best in M1 |
|---|---:|---:|---:|---:|---:|---:|
| F3 | 0.986477 | 0.000000 (0, 0) | 0.987440 (17131, 117) | 0.987440 (17131, 117) | 0.000000 | 0.987440 (`plain_XGB__native`) |
| F4 | 0.270562 | 0.272816 (308, 358) | 0.536399 (1587, 3189) | 0.536399 (1587, 3189) | 0.439387 | 0.756033 (`plain_XGB__iterative`) |

## 2. Algebraic Pool-Expansion Identity Verification
- Maximum absolute residual `|R_ext_fixed - (R_orig + G_fz)|` across all folds, policies, and conditions: `1.110e-16`

## 3. Physical H1 Support Violation (F3, delta = -0.266 bar)
- Training H1 support: `[-0.032, 10.250] bar`
- Observations outside training support: All `39.86%`, Positives `100.00%`, Negatives `13.17%`

## 4. Hydraulic 144-Group vs 48-Group Non-Target Overlap
- Original 144-group test cycles sharing non-target `(Cooler, Valve, Accumulator)` with training: `1983/2205` (`89.93%`)
