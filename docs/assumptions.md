# DropWise Assumptions & Modeling Notes

Because no proprietary courier dataset is available, DropWise uses a **seeded, reproducible synthetic dataset** for a Bengaluru micro-hub (Koramangala) with realistic Indian urban logistics dynamics. Every number displayed in the app and benchmark table is computed directly from this generator, the trained LightGBM model, OR-Tools VRPTW, and the paired Monte Carlo simulator—nothing is hardcoded.

## 1. Geography & Fleet
- **Hub:** Koramangala Micro-Hub (`12.9352, 77.6245`, `560034`).
- **Coverage:** 7 adjacent Bengaluru pincodes (`560034`, `560095`, `560102`, `560038`, `560047`, `560068`, `560103`), roughly an 8 km × 10 km service area.
- **Order density:** 1,000 orders/day default (configurable 800–1,500). ~72% cluster around 35 realistic gated societies/markets (enabling real stop consolidation); ~28% are independent houses.
- **DIGIPIN:** Uses India Post's official 4×4 hierarchical grid (`23456789CFJKLMPT`) at precision 10 for order coordinates and precision 8 (~60 m cell) for consolidation.
- **Fleet:** 28 two-wheeler riders default (configurable 20–40), mixed EV / petrol, parcel capacity 46–62, 9-hour shift (09:00–18:00).

## 2. Travel Matrix & Traffic
- **Base distance:** Haversine × **1.32** Bengaluru urban road circuity factor.
- **Base average speed:** 18 km/h two-wheeler urban average before multipliers.
- **Weather multiplier:** Clear `1.00×`, Rain `1.24×`, Heavy Rain `1.48×`.
- **Optional OSRM:** If `OSRM_URL` is configured and reachable, real road table distances can replace the Haversine fallback.
- **Rider-preference zone penalty:** Learned from 14 days of synthetic GPS planned-vs-actual deviations (e.g., Ejipura `560047` ~1.28×, Madiwala `560068` ~1.20×, HSR `560102` ~1.00×).

## 3. Cost Model (Editable Live in UI)
| Parameter | Default | Rationale |
|---|---|---|
| Rider cost | **₹165 / hour** | ~₹33k/month fully loaded (base + incentives + PF/ESI) |
| Fuel / energy | **₹3.80 / km** | Blended petrol 2W (~₹2.5–3.2/km) + EV depreciation/charging |
| Re-attempt cost | **₹65 / attempt** | Marginal reverse scan, hub sort, extra stop overhead |
| RTO cost | **₹145 / order** | Forward + reverse logistics, packaging damage, COD cash cycle |
| Second-attempt fail factor | **0.72** | Correlated customer unavailability when re-attempting |

Service times:
- **Unconsolidated stop:** `3.4 min` per parcel (gate + climb + call).
- **Consolidated stop:** `2.4 min` base + `0.55 min` per extra parcel at the same building/DIGIPIN cell.

## 4. Causal Failure Generation (No ML Leakage)
First-attempt failure labels are sampled from a logistic causal process + Gaussian unobserved noise (`σ = 0.35`):
- **COD payment:** `+0.85` logit (vs `-0.25` prepaid)
- **Address quality:** `+1.05 × (1 - score)` plus `+0.35` if `landmark_only`
- **Prior failures:** `+0.62 × min(prior_failures, 4)`
- **Preferred slot:** evening `+0.48`, afternoon `+0.22`, morning `+0.12`, any `0.00`
- **High-value COD:** `+0.34` if ≥ ₹2,500; `+0.16` if ≥ ₹1,500
- **Pincode friction:** `4.2 × (pincode_base_fail - 0.16)`
- **Weather:** rain `+0.35`, heavy rain `+0.72`
- **Weekend:** `+0.18`

**Data split discipline:**
- Training days: seeds `1001–1010` (10,000 orders)
- Held-out evaluation & calibration days: seeds `2001–2003` (3,000 orders)
- Demo day default: unseen seed `42`

The ML model never sees `p_fail_true` or `failed` during inference.

## 5. Pre-Dispatch Interventions (Assumed Uplifts)
For orders with calibrated `p_fail ≥ threshold` (default `0.30`), the simulator picks the single action with the highest positive expected net benefit (`expected_failure_cost_saved - action_cost`):
- **WhatsApp confirmation (mock):** ₹4 cost, **28%** relative risk reduction
- **Prepaid nudge (COD only):** ₹12 cost, **36%** relative risk reduction (models partial conversion + commitment)
- **Slot reschedule (non-`any` slot):** ₹6 cost, **22%** relative risk reduction (shifts high-risk evening orders to confirmed window)
- **Hold back (only if `p_fail ≥ 0.65`):** ₹15 defer cost, avoids immediate wasted attempt & RTO cycle (**55%** effective risk reduction post-verification)

## 6. Exact Waterfall Accounting
Every stage runs on the exact same order draw and cost model:
1. **Baseline:** Unconsolidated orders, sequential pincode assignment, nearest-neighbour routing, no risk awareness, no interventions.
2. **+ Consolidation:** Same-building/DIGIPIN-cell merge + naive nearest-neighbour routing.
3. **+ Smart Routing:** OR-Tools VRPTW on consolidated stops (minimizing travel + time + expected failure cost).
4. **+ Failure Prevention:** Adds optimal pre-dispatch interventions on orders above threshold.

By construction:
`Consolidation Saving + Routing Saving + Failure Prevention Saving == Baseline − Optimised` identically.

## 7. Known Limitations
- Road geometry uses Haversine × circuity unless `OSRM_URL` is configured.
- Real intervention uplifts require A/B testing (WhatsApp read rates and COD→prepaid conversion vary heavily by category and city).
- Capacity ignores volumetric parcel shapes (uses parcel count caps per 2W bag).
- Zone preference penalties are aggregated at pincode granularity rather than street-segment level.
