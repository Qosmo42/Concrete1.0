# DropWise — 3-Minute Demo Script

**Setup before judges arrive:** Have `http://localhost:3000` open in fullscreen (dark mode, projector-ready). The app auto-runs the 5-step pipeline on load (`seed=42`, 1,000 orders, 28 riders).

---

### 0:00 – 0:30 | Hook & Headline KPI
- **Click:** Stay on **Overview & Map**.
- **Point to:** The big dark-teal hero card: **`₹17.33 saved / delivery (36.7%)`** (or whatever live seed is active) and the 4 cards next to it (`+41.9 pp` on-time, `−68%` stops, `−30%` km, first-attempt success).
- **Say:** *"Every Indian city delivery bleeds money on two things: riders hitting the same apartment tower eight times a day, and failed COD attempts turning into ₹145 RTOs. DropWise runs a 5-step pipeline—Generate, Predict, Consolidate, Optimise, Dashboard—and every single number on screen is computed live by our Python simulator, never hardcoded."*

### 0:30 – 1:00 | Exact Waterfall + Live Cost Sliders
- **Scroll/point to:** **₹ Saved per Delivery Waterfall**.
- **Action:** Drag **RTO (Fwd+Rev)** slider from `₹145` → `₹250`, then **Rider Cost** from `₹165` → `₹220`.
- **Say:** *"Judges always ask 'how do you know savings aren't double-counted?' Our waterfall evaluates the exact same day across four stages: Baseline → +Consolidation → +Smart Routing → +Failure Prevention. Those three bars add up to the exact rupee saved. And operators can plug in their own fuel, rider wage, and RTO numbers and watch the economics recalculate live with zero lag."*
- **Click:** **Reset** on Cost Model.

### 1:00 – 1:35 | Map, SHAP & Address Intelligence (DIGIPIN)
- **Click:** Toggle map view **Baseline** → **Optimised** so judges see the messy hairball snap into clean colour-coded corridors.
- **Click:** A **red or amber** consolidated stop dot on the map.
- **Point to:** The modal showing **Top-3 SHAP Risk Drivers**, the **Recommended Action** (e.g., Prepaid UPI nudge / WhatsApp confirmation with net ₹ benefit).
- **Click:** **Fix w/ DIGIPIN**.
- **Say:** *"Clicking any stop shows why our calibrated LightGBM flagged it in plain English. Because India Post's open DIGIPIN grid maps any location to a 4-metre cell without Google Maps APIs, one click snaps a landmark-only address and immediately shows the predicted failure-risk drop."*
- **Close modal.**

### 1:35 – 2:05 | Live Disruption Re-Optimisation (<3s)
- **Click:** **2 Riders Absent** in the **Live Re-Optimisation** panel (left sidebar).
- **Point to:** The red badge showing **solve time in ms** (typically ~600–1,400 ms) and the automatic **Before/After Diff** map view (dashed grey old routes vs highlighted red rerouted paths).
- **Say:** *"Real hubs break at 9:15 AM when two riders call in sick or rain floods Ejipura. Our sector-partitioned OR-Tools solver re-plans the entire fleet in under two seconds and highlights only the riders whose routes actually changed."*

### 2:05 – 2:35 | ML Credibility, 7-Day Proof & Fairness
- **Click:** **ML Model & SHAP** tab → point to held-out `ROC-AUC`, `PR-AUC`, calibration curve, and global SHAP bar chart (*"day-grouped split, zero leakage"*).
- **Click:** **7-Day Proof & Sensitivity** tab → click **Run 7-Day Monte Carlo** (takes ~7s, cached in Redis) and **Run Sensitivity** to show mean ± 95% CI table and Tornado chart.
- **Click:** **Fairness & Zones** tab → point to learned zone multipliers (`Ejipura 560047 ~1.28×`, `HSR 560102 ~1.00×`) and the exact **₹ Cost of Fairness** metric.

### 2:35 – 3:00 | Grounded Ops Copilot Close
- **Click:** Floating **Ops Copilot** button (bottom right).
- **Click prompt chip:** *"Which pincodes cause most failures?"* (or type *"What if 3 riders call in sick?"*).
- **Say:** *"Our Copilot never hallucinates metrics—it executes deterministic Python queries over the live run state (even triggering real re-optimisations for what-if questions) and optionally layers Gemini or Claude only for phrasing. Thank you—happy to take questions!"*
